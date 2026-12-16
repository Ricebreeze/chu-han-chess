/* =======================================================================
 *  楚河汉界 · 技能象棋   ——  规则引擎
 *  红 = 刘邦（汉） 黑 = 项羽（楚）
 *  棋盘：9 列 x 10 行，x=0..8 从左到右，y=0..9，y=0 为红方底线
 * ======================================================================= */
var Engine = (function () {
  'use strict';

  const IX = (x, y) => y * 9 + x;
  const PX = i => i % 9;
  const PY = i => (i / 9) | 0;
  const inB = (x, y) => x >= 0 && x < 9 && y >= 0 && y < 10;
  const inPal = (x, y, c) =>
    x >= 3 && x <= 5 && (c === 'r' ? (y >= 0 && y <= 2) : (y >= 7 && y <= 9));
  const opp = c => (c === 'r' ? 'b' : 'r');
  const palAt = (x, y) => inPal(x, y, 'r') ? 'r' : inPal(x, y, 'b') ? 'b' : null;

  // 各类棋子数量上限（复制不得突破）
  const MAXCNT = {
    r: { K: 1, A: 1, B: 2, N: 2, R: 2, C: 2, P: 5 },
    b: { K: 1, A: 2, B: 2, N: 2, R: 2, C: 2, P: 5 }
  };
  const CN = {
    K: { r: '帅', b: '将' }, A: { r: '士', b: '士' }, B: { r: '相', b: '象' },
    N: { r: '马', b: '马' }, R: { r: '车', b: '车' }, C: { r: '炮', b: '砲' },
    P: { r: '兵', b: '卒' }, V: { n: '诸侯' },
    Y: { r: '射', b: '射' }, L: { r: '骑', b: '骑' }
  };
  // 诸侯王（中立）
  const VASSAL_HOME = [[4, 5], [4, 4], [3, 5], [5, 5], [3, 4], [5, 4]];
  const VNAME = { pengyue: '彭越', yingbu: '英布', tianheng: '田横' };
  const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  /* ---------------------------- 初始化 ---------------------------- */
  function newGame(opts) {
    opts = opts || {};
    const b = new Array(90).fill(null);
    let uid = 1;
    const put = (x, y, t, c) => { b[IX(x, y)] = { t, c, id: uid++ }; };

    // 红方（刘邦）：车马相 · 帅 · 相马车；双士改为「国士无双」——帅前一枚士
    put(0, 0, 'R', 'r'); put(1, 0, 'N', 'r'); put(2, 0, 'B', 'r');
    put(4, 0, 'K', 'r');
    put(6, 0, 'B', 'r'); put(7, 0, 'N', 'r'); put(8, 0, 'R', 'r');
    put(4, 1, 'A', 'r');                     // 国士无双
    put(1, 2, 'C', 'r'); put(7, 2, 'C', 'r');
    [0, 2, 4, 6, 8].forEach(x => put(x, 3, 'P', 'r'));

    // 黑方（项羽）：标准布局
    put(0, 9, 'R', 'b'); put(1, 9, 'N', 'b'); put(2, 9, 'B', 'b');
    put(3, 9, 'A', 'b'); put(4, 9, 'K', 'b'); put(5, 9, 'A', 'b');
    put(6, 9, 'B', 'b'); put(7, 9, 'N', 'b'); put(8, 9, 'R', 'b');
    put(1, 7, 'C', 'b'); put(7, 7, 'C', 'b');
    [0, 2, 4, 6, 8].forEach(x => put(x, 6, 'P', 'b'));

    const st = {
      b, turn: 'r', uid, ply: 0, bm: 0, charge: false, kDiag: false, kFrozen: false,
      event: null, evCount: 0, evLast: -20, evHistory: [],
      evMax: opts.evMax == null ? 2 : opts.evMax, dbl: null, dblLast: 0, rng: 0,
      terr: opts.terr || new Array(90).fill(0), stuck: -1,
      sk: opts.sk ? JSON.parse(JSON.stringify(opts.sk)) : null,
      rules: null,
      dead: {
        r: { K: 0, A: 0, B: 0, N: 0, R: 0, C: 0, P: 0, L: 0 },
        b: { K: 0, A: 0, B: 0, N: 0, R: 0, C: 0, P: 0, L: 0 }
      },
      v: {
        on: false, variant: opts.variant || 'pengyue', owner: null,
        used: { r: 0, b: 0 }, idle: { r: 0, b: 0 }, cdT: 0,
        shield: null, lock: null, banCopy: -1, banMass: -1,
        seal: { r: -1, b: -1 }, flip: 0, allyPly: 0, free: false, shiji: false, died: false,
        freeSkill: 0
      }
    };

    if (opts.vassal) {
      // 诸侯王：河界正中，若被占则就近微调
      let spot = -1;
      for (const [x, y] of VASSAL_HOME) {
        const j = IX(x, y);
        if (b[j]) continue;
        const tt = st.terr ? (st.terr[j] | 0) : 0;
        if (tt === 4 || tt === 5) continue;              // 诸侯不站河道／城墙
        spot = j; break;
      }
      if (spot >= 0) { b[spot] = { t: 'V', c: 'n', id: uid++, vname: st.v.variant }; st.v.on = true; }
    }
    st.uid = uid;                 // 诸侯占号后必须回写，否则后续落卒/点兵会撞 id
    return st;
  }

  /* 诸侯王：定位 / 相邻判定 */
  function vIdx(st) {
    if (!st.v || !st.v.on) return -1;
    for (let i = 0; i < 90; i++) { const p = st.b[i]; if (p && p.t === 'V') return i; }
    return -1;
  }
  function adj8(a, b) {
    if (a < 0 || b < 0) return false;
    const ax = PX(a), ay = PY(a), bx = PX(b), by = PY(b);
    return Math.max(Math.abs(ax - bx), Math.abs(ay - by)) === 1;
  }
  function vOwner(st) { return st.v && st.v.on && vIdx(st) >= 0 ? st.v.owner : null; }

  function clone(st) {
    return {
      b: st.b.slice(), turn: st.turn, uid: st.uid, ply: st.ply,
      bm: st.bm || 0, charge: !!st.charge,
      kDiag: !!st.kDiag, kFrozen: !!st.kFrozen,
      event: st.event ? Object.assign({}, st.event) : null,
      sk: st.sk ? { r: Object.assign({}, st.sk.r || {}), b: Object.assign({}, st.sk.b || {}) } : null,
      rules: st.rules ? JSON.parse(JSON.stringify(st.rules)) : null,
      evCount: st.evCount || 0, evLast: st.evLast || -20,
      evHistory: (st.evHistory || []).slice(),
      evMax: st.evMax == null ? 2 : st.evMax,
      dbl: st.dbl ? Object.assign({}, st.dbl) : null, dblLast: st.dblLast || 0,
      terr: st.terr || null, stuck: st.stuck == null ? -1 : st.stuck,
      skv: st.skv ? Object.assign({}, st.skv) : null,
      buff: st.buff ? JSON.parse(JSON.stringify(st.buff)) : null,
      extra: st.extra ? Object.assign({}, st.extra) : null,
      skip: st.skip ? Object.assign({}, st.skip) : null,
      grave: (st.grave || []).slice(),
      kLock: st.kLock ? Object.assign({}, st.kLock) : null,
      swapMove: st.swapMove ? Object.assign({}, st.swapMove) : null,
      rideUsed: !!st.rideUsed,
      assassin: st.assassin ? Object.assign({}, st.assassin) : null,
      assassinUsed: !!st.assassinUsed,
      caocanDone: st.caocanDone || 0,
      gsTwice: !!st.gsTwice,
      noReinforce: st.noReinforce ? Object.assign({}, st.noReinforce) : null,
      rng: st.rng || 0,
      dead: { r: Object.assign({}, st.dead.r), b: Object.assign({}, st.dead.b) },
      v: st.v ? {
        on: !!st.v.on, variant: st.v.variant, owner: st.v.owner,
        used: { r: st.v.used.r, b: st.v.used.b },
        idle: { r: st.v.idle.r, b: st.v.idle.b },
        cdT: st.v.cdT, shield: st.v.shield ? Object.assign({}, st.v.shield) : null,
        lock: st.v.lock ? Object.assign({}, st.v.lock) : null,
        banCopy: st.v.banCopy, banMass: st.v.banMass,
        seal: { r: st.v.seal.r, b: st.v.seal.b },
        flip: st.v.flip, allyPly: st.v.allyPly, free: !!st.v.free,
        shiji: !!st.v.shiji, died: !!st.v.died,
        freeSkill: st.v.freeSkill || 0
      } : null
    };
  }

  /* ------------------------- 查询 / 工具 ------------------------- */
  function count(st, c, t) {
    let n = 0;
    for (let i = 0; i < 90; i++) { const p = st.b[i]; if (p && p.c === c && p.t === t) n++; }
    return n;
  }
  function findK(st, c) {
    for (let i = 0; i < 90; i++) { const p = st.b[i]; if (p && p.c === c && p.t === 'K') return i; }
    return -1;
  }
  // 「国士无双」归汉：汉在红则红、汉在黑则黑；剧本未指定时沿用旧制（红）
  function gsSide(st) {
    const R = st && st.rules;
    if (R && typeof R.guoshi === 'string') return R.guoshi;   // '' 表示本关无国士
    return 'r';
  }
  function advisorAlive(st, c) {
    const s = c || gsSide(st);
    return !!s && count(st, s, 'A') > 0;
  }
  function redAdvisorAlive(st) { return advisorAlive(st); }

  function clearBetween(st, a, b) {
    if (a === b) return true;
    const ax = PX(a), ay = PY(a), bx = PX(b), by = PY(b);
    if (ax === bx) {
      const s = Math.min(ay, by), e = Math.max(ay, by);
      for (let y = s + 1; y < e; y++) if (st.b[IX(ax, y)]) return false;
      return true;
    }
    if (ay === by) {
      const s = Math.min(ax, bx), e = Math.max(ax, bx);
      for (let x = s + 1; x < e; x++) if (st.b[IX(x, ay)]) return false;
      return true;
    }
    return false;
  }

  /* ---------------- 霸王走法：拥有该技能的一方将帅（默认黑·项羽） ---------------- */
  const PALACE_LOCK = 5;          // 霸王前五回合不得出九宫

  // 谁拥有「霸王走法」：无剧本规则时默认黑（项羽）；剧本里由 rules.bawang 指定，'' 表示无人拥有
  function bwSide(st) {
    const R = st.rules;
    if (!R) return 'b';
    if (R.bawang === 'r' || R.bawang === 'b') return R.bawang;
    if (R.bawang === '') return '';
    return 'b';
  }

  function bkGeom(st, i, color) {
    color = color || 'b';
    const foe = opp(color);
    const x = PX(i), y = PY(i), out = [];
    const pal = palAt(x, y);
    const locked = (st.bm || 0) < PALACE_LOCK;
    const ev = evActive(st);
    const noSkill = !!ev && (ev.id === 'duandao' || ev.id === 'bishangguan' || ev.id === 'lisheng');
    if (pal && noSkill) {                     // 断甬道：粮道既断，霸王只得如常将行子
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx, ny = y + dy;
        if (inB(nx, ny) && inPal(nx, ny, pal)) out.push(IX(nx, ny));
      }
      return out;
    }
    if (pal) {
      const ys = pal === 'r' ? [0, 1, 2] : [7, 8, 9];
      for (let k = 0; k < 3; k++) for (let px = 3; px <= 5; px++) {
        const j = IX(px, ys[k]); if (j === i) continue;
        out.push(j);
      }
      // 出宫：横竖斜一步皆可踏出九宫（开局五回合内封锁）
      if (!locked) {
        for (const [dx, dy] of DIRS8) {
          const nx = x + dx, ny = y + dy;
          if (inB(nx, ny) && !inPal(nx, ny, pal)) out.push(IX(nx, ny));
        }
      }
    } else {
      for (const [dx, dy] of DIRS8) {
        const nx = x + dx, ny = y + dy;
        if (!inB(nx, ny)) continue;
        out.push(IX(nx, ny));
      }
    }
    // 将帅照面：霸王可长驱直取对方之帅
    if (!locked) {
      const rk = findK(st, foe);
      if (rk >= 0 && PX(rk) === x && clearBetween(st, i, rk)) out.push(rk);
    }
    return out;
  }

  /* ---------------------------- 典故事件 ---------------------------- */
  const EVENTS = {
    xiaohe:  { name: '萧何馈饷', tone: 'red',   dur: 4, desc: '红士不可被吃 · 红帅不得移动' },
    fanzeng: { name: '范增示玦', tone: 'black', dur: 4, desc: '黑将可连斜 · 但不得自食其子' },
    duandao: { name: '断甬道',   tone: 'gold',  dur: 4, desc: '双方技能停摆 · 只走常棋' },
    chuge:   { name: '楚歌四起', tone: 'red',   dur: 4, desc: '黑卒不得集体冲锋' },
    yuehe:   { name: '阵前约和', tone: 'gold',  dur: 4, desc: '双方各归一亡子 · 两回合后隐去' },

    fanjian:    { name: '陈平反间', tone: 'red',   dur: 4, desc: '黑方此手只可自食 · 不得吃红子' },
    zhangliang: { name: '张良筹谋', tone: 'red',   dur: 1, desc: '红可暗易黑方二三子之位（不动楚将）' },
    jixin:      { name: '纪信诳楚', tone: 'red',   dur: 4, desc: '红子可一念直入汉宫' },
    pengcheng2: { name: '彭城狂飙', tone: 'black', dur: 2, desc: '楚方一子可连驰两步（非将）' },
    guling:     { name: '固陵挫汉', tone: 'black', dur: 4, desc: '点兵失效 · 招贤之子不得动' },
    bashou:     { name: '霸王射帥', tone: 'black', dur: 4, desc: '汉帅不得移驾 · 红士不得吃子' },
    pengyue2:   { name: '彭越袭后', tone: 'gold',  dur: 4, desc: '诸侯免费一术 · 无诸侯则封楚一冲' },
    yingbu2:    { name: '英布归汉', tone: 'gold',  dur: 1, desc: '楚盟诸侯归中立 · 或汉盟免其价' },
    shimian:    { name: '十面埋伏', tone: 'gold',  dur: 4, desc: '楚子不得入汉宫' },
    aocang:     { name: '敖仓取粮', tone: 'gold',  dur: 1, desc: '两军各进一卒 · 皆不得用技' },
    dafeng:     { name: '大风扬沙', tone: 'gold',  dur: 1, desc: '河界两子错位 · 阵形纷乱' },
    /* —— 续编 · 以《典故事件库》为本 —— */
    yuefa:      { name: '约法三章', tone: 'red',   dur: 2, desc: '汉方一员亡子归队后方 · 本回合不可动' },
    fankuai:    { name: '樊哙闯帐', tone: 'red',   dur: 4, desc: '汉帅两回合内不可被吃' },
    pofu:       { name: '破釜沉舟', tone: 'black', dur: 2, desc: '楚方一子连走两步 · 不得后退' },
    kengjiang:  { name: '坑降卒',   tone: 'black', dur: 4, desc: '楚方所吃之兵不入阵亡册 · 不可复生' },
    fenqin:     { name: '焚秦宫',   tone: 'black', dur: 4, desc: '一格化为焦土 · 两回合不可落子' },
    jiangdong:  { name: '江东子弟', tone: 'black', dur: 2, desc: '楚方一员亡子归队后方 · 本回合不可动' },
    hongmenjian:{ name: '鸿门剑舞', tone: 'gold',  dur: 1, desc: '汉楚各一子易位 · 九宫之内不涉' },
    bishangguan:{ name: '壁上观',   tone: 'gold',  dur: 4, desc: '两军技能停摆 · 只走常棋' },
    lisheng:    { name: '郦生被烹', tone: 'gold',  dur: 4, desc: '技能停摆 · 两军各退一子' },
    shusun:     { name: '叔孙通制礼', tone: 'gold', dur: 4, desc: '两回合只演礼仪 · 皆不可吃子' },
    yifan:      { name: '一饭千金', tone: 'red',   dur: 1, desc: '汉方后方补一卒' },
    lishan:     { name: '骊山赦囚', tone: 'gold',  dur: 1, desc: '随机一方后方补两卒' },
    suche:      { name: '素车白马', tone: 'gold',  dur: 1, desc: '随机一员倒戈 · 归属永易' },
    yufu:       { name: '鱼腹丹书', tone: 'gold',  dur: 1, desc: '随机一方诸卒各进一格' },
    tianheng:   { name: '田横五百士', tone: 'gold', dur: 4, desc: '随机一方被吃时与攻击方同归于尽' },
    chuanxi:    { name: '传檄而定', tone: 'red',   dur: 4, desc: '楚方一子受檄 · 兵则归汉，余者锁锋' },
    fenbei:     { name: '分我一杯羹', tone: 'red',   dur: 2, desc: '汉帅此回合既不可动，亦不可被吃' },
    baqi:       { name: '拔旗易帜', tone: 'red',     dur: 1, desc: '一名降卒改旗归汉 · 原地复起' },
    xiaogui:    { name: '萧规曹随', tone: 'red',     dur: 2, desc: '国士点兵此回合可连发两次' },
    chengxiao:  { name: '成也萧何', tone: 'red',     dur: 4, desc: '韩信阵亡即归九宫 · 国士不断' },
    fasan:      { name: '汉王发丧', tone: 'red',     dur: 1, desc: '诸侯归汉，无诸侯则汉得一次额外行动' },
    jiezhu:     { name: '张良借箸', tone: 'red',     dur: 1, desc: '窥破楚军一步意图' },
    hanxinbing: { name: '韩信点兵', tone: 'red',     dur: 1, desc: '汉军诸兵可进两格' },
    caocan:     { name: '曹参先登', tone: 'red',     dur: 1, desc: '汉军入楚宫可再走一步' },
    muhou:      { name: '沐猴而冠', tone: 'black',   dur: 2, desc: '楚军全军多走一格 · 只进不退' },
    jinyi:      { name: '锦衣夜行', tone: 'black',   dur: 2, desc: '楚军多走一格 · 汉军不敢犯锋' },
    qingzi:     { name: '卿子冠军', tone: 'black',   dur: 2, desc: '楚军全军多走一格' },
    biej:       { name: '霸王别姬', tone: 'black',   dur: 1, desc: '项羽再得一次行动' },
    wuyan:      { name: '无颜东渡', tone: 'black',   dur: 2, desc: '项羽多走一格 · 不得后退' },
    sanhu:      { name: '三户亡秦', tone: 'black',   dur: 2, desc: '楚子吃子后可立刻再走一步' },
    wending:    { name: '问鼎中原', tone: 'black',   dur: 2, desc: '楚车可隔一子取敌 · 仅一次' },
    longju:     { name: '龙且轻敌', tone: 'black',   dur: 2, desc: '楚军多走一格 · 被吃则与敌同归' },
    heqin:      { name: '和亲罢兵', tone: 'gold',    dur: 2, desc: '先动者失一手 · 双方各补一卒' },
    zhilu:      { name: '指鹿为马', tone: 'gold',    dur: 2, desc: '相邻敌我两子走法互换' },
    shaqiu:     { name: '沙丘之谋', tone: 'gold',    dur: 1, desc: '随机一方多得一次行动' },
    huoshe:     { name: '伙涉为王', tone: 'gold',    dur: 2, desc: '兵多者全军多走一至两格' },
    lizuoche:   { name: '李左车之计', tone: 'gold',  dur: 1, desc: '随机一方不补亡子 · 对方多得一手' },
    maodun:     { name: '冒顿鸣镝', tone: 'gold',    dur: 2, desc: '随机一方骑、车多走一格 · 方向随机' },
    tuqiong:    { name: '图穷匕见', tone: 'gold',    dur: 1, desc: '士执匕首刺帅 · 帅锁步 · 刺客自毁' }
  };
  const EV_VAL = { R: 9, C: 5, N: 4.5, B: 2, P: 1 };

  /* 同一事件，三种场合三套说法：剧情（story）／本地多人（multi）／联机（net） */
  const EV_TXT = {
    xiaohe:      { story: ['萧何夜馈', '粮车夜抵垒门，汉王稳坐中军：帅不移、士不折。'], multi: ['萧何馈饷', '红帅本回合不得移动，红士不可被吃。'], net: ['萧何馈饷', '红帅锁步 · 红士免吃（两回合）'] },
    fanzeng:     { story: ['亚父举玦', '玉玦三举，霸王连斜破阵——只是此回合不得自食其子。'], multi: ['范增示玦', '黑将可连斜，但不得自食己子。'], net: ['范增示玦', '楚将连斜 · 禁自食'] },
    duandao:     { story: ['甬道断绝', '粮道被截，奇谋尽废：两军只走常棋。'], multi: ['断甬道', '双方技能全部停摆，只走常棋。'], net: ['断甬道', '双方禁用全部技能'] },
    chuge:       { story: ['四面楚歌', '楚歌自野外来，楚卒不闻号令，不得齐进。'], multi: ['楚歌四起', '黑卒本回合不得集体冲锋。'], net: ['楚歌四起', '楚卒禁集体冲锋'] },
    yuehe:       { story: ['阵前约和', '两军阵前各迎一员亡子归队，两回合后自去。'], multi: ['阵前约和', '双方各归一亡子（虚影），两回合后消失。'], net: ['阵前约和', '双方各补一虚影子 · 两回合'] },
    fanjian:     { story: ['陈平反间', '楚营疑云四起，此手只可自食，不敢吃汉。'], multi: ['陈平反间', '黑方本手不得吃红子，只可自食。'], net: ['陈平反间', '楚方禁吃红子'] },
    zhangliang:  { story: ['子房定策', '筹策在握，可暗易楚阵二三子之位。'], multi: ['张良筹谋', '汉方可暗易楚方二三子之位（不动将）。'], net: ['张良筹谋', '汉方可换楚子位（不动将）'] },
    jixin:       { story: ['纪信代主', '纪信以身诳楚，汉子可一念直入汉宫。'], multi: ['纪信诳楚', '汉方一子可直接落入自家九宫（可吃子）。'], net: ['纪信诳楚', '汉方一子直入九宫'] },
    pengcheng2:  { story: ['彭城狂飙', '楚骑乘胜，一子连驰两步。'], multi: ['彭城狂飙', '楚方一子（非将）可连走两步。'], net: ['彭城狂飙', '楚方一子连走两步'] },
    guling:      { story: ['固陵挫汉', '汉师受挫，点兵失灵，招贤之子不得动。'], multi: ['固陵挫汉', '汉方点兵失效，复生之子本回合不得动。'], net: ['固陵挫汉', '汉方点兵失效'] },
    bashou:      { story: ['霸王射帥', '一箭及胸，汉王不得移驾，汉士不得吃子。'], multi: ['霸王射帥', '红帅不得移动，红士不得吃子。'], net: ['霸王射帥', '红帅锁步 · 红士禁吃'] },
    pengyue2:    { story: ['彭越袭后', '梁地兵起，诸侯得利，楚军后路难安。'], multi: ['彭越袭后', '诸侯免费得一术；无诸侯则封楚一次冲锋。'], net: ['彭越袭后', '诸侯免费一术／封楚冲锋'] },
    yingbu2:     { story: ['英布归汉', '九江易帜，楚盟诸侯散去。'], multi: ['英布归汉', '楚盟诸侯归中立；若本中立则汉约盟免价。'], net: ['英布归汉', '楚盟诸侯转中立'] },
    shimian:     { story: ['十面张网', '楚军四面受围，不得踏入汉宫。'], multi: ['十面埋伏', '两回合内楚子不得进入汉方九宫。'], net: ['十面埋伏', '楚子禁入汉宫'] },
    aocang:      { story: ['敖仓争粮', '两军各遣一卒就粮，此后皆不得用技。'], multi: ['敖仓取粮', '双方各进一卒，此后双方皆不得发动技能。'], net: ['敖仓取粮', '双方各进一卒 · 禁技'] },
    dafeng:      { story: ['大风扬沙', '河界飞沙，两子错位，阵形自乱。'], multi: ['大风扬沙', '河界附近两枚棋子互换位置。'], net: ['大风扬沙', '河界两子错位'] },

    yuefa:       { story: ['咸阳约法', '父老争持牛酒，一员汉卒自后方归队。'], multi: ['约法三章', '汉方从阵亡池取一员子归队后方，本回合不可动。'], net: ['约法三章', '汉方亡子归队（当回合不可动）'] },
    fankuai:     { story: ['樊哙闯帐', '带剑拥盾直入军门，汉王两回合免于锋刃。'], multi: ['樊哙闯帐', '两回合内红帅不可被吃。'], net: ['樊哙闯帐', '红帅两回合免吃'] },
    pofu:        { story: ['破釜沉舟', '沉船破釜，楚军一子连驰两步，只进不退。'], multi: ['破釜沉舟', '楚方一子可连走两步，但本回合不得后退。'], net: ['破釜沉舟', '楚方一子连走两步'] },
    kengjiang:   { story: ['夜坑降卒', '降卒尽坑，此回合楚所吃之兵不入阵亡册。'], multi: ['坑降卒', '楚方此回合吃掉的兵移出棋盘，不可复活。'], net: ['坑降卒', '楚吃兵不计入阵亡册'] },
    fenqin:      { story: ['火烧秦宫', '火三月不灭，一格化为焦土，两回合无人可立。'], multi: ['焚秦宫', '随机一格成焦土，两回合不可落子。'], net: ['焚秦宫', '一格焦土 · 两回合不可入'] },
    jiangdong:   { story: ['江东子弟', '八千子弟渡江而来，一员楚卒自后方归队。'], multi: ['江东子弟', '楚方从阵亡池取一员子归队后方，本回合不可动。'], net: ['江东子弟', '楚方亡子归队（当回合不可动）'] },
    hongmenjian: { story: ['鸿门剑舞', '项庄舞剑，意在沛公——两军各一子易位。'], multi: ['鸿门剑舞', '汉楚各随机一子互换位置（九宫内不涉）。'], net: ['鸿门剑舞', '汉楚各一子易位'] },
    bishangguan: { story: ['壁上观', '诸侯皆壁上观，两军号令不通，只走常棋。'], multi: ['壁上观', '两回合内双方技能全部停摆。'], net: ['壁上观', '双方技能停摆'] },
    lisheng:     { story: ['郦生被烹', '说客既烹，两军号令俱乱，各退一子。'], multi: ['郦生被烹', '两回合禁技，且双方各有一子后退一格。'], net: ['郦生被烹', '禁技 · 双方各退一子'] },
    shusun:      { story: ['叔孙通制礼', '朝仪初定，两军按礼周旋，两回合不得吃子。'], multi: ['叔孙通制礼', '两回合内双方只能走位，不可吃子。'], net: ['叔孙通制礼', '双方禁吃（两回合）'] },
    yifan:       { story: ['一饭千金', '漂母一饭之恩，汉军后方补一卒。'], multi: ['一饭千金', '汉方后方空位补一卒。'], net: ['一饭千金', '汉方补一卒'] },
    lishan:      { story: ['骊山赦囚', '章邯发骊山徒，随机一方后方补两卒。'], multi: ['骊山赦囚', '随机一方后方补两卒。'], net: ['骊山赦囚', '随机一方补两卒'] },
    suche:       { story: ['素车白马', '子婴系颈出降，一员就此易主。'], multi: ['素车白马', '随机一枚子倒戈，归属永久更改。'], net: ['素车白马', '随机一子倒戈'] },
    yufu:        { story: ['鱼腹丹书', '丹书藏于鱼腹，一方诸卒闻讯齐进一格。'], multi: ['鱼腹丹书', '随机一方所有兵各前进一格（有子挡则不动）。'], net: ['鱼腹丹书', '随机一方诸卒齐进'] },
    tianheng:    { story: ['田横五百士', '五百人同日赴死，该方被吃时与攻击方同归。'], multi: ['田横五百士', '随机一方两回合内被吃，与攻击方同归于尽。'], net: ['田横五百士', '随机一方被吃即同归'] },
    chuanxi:     { story: ['传檄而定', '一纸檄文，楚子或降或不敢动。'], multi: ['传檄而定', '楚方随机一子：兵则归汉，余者锁锋两回合。'], net: ['传檄而定', '楚方一子受檄'] },

    fenbei:      { story: ['分我一杯羹', '太公在俎上，汉王却讨一杯羹——楚军这一刀砍不下去。'], multi: ['分我一杯羹', '红帅本回合不可移动，也不可被吃。'], net: ['分我一杯羹', '红帅锁步 · 免吃'] },
    baqi:        { story: ['拔旗易帜', '降卒拔楚旗、易汉帜，就地再起。'], multi: ['拔旗易帜', '从阵亡池取一枚被吃的敌兵，改为己方兵回原处。'], net: ['拔旗易帜', '降卒易帜复起'] },
    xiaogui:     { story: ['萧规曹随', '萧何定法、曹参守之，国士点兵连发不歇。'], multi: ['萧规曹随', '本回合国士点兵可连发两次。'], net: ['萧规曹随', '点兵可连发两次'] },
    chengxiao:   { story: ['成也萧何', '成也萧何，败也萧何——韩信虽死，九宫仍有人执令。'], multi: ['成也萧何', '韩信阵亡后立即归九宫，国士无双不失效。'], net: ['成也萧何', '韩信阵亡即归九宫'] },
    fasan:       { story: ['汉王发丧', '素幔白幡，诸侯望风归汉。'], multi: ['汉王发丧', '场上有诸侯则归汉；无诸侯则红方多得一次行动。'], net: ['汉王发丧', '诸侯归汉／红方多得一手'] },
    jiezhu:      { story: ['张良借箸', '借箸画策，楚军下一步已在汉王掌中。'], multi: ['张良借箸', '本回合为红方标出黑方意图与一条推荐着法。'], net: ['张良借箸', '窥破楚军下一步'] },
    hanxinbing:  { story: ['韩信点兵', '多多益善——汉军诸卒一拥而进两格。'], multi: ['韩信点兵', '红方所有兵可前进两格（两格皆空方能走）。'], net: ['韩信点兵', '汉兵可进两格'] },
    caocan:      { story: ['曹参先登', '曹参先登陷阵，入楚宫者犹能再进一步。'], multi: ['曹参先登', '红子踏入楚方九宫后可再走一步。'], net: ['曹参先登', '入楚宫可再走一步'] },
    muhou:       { story: ['沐猴而冠', '楚人沐猴而冠，激怒之下只进不退。'], multi: ['沐猴而冠', '黑方全军多走一格，但本回合不得后退。'], net: ['沐猴而冠', '楚军+1格 · 禁退'] },
    jinyi:       { story: ['锦衣夜行', '富贵不归故乡，如衣绣夜行——楚军急于进取。'], multi: ['锦衣夜行', '黑方全军多走一格，红方本回合不得吃黑子。'], net: ['锦衣夜行', '楚军+1格 · 汉军禁吃'] },
    qingzi:      { story: ['卿子冠军', '宋义号卿子冠军，楚军节制齐整，进退多一格。'], multi: ['卿子冠军', '黑方全军多走一格。'], net: ['卿子冠军', '楚军+1格'] },
    biej:        { story: ['霸王别姬', '虞兮虞兮奈若何——霸王提剑再战一回。'], multi: ['霸王别姬', '黑方本回合获得一次额外行动。'], net: ['霸王别姬', '楚方额外一手'] },
    wuyan:       { story: ['无颜东渡', '八千子弟无颜见江东父老，只进不退，锋芒更远一格。'], multi: ['无颜东渡', '楚王本回合不得后退，且多走一格。'], net: ['无颜东渡', '项羽+1格 · 禁退'] },
    sanhu:       { story: ['三户亡秦', '楚虽三户，亡秦必楚——吃一子，再进一手。'], multi: ['三户亡秦', '黑方吃子后可立刻再走一步。'], net: ['三户亡秦', '楚方吃子连走'] },
    wending:     { story: ['问鼎中原', '楚子问鼎之轻重，一车隔子直取。'], multi: ['问鼎中原', '黑方车可隔一子吃一次（本回合限一次）。'], net: ['问鼎中原', '楚车可越子吃一次'] },
    longju:      { story: ['龙且轻敌', '龙且轻敌冒进，虽勇，一子换一子。'], multi: ['龙且轻敌', '黑方全军多走一格，但被吃时与攻击方同归于尽。'], net: ['龙且轻敌', '楚军+1格 · 被吃同归'] },
    heqin:       { story: ['和亲罢兵', '结和亲之约，两军各遣一卒，先动者失一手。'], multi: ['和亲罢兵', '双方各补一兵，先动的一方失去下一次行动。'], net: ['和亲罢兵', '各补一卒 · 先动者失手'] },
    zhilu:       { story: ['指鹿为马', '赵高指鹿为马，两子走法一时错乱。'], multi: ['指鹿为马', '随机相邻的敌我两子，走法互换两回合。'], net: ['指鹿为马', '两子走法互换'] },
    shaqiu:      { story: ['沙丘之谋', '沙丘矫诏，有人抢得一手先机。'], multi: ['沙丘之谋', '随机一方获得一次额外行动。'], net: ['沙丘之谋', '随机一方多得一手'] },
    huoshe:      { story: ['伙涉为王', '伙涉为王，兵多者声势自壮。'], multi: ['伙涉为王', '随机一方每满三兵全军多走一格，最多两格。'], net: ['伙涉为王', '兵多者+1~2格'] },
    lizuoche:    { story: ['李左车之计', '李左车献策断粮，一方援兵不至。'], multi: ['李左车之计', '随机一方本回合不得补亡子，对方多得一手。'], net: ['李左车之计', '一方不补位 · 对方多一手'] },
    maodun:      { story: ['冒顿鸣镝', '鸣镝所向，骑射齐发，方向却由天定。'], multi: ['冒顿鸣镝', '随机一方骑、车多走一格，方向随机指定。'], net: ['冒顿鸣镝', '骑车+1格 · 方向随机'] },
    tuqiong:     { story: ['图穷匕见', '图穷而匕首见，士扑王座，血溅五步。'], multi: ['图穷匕见', '随机一枚士刺杀敌帅，敌帅锁步，刺客自毁。'], net: ['图穷匕见', '士刺帅 · 帅锁步 · 刺客自毁'] }
  };

  function evActive(st) {
    return (st.event && st.ply < st.event.until) ? st.event : null;
  }

  // 帅位免疫：本回合「不可被吃」的汉帅，既不能被吃，也不因被攻而判负
  function kImmune(st, c) {
    if (!st || c !== 'r') return false;
    const ev = evActive(st);
    if (!ev) return false;
    return ev.id === 'fenbei' || ev.id === 'fankuai';
  }

  function clearEvent(st) {
    // 焦土复原
    if (st.event && st.event.cells && Array.isArray(st.terr)) {
      for (const c of st.event.cells) if (c && c.i >= 0 && c.i < 90) st.terr[c.i] = c.old;
    }
    // 事件期满：临时归队之子转正留场；「阵前约和」的借子（exp）才退场
    for (let i = 0; i < 90; i++) {
      const q = st.b[i];
      if (!q || !q.temp) continue;
      if (q.exp) st.b[i] = null;
      else { delete q.temp; delete q.exp; }
    }
    // 事件遗留：走法互换 / 军令增格 / 额外行动 / 刺杀 / 锁帅 / 越子吃
    st.swapMove = null; st.buff = null; st.extra = null; st.skip = null;
    st.assassin = null; st.assassinUsed = false; st.kLock = null; st.rideUsed = false;
    st.event = null;
  }

  function evTick(st) {
    if (st.event && st.ply >= st.event.until) clearEvent(st);
  }

  function tempSpot(st, c) {
    const rows = c === 'r' ? [0, 1, 2] : [9, 8, 7];
    const xs = [4, 3, 5, 2, 6, 1, 7, 0, 8];   // 先中路、后两翼，不再总是四角
    for (const y of rows) for (const x of xs) {
      const j = IX(x, y);
      if (!st.b[j]) return j;
    }
    return -1;
  }

  function reviveTemps(st) {
    for (const c of ['r', 'b']) {
      let best = null;
      for (const t of ['R', 'N', 'C', 'B', 'P']) {
        if ((st.dead[c][t] || 0) <= 0) continue;
        if (!best || EV_VAL[t] > EV_VAL[best]) best = t;
      }
      if (!best) continue;
      const j = tempSpot(st, c);
      if (j < 0) continue;
      st.dead[c][best]--;
      st.b[j] = { t: best, c, id: st.uid++, temp: true, exp: true };
    }
  }

  // 确定性随机：同一局面双方算出的序列一致（联机同步、AI 稳定）
  function mkRand(st, salt) {
    let s = (((st.ply + 1) * 2654435761) ^ ((st.uid + 1) * 40503) ^ ((salt || 0) * 7919)) >>> 0;
    for (let i = 0; i < 90; i++) {
      const p = st.b[i];
      if (p) s = ((s * 31) + i * 7 + p.t.charCodeAt(0) + (p.id || 0) * 13) >>> 0;
    }
    return () => { s = (s * 1103515245 + 12345) >>> 0; return (s >>> 9) / 8388608; };
  }

  // 事件起手即生效的棋局改动
  function evApplyStart(st, id) {
    const v = st.v;
    const notes = st.event.notes = [];
    const rnd = mkRand(st, 17);
    if (id === 'yuehe') reviveTemps(st);
    if (id === 'aocang') {
      const push = (c) => {
        const list = [];
        for (let i = 0; i < 90; i++) {
          const p = st.b[i];
          if (!p || p.c !== c || p.t !== 'P') continue;
          list.push(i);
        }
        // 最前之卒优先；前方是敌卒就直接就粮夺之，被己子堵则换下一枚
        list.sort((a, b2) => (c === 'r' ? PY(b2) - PY(a) : PY(a) - PY(b2)));
        for (const best of list) {
          const j = IX(PX(best), PY(best) + (c === 'r' ? 1 : -1));
          if (!inB(PX(j), PY(j))) continue;
          const tgt = st.b[j];
          if (tgt && tgt.c === c) continue;
          if (tgt && tgt.t === 'K') continue;
          if (tgt) {                          // 夺粮：吃掉挡路敌卒
            st.b[j] = st.b[best]; st.b[best] = null;
            notes.push({ at: j, txt: c === 'r' ? '汉军夺粮' : '楚军夺粮', c, cap: true });
          } else {
            st.b[j] = st.b[best]; st.b[best] = null;
            notes.push({ at: j, txt: c === 'r' ? '汉军就粮' : '楚军就粮', c });
          }
          return;
        }
      };
      push('b'); push('r');   // 先楚后就粮，避免互相堵住对方的进路
    }
    /* ---- 续编事件 ---- */
    const evo = st.event;
    if (id === 'yuefa' || id === 'jiangdong') {
      const c = id === 'yuefa' ? 'r' : 'b';
      let best = null;
      for (const t of ['R', 'N', 'C', 'B', 'P']) {
        if ((st.dead[c][t] || 0) <= 0) continue;
        if (!best || EV_VAL[t] > EV_VAL[best]) best = t;
      }
      const j = best ? tempSpot(st, c) : -1;
      if (j >= 0) {
        st.dead[c][best]--; st.b[j] = { t: best, c, id: st.uid++, temp: true };
        notes.push({ at: j, txt: id === 'yuefa' ? '归队' : '归队', c });
      }
    }
    if (id === 'yifan' || id === 'lishan') {
      const cs = id === 'yifan' ? ['r'] : (mkRand(st, 41)() < .5 ? ['r'] : ['b']);
      const n = id === 'yifan' ? 1 : 2;
      for (const c of cs) for (let k = 0; k < n; k++) {
        const j = tempSpot(st, c);
        if (j < 0) break;
        st.b[j] = { t: 'P', c, id: st.uid++, temp: true };
        notes.push({ at: j, txt: c === 'r' ? '补卒' : '补卒', c });
      }
    }
    if (id === 'yufu') {
      const c = mkRand(st, 43)() < .5 ? 'r' : 'b';
      for (let i = 0; i < 90; i++) {
        const p2 = st.b[i];
        if (!p2 || p2.c !== c || p2.t !== 'P') continue;
        const j = IX(PX(i), PY(i) + (c === 'r' ? 1 : -1));
        if (!inB(PX(j), PY(j)) || st.b[j]) continue;
        st.b[j] = p2; st.b[i] = null;
        notes.push({ at: j, txt: '进兵', c });
      }
    }
    if (id === 'suche') {
      const cand = [];
      for (let i = 0; i < 90; i++) {
        const p2 = st.b[i];
        if (p2 && p2.t !== 'K' && p2.t !== 'A' && p2.t !== 'V' && !p2.temp) cand.push(i);
      }
      if (cand.length) {
        const i = cand[(mkRand(st, 47)() * cand.length) | 0];
        st.b[i].c = opp(st.b[i].c);
        notes.push({ at: i, txt: '倒戈', c: st.b[i].c });
      }
    }
    if (id === 'fenqin') {
      const cand = [];
      for (let i = 0; i < 90; i++) {
        if (st.b[i]) continue;
        const x = PX(i), y = PY(i);
        if (x >= 3 && x <= 5 && (y <= 2 || y >= 7)) continue;   // 九宫不烧
        cand.push(i);
      }
      if (cand.length && Array.isArray(st.terr)) {
        const i = cand[(mkRand(st, 53)() * cand.length) | 0];
        evo.cells = [{ i, old: st.terr[i] || 0 }];
        st.terr[i] = 5;                       // 5 = 山壁：不可进入
        notes.push({ at: i, txt: '焦土', c: 'b' });
      }
    }
    if (id === 'hongmenjian') {
      const reds = [], blacks = [];
      for (let i = 0; i < 90; i++) {
        const p2 = st.b[i];
        if (!p2 || p2.t === 'K' || p2.t === 'V' || p2.temp) continue;
        const x = PX(i), y = PY(i);
        if (x >= 3 && x <= 5 && (y <= 2 || y >= 7)) continue;
        (p2.c === 'r' ? reds : blacks).push(i);
      }
      if (reds.length && blacks.length) {
        const a = reds[(mkRand(st, 59)() * reds.length) | 0];
        const b2 = blacks[(mkRand(st, 61)() * blacks.length) | 0];
        const pa = st.b[a], pb = st.b[b2];
        st.b[a] = pb; st.b[b2] = pa;
        notes.push({ at: a, txt: '易位', c: 'r' });
        notes.push({ at: b2, txt: '易位', c: 'b' });
      }
    }
    if (id === 'lisheng') {
      for (const c of ['r', 'b']) {
        const cand = [];
        for (let i = 0; i < 90; i++) {
          const p2 = st.b[i];
          if (p2 && p2.c === c && p2.t !== 'K' && p2.t !== 'V' && !p2.temp) cand.push(i);
        }
        if (!cand.length) continue;
        const i = cand[(mkRand(st, c === 'r' ? 67 : 71)() * cand.length) | 0];
        const j = i + (c === 'r' ? -9 : 9);
        if (j >= 0 && j < 90 && !st.b[j]) {
          st.b[j] = st.b[i]; st.b[i] = null;
          notes.push({ at: j, txt: '退避', c });
        }
      }
    }
    if (id === 'tianheng') {
      evo.side = mkRand(st, 73)() < .5 ? 'r' : 'b';
    }
    if (id === 'chuanxi') {
      const cand = [];
      for (let i = 0; i < 90; i++) {
        const p2 = st.b[i];
        if (p2 && p2.c === 'b' && p2.t !== 'K' && p2.t !== 'V') cand.push(i);
      }
      if (cand.length) {
        const i = cand[(mkRand(st, 79)() * cand.length) | 0];
        if (st.b[i].t === 'P') st.b[i].c = 'r';
        else { st.rules = st.rules || {}; st.rules.sq = st.rules.sq || {}; st.rules.sq[i] = st.ply + 4; }
        notes.push({ at: i, txt: '受檄', c: 'r' });
      }
    }
    /* ===== 续编二 · 二十三条 ===== */
    const setBuff = (cc, o) => {
      st.buff = st.buff || {};
      st.buff[cc] = Object.assign({ until: st.ply + 4 }, o);
    };
    const rnd2 = mkRand(st, 91);
    if (id === 'fenbei') { /* 由 genMoves 判免吃与锁步 */ }
    if (id === 'baqi') {
      const g = (st.grave || []).filter(x => x.t === 'P' && x.c === 'b' && x.at >= 0 && !st.b[x.at]);
      if (g.length) {
        const it = g[(rnd2() * g.length) | 0];
        st.b[it.at] = { t: 'P', c: 'r', id: st.uid++ };
        st.dead.b.P = Math.max(0, (st.dead.b.P || 0) - 1);
        notes.push({ at: it.at, txt: '易帜', c: 'r' });
      }
    }
    if (id === 'xiaogui') st.gsTwice = false;
    if (id === 'chengxiao') { /* 由 capture 处理 */ }
    if (id === 'fasan') {
      const vv = st.v;
      if (vv && vv.on && !vv.died) {
        vv.owner = 'r'; vv.allyPly = st.ply; vv.idle = { r: 0, b: 0 };
        notes.push({ at: vIdx(st), txt: '归汉', c: 'r' });
      } else {
        st.extra = { c: 'r', n: 1, until: st.ply + 6 };
        notes.push({ at: findK(st, 'r'), txt: '额外一手', c: 'r' });
      }
    }
    if (id === 'jiezhu') st.jiezhu = st.ply + 2;
    if (id === 'hanxinbing') { /* genMoves */ }
    if (id === 'caocan') st.caocanDone = 0;
    if (id === 'muhou') setBuff('b', { rad: 1, noRetreat: 'all' });
    if (id === 'jinyi') setBuff('b', { rad: 1 });
    if (id === 'qingzi') setBuff('b', { rad: 1 });
    if (id === 'biej') { st.extra = { c: 'b', n: 1, until: st.ply + 6 }; notes.push({ at: findK(st, 'b'), txt: '再战', c: 'b' }); }
    if (id === 'wuyan') setBuff('b', { rad: 1, noRetreat: 'K' });
    if (id === 'sanhu') { /* apply 钩子 */ }
    if (id === 'wending') { st.rideUsed = false; setBuff('b', { rad: 0, ride: 1 }); }
    if (id === 'longju') setBuff('b', { rad: 1 });
    if (id === 'heqin') {
      st.skip = { c: st.turn, until: st.ply + 4 };
      for (const cc of ['r', 'b']) {
        const j = tempSpot(st, cc);
        if (j >= 0) { st.b[j] = { t: 'P', c: cc, id: st.uid++, temp: true }; notes.push({ at: j, txt: '补卒', c: cc }); }
      }
    }
    if (id === 'zhilu') {
      const cands = [];
      for (let i = 0; i < 90; i++) {
        const p2 = st.b[i];
        if (!p2 || p2.t === 'K' || p2.t === 'V') continue;
        for (const [dx, dy] of DIRS4) {
          const nx = PX(i) + dx, ny = PY(i) + dy;
          if (!inB(nx, ny)) continue;
          const j = IX(nx, ny), q2 = st.b[j];
          if (q2 && q2.c !== p2.c && q2.t !== 'K' && q2.t !== 'V') cands.push([i, j]);
        }
      }
      if (!cands.length) {                     // 开局两军未接触：任取敌我各一子换法
        const reds = [], blacks = [];
        for (let i = 0; i < 90; i++) {
          const p2 = st.b[i];
          if (!p2 || p2.t === 'K' || p2.t === 'V') continue;
          (p2.c === 'r' ? reds : blacks).push(i);
        }
        if (reds.length && blacks.length) cands.push([reds[(rnd2() * reds.length) | 0], blacks[(rnd2() * blacks.length) | 0]]);
      }
      if (cands.length) {
        const [a, b2] = cands[(rnd2() * cands.length) | 0];
        st.swapMove = {};
        st.swapMove[st.b[a].id] = st.b[b2].t;
        st.swapMove[st.b[b2].id] = st.b[a].t;
        notes.push({ at: a, txt: '鹿', c: st.b[a].c });
        notes.push({ at: b2, txt: '马', c: st.b[b2].c });
      }
    }
    if (id === 'shaqiu') {
      const cc = rnd2() < .5 ? 'r' : 'b';
      st.extra = { c: cc, n: 1, until: st.ply + 6 };
      notes.push({ at: findK(st, cc), txt: '额外一手', c: cc });
    }
    if (id === 'huoshe') {
      const cc = rnd2() < .5 ? 'r' : 'b';
      const n = count(st, cc, 'P');
      setBuff(cc, { rad: Math.max(1, Math.min(2, Math.floor(n / 3))) });
      notes.push({ at: findK(st, cc), txt: '全军进一格', c: cc });
    }
    if (id === 'lizuoche') {
      const cc = rnd2() < .5 ? 'r' : 'b';
      st.noReinforce = { c: cc, until: st.ply + 4 };
      st.extra = { c: opp(cc), n: 1, until: st.ply + 6 };
      notes.push({ at: findK(st, opp(cc)), txt: '额外一手', c: opp(cc) });
    }
    if (id === 'maodun') {
      const cc = rnd2() < .5 ? 'r' : 'b';
      const d = DIRS4[(rnd2() * 4) | 0];
      setBuff(cc, { rad: 1, dir: d, only: ['N', 'R', 'L'] });
    }
    if (id === 'tuqiong') {
      const hasA = (c) => { for (let i = 0; i < 90; i++) { const p2 = st.b[i]; if (p2 && p2.c === c && p2.t === 'A') return true; } return false; };
      let cc = rnd2() < .5 ? 'r' : 'b';
      if (!hasA(cc) && hasA(opp(cc))) cc = opp(cc);
      st.assassin = { c: cc };
      st.assassinUsed = false;
      notes.push({ at: findK(st, opp(cc)), txt: '匕见', c: cc });
    }
    if (id === 'dafeng') {
      const near = [], wide = [];
      for (let i = 0; i < 90; i++) {
        const p = st.b[i];
        if (!p || p.t === 'K' || p.t === 'V') continue;
        const y = PY(i);
        if (y === 4 || y === 5) near.push(i);
        else if (y === 3 || y === 6) wide.push(i);
      }
      let cand = near.length >= 2 ? near : near.concat(wide);
      if (cand.length < 2) {
        cand = [];
        for (let i = 0; i < 90; i++) { const p = st.b[i]; if (p && p.t !== 'K' && p.t !== 'V') cand.push(i); }
      }
      if (cand.length >= 2) {
        const a1 = cand.splice(Math.floor(rnd() * cand.length), 1)[0];
        const a2 = cand.splice(Math.floor(rnd() * cand.length), 1)[0];
        const p1 = st.b[a1], p2 = st.b[a2];
        st.b[a1] = p2; st.b[a2] = p1;
        notes.push({ at: a1, txt: '风卷阵乱' }, { at: a2, txt: '风卷阵乱' });
      }
    }
    if (id === 'pengyue2') {
      const vi = vIdx(st);
      if (vi >= 0 && v && v.on) {
        if (v.owner) { v.cdT = 0; v.freeSkill = (v.freeSkill || 0) + 1; notes.push({ at: vi, txt: '诸侯骤起' }); }
        else { v.free = true; notes.push({ at: vi, txt: '诸侯观望' }); }
      } else if (v) {
        v.banMass = Math.max(v.banMass, st.ply + 1);
      }
    }
    if (id === 'yingbu2') {
      const vi = vIdx(st);
      if (vi >= 0 && v && v.on) {
        if (v.owner === 'b') {
          v.owner = null; v.idle = { r: 0, b: 0 }; v.lock = null; v.shield = null;
          notes.push({ at: vi, txt: '九江归汉' });
        } else if (!v.owner) {
          v.free = true; notes.push({ at: vi, txt: '汉使来盟' });
        } else if (v.owner === 'r') {
          v.freeSkill = (v.freeSkill || 0) + 1;   // 汉已掌诸侯：九江来附，再赠一术
          notes.push({ at: vi, txt: '九江助汉' });
        }
      }
    }
    if (id === 'guling' && v) v.banCopy = Math.max(v.banCopy, st.ply + 1);
    if (id === 'fanzeng') st.kDiag = false;   // 范增示玦：立刻解除「斜出必歇」
  }

  // 保护判定：只看事件「造成」的绝杀/无着，局面本来就如此时不吞掉事件
  function badState(st) {
    const lm = legalMoves(st);
    if (!lm.length) return true;
    for (const m of lm) {
      if (m.kind === 'assassin') continue;          // 刺杀是事件手段，不算已分胜负
      const q = st.b[m.to]; if (q && q.t === 'K') return true;
    }
    return false;
  }
  function evWouldEnd(st, before) {
    const after = badState(st);
    if (!after) return false;
    if (before && badState(before)) return false;   // 原本就已成杀，不怪事件
    return true;
  }

  // 直接以指定 id 开启事件（联机同步 / 手动触发）
  function startEvent(st, id, force) {
    const meta = EVENTS[id];
    if (!meta) return null;
    const cap = st.evMax == null ? 2 : st.evMax;
    if (!force && cap > 0 && (st.evCount || 0) >= cap) return null;
    const snap = clone(st);
    st.event = { id, until: st.ply + meta.dur, notes: [] };
    st.evCount = (st.evCount || 0) + 1;
    st.evLast = st.ply;
    st.evHistory = (st.evHistory || []).concat(id);
    evApplyStart(st, id);
    if (evWouldEnd(st, snap)) {
      for (const k of Object.keys(snap)) st[k] = snap[k];
      return null;
    }
    return st.event;
  }

  // 随机投掷：上限由 evMax 控制（0 = 关闭），间隔随上限自适应
  function rollEvent(st, force) {
    const cap = st.evMax == null ? 2 : st.evMax;
    if (!force) {
      if (st.event) return null;
      if (cap <= 0) return null;
      if (cap < 99 && (st.evCount || 0) >= cap) return null;
      if (st.ply < 8) return null;
      if (st.ply - (st.evLast == null ? -20 : st.evLast) < (cap >= 4 ? 7 : 10)) return null;
      if (mkRand(st, 5)() > 0.15) return null;
    }
    const pool = ['duandao', 'fanjian', 'shimian', 'aocang', 'dafeng'];
    if (count(st, 'r', 'A') > 0) pool.push('xiaohe', 'bashou', 'guling');
    if (findK(st, 'b') >= 0) pool.push('fanzeng');
    if (count(st, 'b', 'P') > 0) pool.push('chuge');
    if (count(st, 'b', 'P') > 0 && count(st, 'r', 'P') > 0) pool.push('aocang');
    if (count(st, 'r', 'R') + count(st, 'r', 'N') + count(st, 'r', 'C') + count(st, 'r', 'B') + count(st, 'r', 'P') > 0) pool.push('jixin');
    if (count(st, 'b', 'R') + count(st, 'b', 'N') + count(st, 'b', 'C') + count(st, 'b', 'B') > 0) pool.push('pengcheng2');
    let bn = 0;
    for (let i = 0; i < 90; i++) { const q = st.b[i]; if (q && q.c === 'b' && q.t !== 'K') bn++; }
    if (bn >= 3) pool.push('zhangliang');
    if (st.v && st.v.on && vIdx(st) >= 0) pool.push('yingbu2', 'pengyue2');
    if (['R', 'N', 'C', 'B', 'P'].some(t => (st.dead.r[t] || 0) + (st.dead.b[t] || 0) > 0)) pool.push('yuehe');
    // 续编事件池（条件宽松，找不到目标时由 evWouldEnd 兜底弃置）
    if ((st.dead.r.R || 0) + (st.dead.r.N || 0) + (st.dead.r.C || 0) + (st.dead.r.B || 0) + (st.dead.r.P || 0) > 0) pool.push('yuefa');
    if ((st.dead.b.R || 0) + (st.dead.b.N || 0) + (st.dead.b.C || 0) + (st.dead.b.B || 0) + (st.dead.b.P || 0) > 0) pool.push('jiangdong');
    pool.push('pofu', 'hongmenjian', 'shusun', 'bishangguan', 'fenqin', 'yifan', 'lishan', 'suche', 'yufu', 'tianheng', 'chuanxi', 'kengjiang', 'lisheng');
    if (count(st, 'b', 'P') > 0 && count(st, 'r', 'P') > 0) pool.push('fankuai');
    // 续编二：条件满足者才入池
    pool.push('fenbei', 'jinyi', 'muhou', 'qingzi', 'longju', 'wuyan', 'biej', 'sanhu',
              'heqin', 'zhilu', 'shaqiu', 'huoshe', 'maodun', 'tuqiong', 'jiezhu',
              'hanxinbing', 'caocan', 'wending', 'xiaogui', 'chengxiao');
    if ((st.grave || []).some(x => x.t === 'P' && x.c === 'b')) pool.push('baqi');
    if (st.v && st.v.on && !st.v.died) pool.push('fasan');
    if (count(st, 'r', 'P') >= 2) pool.push('lizuoche');
    const hist = st.evHistory || [];
    const uniq = pool.filter((id, i) => pool.indexOf(id) === i);
    let avail = uniq.filter(id => hist.indexOf(id) < 0);
    if (!avail.length) avail = uniq;
    const id = avail[Math.floor(mkRand(st, 7)() * avail.length)];
    return startEvent(st, id);
  }

  /* --------------------------- 着法生成 --------------------------- */
  function genMoves(st, color, opts) {
    const SKU = st.sk && st.sk[color];
    color = color || st.turn;
    opts = opts || {};
    const b = st.b, enemy = opp(color), out = [];
    let frozenK = null;

    const ev = evActive(st);
    const evId = ev ? ev.id : '';
    const BF = (st.buff && st.buff[color] && st.ply < st.buff[color].until) ? st.buff[color] : null;
    const KL = (st.kLock && st.ply < st.kLock.until) ? st.kLock.c : null;
    const noSkill = evId === 'duandao' || evId === 'aocang' || evId === 'bishangguan' || evId === 'lisheng';
    const v = st.v || null;
    const R = st.rules || null;
    // 剧本硬规则：整方僵直（纪信献祭）、单子锁锋（伏兵）
    if (R && R.freeze && R.freeze.side === color && st.ply < R.freeze.until) return [];
    const vOn = !!(v && v.on && vIdx(st) >= 0);
    const vI = vOn ? vIdx(st) : -1;
    const sealed = !!(v && v.seal[color] > st.ply);          // 被袭杀封印
    // 十面埋伏：楚子不得踏入汉宫
    const landOK = (j) => !(evId === 'shimian' && color === 'b' && inPal(PX(j), PY(j), 'r'));
    // 陈平反间：楚军此手不得吃对面之子
    const takeOK = (q) => !(q && q.t === 'K' && kImmune(st, q.c))
      && !(evId === 'shusun' && q && q.c === enemy)
      && !(evId === 'fanjian' && color === 'b' && q && q.c === enemy)
      && !(evId === 'jinyi' && color === 'r' && q && q.c === 'b');     // 锦衣夜行：汉军不得吃楚子
    const underWater = j => !!(R && R.water && ((j / 9) | 0) >= (R.water.y || 5) && ((j / 9) | 0) <= 5);
    const canLand = (j, p) => {
      const q = b[j];
      if (p.t !== 'V' && !landOK(j)) return false;
      if (underWater(j)) return false;                        // 濮阳决水：淹没之格不可落子
      if (!q) return true;
      // 霸王射帥：汉士此回合不得吃任何子（必须先于「可吃」判定）
      if (p.c === 'r' && p.t === 'A' && evId === 'bashou') return false;
      if (q.c === enemy || q.t === 'V') {
        // 萧何馈饷：红士此回合不可被吃
        if (evId === 'xiaohe' && q.c === 'r' && q.t === 'A') return false;
        if (q.t === 'K' && kImmune(st, q.c)) return false;   // 分我一杯羹／樊哙闯帐：汉帅免吃
        if (!takeOK(q)) return false;
        return true;
      }
      // 自吃开路：拥有该技能的势力，其将帅可吃己方子（断甬道/范增示玦期间禁用）
      const zc = st.rules ? st.rules.zichi : 'b';
      return p.t === 'K' && zc === p.c && !noSkill && evId !== 'fanzeng';
    };

    for (let i = 0; i < 90; i++) {
      const p = b[i];
      if (!p || p.c !== color) continue;
      if (underWater(i)) continue;   // 濮阳决水：水中的子不得移动
      // 固陵挫汉：招贤归来之子此回合不得动
      if (evId === 'guling' && p.reborn) continue;
      // 约法三章／江东子弟：归队之子本回合不得动
      if (p.temp && (evId === 'yuefa' || evId === 'jiangdong')) continue;
      // 彭城狂飙：只许择定之子再动
      if (st.dbl && st.dbl.c === color && p.id !== st.dbl.id && !opts.ignoreDbl) continue;
      // 藩旗锁路：被锁之子一回合不可动
      if (v && v.lock && v.lock.c === color && v.lock.at === i && st.ply < v.lock.until) continue;
      // 伏兵 / 锁锋：此子被封
      const qd = R && R.qidi && R.qidi.c === color && st.ply < R.qidi.until;   // 弃地诱敌：全军免锁
      const fuB = !!(R && R.fushi && R.fushi.side === color && p.t === 'P');   // 富庶粮足：齐兵不吃锁锋
      if (!qd && !fuB && R && R.sq && R.sq[i] && st.ply < R.sq[i]) continue;
      // 霸王善射：红帅被锁
      if (R && p.t === 'K' && color === 'r' && R.kLockR && st.ply < R.kLockR) continue;
      const x = PX(i), y = PY(i);
      const pt = (st.swapMove && st.swapMove[p.id]) || p.mv || p.t;   // 指鹿为马：走法被换（字面仍是本子）

      if (p.t === 'K' && bwSide(st) === color) {
        const km = [];
        for (const j of bkGeom(st, i, color)) {
          if (!canLand(j, p)) continue;
          const q = b[j];
          const isFly = !!(q && q.t === 'K' && q.c !== color);
          // 斜出必歇：本回合只许直走一格（照面直取除外）
          if (st.kDiag && !isFly && evId !== 'fanzeng') {
            const ax = Math.abs(PX(j) - x), ay = Math.abs(PY(j) - y);
            if (ax + ay !== 1) continue;
          }
          km.push({ from: i, to: j, kind: isFly ? 'flying' : (inPal(PX(i), PY(i), color) ? 'teleport' : 'move'), cap: !!q, own: !!q && q.c === color });
        }
        // 锁宫（分我一杯羹／图穷匕见）：帅座不可动，若已无他子可动则解冻
        if (KL === color || (evId === 'fenbei' && color === 'r')) { if (!out.length) frozenK = km; continue; }
        // 食己子滞将：本回合不动将（若已无他子可动，则解冻）
        if (st.kFrozen) { frozenK = km; continue; }
        out.push(...km);
        continue;
      }

      if (p.t === 'K') {                       // 常将/帅：九宫内正交一步，不可直取对方将帅
        const km = [];
        for (const [dx, dy] of DIRS4) {
          const nx = x + dx, ny = y + dy;
          if (!inB(nx, ny) || !inPal(nx, ny, color)) continue;
          const j = IX(nx, ny), q = b[j];
          if (q && q.c === color) continue;
          if (q && q.c !== color && q.t === 'K') continue;   // 将帅不得面取，须靠霸王照面
          km.push({ from: i, to: j, kind: 'move', cap: !!q });
        }
        // 荥阳突围：本局特例，红帅可沿最上行（突围线）横行至出口
        if (R && R.escape && color === 'r') {
          for (const dx of [-1]) {
            let nx = x + dx;
            while (nx >= 0 && nx <= 8) {
              const j = IX(nx, y), q = b[j];
              if (q) {
                if (q.c === 'b' && q.t !== 'K') km.push({ from: i, to: j, kind: 'move', cap: true });
                break;
              }
              km.push({ from: i, to: j, kind: 'move', cap: false });
              nx += dx;
            }
          }
        }
        // 萧何馈饷：帅座不可轻动（但若红方再无他子可动，则解冻，免得局面卡死）
        if (evId === 'xiaohe' || evId === 'fenbei' || (KL && KL === color)) { if (!out.length) frozenK = km; continue; }
        if (evId === 'bashou') continue;                   // 霸王射帥：帅座铁定不动
        out.push(...km);
        continue;
      }

      if (pt === 'A' && p.t !== 'K') {
        // 图穷匕见：士执匕首直取敌帅（刺客随后自毁，帅锁步）
        if (st.assassin && st.assassin.c === color && !st.assassinUsed) {
          const foeK = findK(st, enemy);
          if (foeK >= 0) out.push({ from: i, to: foeK, kind: 'assassin', cap: true });
        }
        for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (!inB(nx, ny) || !inPal(nx, ny, color)) continue;
          const j = IX(nx, ny);
          if (!canLand(j, p)) continue;
          out.push({ from: i, to: j, kind: 'move', cap: !!b[j] });
        }
        continue;
      }

      if (pt === 'B' && p.t !== 'K') {
        for (const [dx, dy] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) {
          const nx = x + dx, ny = y + dy;
          if (!inB(nx, ny)) continue;
          if (color === 'r' ? ny > 4 : ny < 5) continue;      // 不过河
          if (b[IX(x + dx / 2, y + dy / 2)]) continue;         // 塞象眼
          const j = IX(nx, ny);
          if (!canLand(j, p)) continue;
          out.push({ from: i, to: j, kind: 'move', cap: !!b[j] });
        }
        continue;
      }

      if (pt === 'N' && p.t !== 'K') {
        for (const [dx, dy] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) {
          const nx = x + dx, ny = y + dy;
          if (!inB(nx, ny)) continue;
          const lx = x + (Math.abs(dx) === 2 ? dx / 2 : 0);
          const ly = y + (Math.abs(dy) === 2 ? dy / 2 : 0);
          if (b[IX(lx, ly)]) continue;                          // 蹩马腿
          const j = IX(nx, ny);
          if (!canLand(j, p)) continue;
          out.push({ from: i, to: j, kind: 'move', cap: !!b[j] });
        }
        continue;
      }

      if (pt === 'R' && p.t !== 'K') {
        for (const [dx, dy] of DIRS4) {
          let nx = x + dx, ny = y + dy;
          let screened = false;
          while (inB(nx, ny)) {
            const j = IX(nx, ny), q = b[j];
            if (!q) { if (!screened && landOK(j)) out.push({ from: i, to: j, kind: 'move', cap: false }); }
            else if (!screened) {
              if ((q.c === enemy || q.t === 'V') && takeOK(q) && landOK(j)) out.push({ from: i, to: j, kind: 'move', cap: true });
              if (!(BF && BF.ride && !st.rideUsed)) break;
              screened = true;                 // 问鼎中原：隔一子再吃
            } else {
              if ((q.c === enemy || q.t !== 'V') && q.c === enemy && takeOK(q) && landOK(j)) out.push({ from: i, to: j, kind: 'move', cap: true, over: true });
              break;
            }
            if (R && R.snow && PY(i) <= 2) break;
            nx += dx; ny += dy;
          }
        }
        continue;
      }

      if (pt === 'C' && p.t !== 'K') {
        for (const [dx, dy] of DIRS4) {
          let nx = x + dx, ny = y + dy, screen = false;
          while (inB(nx, ny)) {
            const j = IX(nx, ny), q = b[j];
            if (!screen) {
              if (!q) { if (landOK(j)) out.push({ from: i, to: j, kind: 'move', cap: false }); }
              else screen = true;
            } else {
              if (q) {
                if ((q.c === enemy || q.t === 'V') && takeOK(q) && landOK(j)) out.push({ from: i, to: j, kind: 'move', cap: true });
                break;
              }
            }
            if (R && R.snow && PY(i) <= 2) break;
            nx += dx; ny += dy;
          }
        }
        continue;
      }

      if (pt === 'Y' && p.t !== 'K') {                        // 射士：横竖一格，不能斜走
        for (const [dx, dy] of DIRS4) {
          const nx = x + dx, ny = y + dy;
          if (!inB(nx, ny)) continue;
          const j = IX(nx, ny);
          if (!canLand(j, p)) continue;
          out.push({ from: i, to: j, kind: 'move', cap: !!b[j] });
        }
        continue;
      }

      if (pt === 'L' && p.t !== 'K') {                        // 游骑：走日字，无蹩马腿
        const noPal = (p.u === '代骑');          // 代骑不能进九宫
        for (const [dx, dy] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) {
          const nx = x + dx, ny = y + dy;
          if (!inB(nx, ny)) continue;
          if (noPal && (inPal(nx, ny, 'r') || inPal(nx, ny, 'b'))) continue;
          const j = IX(nx, ny);
          if (!canLand(j, p)) continue;
          out.push({ from: i, to: j, kind: 'move', cap: !!b[j] });
        }
        // 雪原游骑：站雪地格可斜走一格（匈奴骑射之利）
        if (terrOf(st, i) === 2) {
          for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const nx = x + dx, ny = y + dy;
            if (!inB(nx, ny)) continue;
            if (noPal && (inPal(nx, ny, 'r') || inPal(nx, ny, 'b'))) continue;
            const j = IX(nx, ny);
            if (!canLand(j, p)) continue;
            out.push({ from: i, to: j, kind: 'move', cap: !!b[j] });
          }
        }
        continue;
      }

      if (pt === 'P' && p.t !== 'K') {
        const u = p.u || '';
        const fwd = color === 'r' ? 1 : -1;
        const hold = !!(R && R.pawnHold && R.pawnHold.side === color && st.ply < R.pawnHold.until);
        const dirs = [fwd];
        if (u === '戍卒长' || u === '亭卒') dirs.push(-fwd);          // 可后退一格
        if (u === '刑徒') { dirs.length = 0; dirs.push(fwd); }       // 刑徒不能后退
        if (!hold) for (const d of dirs) {
          const fy2 = y + d;
          if (!inB(x, fy2)) continue;
          const j = IX(x, fy2);
          if (canLand(j, p)) out.push({ from: i, to: j, kind: 'move', cap: !!b[j] });
        }
        const crossed = color === 'r' ? y >= 5 : y <= 4;
        if (crossed || u === '降卒') {                                 // 降卒未过河亦可横走
          const lat = (u === '降卒') ? [-1, 1] : [-1, 1];
          for (const dx of lat) {
            const nx2 = x + dx;
            if (!inB(nx2, y)) continue;
            const j = IX(nx2, y);
            if (canLand(j, p)) out.push({ from: i, to: j, kind: 'move', cap: !!b[j] });
          }
        }
        if (evId === 'hanxinbing' && color === 'r') {                  // 韩信点兵：诸兵可进两格
          const y1 = y + fwd, y2 = y + fwd * 2;
          if (inB(x, y1) && inB(x, y2) && !b[IX(x, y1)] && !b[IX(x, y2)]) {
            out.push({ from: i, to: IX(x, y2), kind: 'move', cap: false });
          }
        }
        if (u === '魏武卒') {                                          // 重装士：可斜走一格
          for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const nx2 = x + dx, ny2 = y + dy;
            if (!inB(nx2, ny2)) continue;
            const j = IX(nx2, ny2);
            if (canLand(j, p)) out.push({ from: i, to: j, kind: 'move', cap: !!b[j] });
          }
        }
        continue;
      }
    }

    /* ---------- 诸侯王：结盟后由盟主操控 / 三种互动 ---------- */
    if (vOn && !sealed) {
      // 附庸王朝：八向一格，不入九宫，不能吃将帅
      if (v.owner === color) {
        const vx = PX(vI), vy = PY(vI);
        for (const [dx, dy] of DIRS8) {
          const nx = vx + dx, ny = vy + dy;
          if (!inB(nx, ny)) continue;
          if (inPal(nx, ny, 'r') || inPal(nx, ny, 'b')) continue;
          const j = IX(nx, ny), q = b[j];
          if (q && q.t === 'K') continue;
          if (q && !takeOK(q)) continue;   // 陈平反间：代主亦不得吃汉军
          if (q && evId === 'xiaohe' && q.c === 'r' && q.t === 'A') continue;  // 萧何馈饷：汉士不可吃
          out.push({ from: vI, to: j, kind: 'vmove', cap: !!q });
        }
      }
      if (!noSkill && !st.dbl) {
        if (!v.owner) {
          // 约盟拉拢：己方子贴邻诸侯，弃一手发起结盟
          for (let i = 0; i < 90; i++) {
            const p = b[i];
            if (!p || p.c !== color) continue;
            if (!adj8(i, vI)) continue;
            if (v.lock && v.lock.c === color && v.lock.at === i && st.ply < v.lock.until) continue;
            out.push({ from: i, to: vI, kind: 'ally' });
          }
        } else if (!st.dbl && v.owner === color && (v.freeSkill > 0 || (v.used[color] < 2 && st.ply >= v.cdT))) {
          for (let i = 0; i < 90; i++) {
            const q = b[i];
            if (!q || q.c !== enemy || q.t === 'K' || q.t === 'V') continue;
            out.push({ from: vI, to: i, kind: 'vlock' });
          }
          if (!v.shield || v.shield.c !== enemy) out.push({ from: vI, to: vI, kind: 'vshield' });
        }
      }
    }

    /* ---------- 楚兵冲锋：诸卒齐进（拥有「楚兵冲锋」的一方，默认黑·楚） ---------- */
    const massSide = R ? (R.mass || '') : 'b';
    if (massSide === color && !noSkill && !st.dbl) {
      const steps = [];
      const dy = color === 'b' ? -1 : 1;            // 兵卒前进方向随阵营
      if (!(v && v.banMass >= st.ply)) {
        for (let i = 0; i < 90; i++) {
          const p = b[i];
          if (!p || p.c !== color || p.t !== 'P') continue;
          const y = PY(i);
          if (y + dy < 0 || y + dy > 9) continue;
          const j = IX(PX(i), y + dy), q = b[j];
          if (q && q.c === color) continue;           // 己方挡住，停步
          if (!landOK(j)) continue;                   // 十面埋伏：不得踏入汉宫
          if (q && !takeOK(q)) continue;              // 陈平反间：不得吃汉军
          if (q && evId === 'xiaohe' && q.c === 'r' && q.t === 'A') continue; // 萧何馈饷：汉士不可吃
          steps.push({ from: i, to: j, cap: !!q });
        }
      }
      if (steps.length && evId !== 'chuge' && !(R && R.banMass > st.ply)) out.push({ from: -1, to: -1, kind: 'mass', steps });
    }

    /* ---------- 诸侯援兵：挂一道援兵令，抵消敌方下一道主动技能 ---------- */
    if (!noSkill && !st.dbl && !st.skv && (SKU && SKU.zhuhou > 0) && !(R && R.banZhuhou)) {
      out.push({ from: -1, to: -1, kind: 'zhuhou' });
    }

    /* ---------- 乌江渡：楚将渡河落卒（仅黑·楚持有） ---------- */
    if (!noSkill && !st.dbl) {
      const k = findK(st, color);
      const maxP = (MAXCNT[color] && MAXCNT[color].P) || 5;
      // 蓄势是「楚将渡河」换来的，只归黑方；红方（汉）不得借用，只有剧本授予的 spawn 才另算
      const charged = (color === 'b') && !!st.charge;
      if (k >= 0 && (charged || (SKU && SKU.spawn > 0)) && count(st, color, 'P') < maxP &&
          !(R && R.allowSpawn === false)) {
        let cand;
        if (R && R.spawnBack === color) {         // 剧本落卒：只许落在本方底线
          cand = [];
          const yy = color === 'b' ? 9 : 0;
          for (let x = 0; x < 9; x++) { const j = IX(x, yy); if (!b[j]) cand.push(j); }
        } else cand = opts.spawnLimit ? spawnCandidates(st, k, color) : ownEmpties(st, color);
        for (const j of cand) out.push({ from: k, to: j, kind: 'spawn' });
      }
    }

    /* ---------- 纪信诳楚：汉子一念入宫 ---------- */
    const jxS = (st.rules && st.rules.jixinSide) || gsSide(st) || 'r';
    if ((evId === 'jixin' || (SKU && SKU.jixin > 0)) && color === jxS) {
      const foePal = jxS === 'r' ? 'b' : 'r';       // 直入敌方九宫
      for (let i = 0; i < 90; i++) {
        const p = b[i];
        if (!p || p.c !== jxS || p.t === 'K') continue;
        if (evId === 'guling' && p.reborn) continue;
        for (let y = 0; y <= 2; y++) {
          for (let x = 3; x <= 5; x++) {
            const j = IX(x, y);
            if (j === i) continue;
            const q = b[j];
            if (q && (q.c === jxS || q.t === 'K' || q.t === 'V')) continue;
            out.push({ from: i, to: j, kind: 'jixin', cap: !!q });
          }
        }
      }
    }

    /* ---------- 张良筹谋：暗易楚军二三子 ---------- */
    if ((evId === 'zhangliang' || (SKU && SKU.zhangliang > 0)) && color === 'r') {
      const cand = [];
      for (let i = 0; i < 90; i++) { const q = b[i]; if (q && q.c === 'b' && q.t !== 'K') cand.push(i); }
      if (cand.length >= 2) {
        const rnd = mkRand(st, 23);
        // 先把不同兵种各取一枚：同种子互换等于没换，玩家看不出效果
        const byType = {};
        for (const i of cand) { const t = b[i].t; (byType[t] = byType[t] || []).push(i); }
        const pick = [];
        for (const t of Object.keys(byType)) {
          const arr = byType[t];
          pick.push(arr.splice(Math.floor(rnd() * arr.length), 1)[0]);
          if (pick.length >= 4) break;
        }
        // 补到三子，优先不同兵种
        const rest = [];
        for (const t of Object.keys(byType)) for (const i of byType[t]) rest.push(i);
        while (pick.length < 3 && rest.length) {
          const k2 = Math.floor(rnd() * rest.length);
          pick.push(rest.splice(k2, 1)[0]);
        }
        const swaps = [];
        if (pick.length >= 3) {
          // 轮转：每枚子都换到别处，避免两两互换后「原地不动」
          for (let n = 0; n < pick.length; n++) swaps.push([pick[n], pick[(n + 1) % pick.length]]);
        } else {
          swaps.push([pick[0], pick[1]]);
        }
        out.push({ from: -1, to: -1, kind: 'zhangliang', swaps });
      }
    }

    /* ---------- 汉王亲军：无韩信之汉，诸子随机飞入己方九宫（限一次） ---------- */
    if (!noSkill && R && R.feixin === color && st.sk && st.sk[color] && st.sk[color].feixin > 0) {
      const y0 = color === 'r' ? 0 : 7;
      let room = 0, mine = 0;
      for (let y = y0; y <= y0 + 2; y++) {
        for (let x = 3; x <= 5; x++) {
          const j = IX(x, y), q = b[j];
          if (!q || (q.c !== color && q.t !== 'K' && q.t !== 'V')) room++;
        }
      }
      for (let i = 0; i < 90; i++) { const p = b[i]; if (p && p.c === color && p.t !== 'K') mine++; }
      if (room > 0 && mine > 0) {
        // 先演算一遍：飞完之后自帅不可被将（避免「飞入九宫」变成送将）
        const sim0 = apply(st, { from: -1, to: -1, kind: 'feixin' }).state;
        const kk0 = findK(sim0, color);
        if (kk0 >= 0 && !attacked(sim0, kk0, opp(color))) out.push({ from: -1, to: -1, kind: 'feixin' });
      }
    }

    /* ---------- 开封：云梯越墙（一次性，落城墙行空位） ---------- */
    if (!noSkill && R && R.yunti && R.yunti.c === color && R.yunti.left > 0 && R.yunti.cells && R.yunti.cells.length) {
      for (let i = 0; i < 90; i++) {
        const p = b[i];
        if (!p || p.c !== color || p.t === 'K') continue;
        for (const j of R.yunti.cells) {
          if (st.b[j]) continue;
          if (j === i) continue;
          out.push({ from: i, to: j, kind: 'yunti' });
        }
      }
    }

    /* ---------- 彭城狂飙：择一子连驰 ---------- */
    if ((evId === 'pengcheng2' || evId === 'pofu' || (SKU && SKU.dblpick > 0)) && !st.dbl && !opts.ignoreDbl
        && ((evId === 'pengcheng2' || evId === 'pofu') ? color === 'b' : true)) {
      const onlyLongju = !!(R && R.longju && R.longju.side === color && evId !== 'pengcheng2');
      for (let i = 0; i < 90; i++) {
        const p = b[i];
        if (!p || p.c !== color || p.t === 'K') continue;
        if (onlyLongju && p.u !== '龙且') continue;        // 龙且轻进：只许龙且
        out.push({ from: i, to: i, kind: 'dblpick' });
      }
    }

    /* ---------- 剧本主动技：驱羊 / 劲弩 / 火牛 / 决河 / 劫粮 / 纵横 / 刺秦 ---------- */
    if (!noSkill && !st.dbl) {
      // 驱羊入死地：邻旁敌兵被推退一格（赵）
      if (R && R.quyang && R.quyang.side === color && R.quyang.ply !== st.ply) {
        for (let i = 0; i < 90; i++) {
          const p = b[i]; if (!p || p.c !== color || p.t === 'K') continue;
          const x0 = PX(i), y0 = PY(i);
          for (const [dx, dy] of DIRS4) {
            const nx = x0 + dx, ny = y0 + dy;
            if (!inB(nx, ny)) continue;
            const j = IX(nx, ny), q = b[j];
            if (!q || q.c === color || q.t !== 'P') continue;
            if (q.u === '魏壁垒兵' && inPal(PX(j), PY(j), q.c)) continue;
            out.push({ from: i, to: j, kind: 'push' });
          }
        }
      }
      // 劲弩：任一敌子被推退一格，退不动就锁一回合（韩）
      if (SKU && SKU.push2 > 0 && (R ? (R.jnPly || -9) + 4 <= st.ply : true)) {
        for (let i = 0; i < 90; i++) {
          const q = b[i];
          if (!q || q.c !== enemy || q.t === 'K' || q.t === 'V') continue;
          out.push({ from: -1, to: i, kind: 'push2' });
        }
      }
      // 火牛阵：整行敌子后退一格（齐，整局一次）
      if (SKU && SKU.bull > 0) {
        for (let y = 0; y < 10; y++) {
          let has = false;
          for (let x = 0; x < 9; x++) { const q = b[IX(x, y)]; if (q && q.c === enemy && q.t !== 'K') { has = true; break; } }
          if (has) out.push({ from: -1, to: y, kind: 'bull' });
        }
      }
      // 决河灌敌：整行敌子被水推退并锁锋（魏，整局一次）
      if (SKU && SKU.flood > 0) {
        for (let y = 0; y < 10; y++) {
          let has = false;
          for (let x = 0; x < 9; x++) { const q = b[IX(x, y)]; if (q && q.c === enemy && q.t !== 'K') { has = true; break; } }
          if (has) out.push({ from: -1, to: y, kind: 'flood' });
        }
      }
      // 劫粮：移除敌方最靠前的一枚兵（流寇）
      if (SKU && SKU.raid > 0) {
        const dirty = [];
        for (let i = 0; i < 90; i++) { const q = b[i]; if (q && q.c === enemy && q.t === 'P') dirty.push(i); }
        if (dirty.length) out.push({ from: -1, to: -1, kind: 'raid' });
      }
      // 纵横：己方两子互换（韩）
      if (SKU && SKU.swap > 0 && (R ? (R.zwPly || -9) + 6 <= st.ply : true)) {
        const mine = [];
        for (let i = 0; i < 90; i++) { const p = b[i]; if (p && p.c === color && p.t !== 'K' && p.t !== 'V') mine.push(i); }
        for (const a of mine) for (const c2 of mine) {
          if (a === c2) continue;
          out.push({ from: a, to: c2, kind: 'swap' });
        }
      }
      // 刺秦突袭：士沿直线突进至多三格，可吃（燕，整局一次）
      if (SKU && SKU.dash > 0) {
        for (let i = 0; i < 90; i++) {
          const p = b[i]; if (!p || p.c !== color || p.t !== 'A') continue;
          const x0 = PX(i), y0 = PY(i);
          for (const [dx, dy] of DIRS4) {
            for (let k = 1; k <= 3; k++) {
              const nx = x0 + dx * k, ny = y0 + dy * k;
              if (!inB(nx, ny)) break;
              const j = IX(nx, ny), q = b[j];
              if (!q) { out.push({ from: i, to: j, kind: 'dash' }); continue; }
              if (q.c === enemy && q.t !== 'K' && q.t !== 'V') out.push({ from: i, to: j, kind: 'dash', cap: true });
              break;
            }
          }
        }
      }
    }

    // 将已无他子可动时解冻，避免误判「无子可动」
    if (frozenK && out.length === 0) out.push(...frozenK);

    // 全军加一格（卿子冠军／沐猴而冠／锦衣夜行／龙且轻敌／伙涉为王／冒顿鸣镝／霸上斩之）
    const RAD = Math.max((BF && BF.rad) || 0, (R && R.attack2 === color) ? 1 : 0);
    if (RAD > 0) {
      const dirsB = (BF && BF.dir) ? [BF.dir] : DIRS4;
      for (let i = 0; i < 90; i++) {
        const p = b[i];
        if (!p || p.c !== color || p.t === 'K') continue;
        if (BF && BF.only && BF.only.indexOf(p.t) < 0) continue;
        if (st.dbl && st.dbl.c === color && p.id !== st.dbl.id && !opts.ignoreDbl) continue;
        const seen = new Set();
        for (const m0 of out) if (m0.from === i) seen.add(m0.to);
        const x0 = PX(i), y0 = PY(i);
        for (const [dx, dy] of dirsB) {
          for (let s2 = 1; s2 <= RAD; s2++) {
            const nx = x0 + dx * s2, ny = y0 + dy * s2;
            if (!inB(nx, ny)) break;
            if (p.t === 'A' && !inPal(nx, ny, color)) break;                       // 士不出宫
            if (p.t === 'B' && (color === 'r' ? ny > 4 : ny < 5)) break;           // 象不过河
            const j = IX(nx, ny);
            if (!canLand(j, p)) break;
            if (!seen.has(j)) { seen.add(j); out.push({ from: i, to: j, kind: 'move', cap: !!b[j] }); }
            if (b[j]) break;
          }
        }
      }
    }

    // 只进不退（沐猴而冠／锦衣夜行／无颜东渡／龙且轻敌）
    if (BF && BF.noRetreat) {
      const back = color === 'b' ? 1 : -1;
      const only = BF.noRetreat === 'K' ? 'K' : null;
      for (let k = out.length - 1; k >= 0; k--) {
        const m = out[k];
        if (m.from < 0 || m.to < 0) continue;
        const mv0 = b[m.from];
        if (only && (!mv0 || mv0.t !== only)) continue;
        if (PY(m.to) === PY(m.from) + back) out.splice(k, 1);
      }
    }

    // 破釜沉舟：第二步不得后退（黑方 y 增大为前进，红方 y 减小为前进；横走不算退）
    if (st.dbl && evActive(st) && evActive(st).id === 'pofu') {
      const fwd = st.dbl.c === 'b' ? 1 : -1;
      for (let k = out.length - 1; k >= 0; k--) {
        const m = out[k];
        if (m.from < 0 || m.to < 0) continue;
        const dy = PY(m.to) - PY(m.from);
        if (dy * fwd < 0) out.splice(k, 1);      // 朝本方后方去的一律不许
      }
    }

    // 地形（普通模式开启后）：水/墙不可停留，隘口/城墙阻断车炮直线
    if (st.terr) {
      const f = filtTerr(st, out);
      if (f.length) return f;
      const ev2 = evActive(st);
      if (ev2 && (ev2.id === 'shusun' || ev2.id === 'fenqin')) return out;   // 极端叠加时兜底，避免误判无着
      return f;
    }

    return out;
  }

  /* 地形过滤：4 河道不可停、5 城墙不可入且阻断直线、3 隘口阻断直线 */
  function terrOf(st, i) { return (st.terr && i >= 0 && i < 90) ? (st.terr[i] | 0) : 0; }
  function filtTerr(st, list) {
    const b = st.b, res = [];
    for (const m of list) {
      if (m.from < 0 || m.to < 0) { res.push(m); continue; }   // 技能型着法（瞬移/易阵）不受地形限制
      const t = terrOf(st, m.to);
      const p = b[m.from];
      const RR = st.rules || null;
      // 大梁水网：魏子把河道当陆地（可停可走）
      const riverOK = !!(t === 4 && RR && RR.shuiwang && p && p.c === RR.shuiwang.side);
      const xiangOK = !!(p && p.u === '巷兵');                 // 巷兵可站屋格、可穿屋
      if (t === 5 && !xiangOK) continue;                       // 城墙不可进入（巷兵除外）
      if (t === 4 && !riverOK) continue;                       // 河道不可停留
      // 塞王据关：三秦之子站在隘口，斜向吃不着
      if (RR && RR.saiwang && p && p.c !== RR.saiwang.side) {
        const q0 = b[m.to];
        if (q0 && q0.c === RR.saiwang.side && q0.t !== 'K' && t === 3) {
          const dx0 = Math.abs(PX(m.to) - PX(m.from)), dy0 = Math.abs(PY(m.to) - PY(m.from));
          if (dx0 && dy0) continue;
        }
      }
      // 巷陌（7）：横向一次只能挪一格，车炮亦然
      if ((t === 7 || terrOf(st, m.from) === 7) && PX(m.from) !== PX(m.to) && PY(m.from) === PY(m.to)
          && Math.abs(PX(m.to) - PX(m.from)) > 1 && m.kind !== 'teleport') continue;
      if (p && (p.t === 'R' || p.t === 'C') && m.kind !== 'teleport') {
        const x1 = PX(m.from), y1 = PY(m.from), x2 = PX(m.to), y2 = PY(m.to);
        if (x1 === x2 || y1 === y2) {
          let blocked = false;
          const dx = Math.sign(x2 - x1), dy = Math.sign(y2 - y1);
          let x = x1 + dx, y = y1 + dy;
          while (x !== x2 || y !== y2) {
            const tt = terrOf(st, y * 9 + x);
            if (tt === 3 || tt === 5 || tt === 8) { blocked = true; break; }   // 隘口/山壁/城垣 阻车炮
            x += dx; y += dy;
          }
          if (blocked) continue;
        }
      }
      res.push(m);
    }
    return res;
  }

  // 乌江渡：只能落在楚地（黑方半场，y>=5）的空格
  function ownEmpties(st, color) {
    const c = color || 'b', r = [];
    for (let i = 0; i < 90; i++) if (!st.b[i] && (c === 'b' ? PY(i) >= 5 : PY(i) <= 4)) r.push(i);
    return r;
  }
  // AI 用：楚地靠前线的落点优先，避免分支炸开
  function spawnCandidates(st, k, color) {
    const c = color || 'b', kx = PX(k), list = [];
    for (let i = 0; i < 90; i++) {
      if (st.b[i]) continue;
      if (c === 'b' ? PY(i) < 5 : PY(i) > 4) continue;
      list.push({ i, score: (c === 'b' ? PY(i) - 5 : 4 - PY(i)) * 3 + Math.abs(PX(i) - kx) });
    }
    list.sort((a, b2) => a.score - b2.score);
    return list.slice(0, 20).map(o => o.i);
  }

  /* ------------------------- 攻击判定（快速） ------------------------- */
  function attacked(st, t, by) {
    const b = st.b, tx = PX(t), ty = PY(t);
    const en = by;

    // 黑将：九宫全控 + 王步 + 照面
    if (en === 'b') {
      const k = findK(st, 'b');
      if (k >= 0) {
        const kx = PX(k), ky = PY(k);
        const pal = palAt(kx, ky);
        if (pal && inPal(tx, ty, pal)) return true;                 // 九宫内任意一点
        const dx = Math.abs(kx - tx), dy = Math.abs(ky - ty);
        if (pal ? (dx + dy === 1) : (Math.max(dx, dy) === 1)) return true;
        if (kx === tx && clearBetween(st, k, t)) return true;        // 将帅照面
      }
    } else {
      // 红帅：正交相邻
      const k = findK(st, 'r');
      if (k >= 0 && Math.abs(PX(k) - tx) + Math.abs(PY(k) - ty) === 1) return true;
    }

    // 马
    for (const [dx, dy] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) {
      const nx = tx + dx, ny = ty + dy;
      if (!inB(nx, ny)) continue;
      const q = b[IX(nx, ny)];
      if (!q || q.c !== en || q.t !== 'N') continue;
      const lx = nx + (Math.abs(dx) === 2 ? -dx / 2 : 0);
      const ly = ny + (Math.abs(dy) === 2 ? -dy / 2 : 0);
      if (!b[IX(lx, ly)]) return true;
    }

    // 车 / 炮（正交扫描）
    for (const [dx, dy] of DIRS4) {
      let nx = tx + dx, ny = ty + dy, screens = 0;
      while (inB(nx, ny)) {
        const q = b[IX(nx, ny)];
        if (q) {
          if (screens === 0) {
            if (q.c === en && q.t === 'R') return true;
            screens = 1;
          } else {
            if (q.c === en && q.t === 'C') return true;
            break;
          }
        }
        nx += dx; ny += dy;
      }
    }

    // 象
    for (const [dx, dy] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) {
      const nx = tx + dx, ny = ty + dy;
      if (!inB(nx, ny)) continue;
      const q = b[IX(nx, ny)];
      if (!q || q.c !== en || q.t !== 'B') continue;
      if (en === 'r' ? ny > 4 : ny < 5) continue;
      if (b[IX(tx + dx / 2, ty + dy / 2)]) continue;
      return true;
    }
    // 士
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = tx + dx, ny = ty + dy;
      if (!inB(nx, ny)) continue;
      const q = b[IX(nx, ny)];
      if (!q || q.c !== en || q.t !== 'A') continue;
      if (!inPal(nx, ny, en) || !inPal(tx, ty, en)) continue;
      return true;
    }
    // 兵 / 卒
    if (en === 'r') {
      const f = IX(tx, ty - 1);
      if (ty - 1 >= 0) { const q = b[f]; if (q && q.c === 'r' && q.t === 'P') return true; }
      for (const dx of [-1, 1]) {
        const nx = tx + dx;
        if (!inB(nx, ty)) continue;
        const q = b[IX(nx, ty)];
        if (q && q.c === 'r' && q.t === 'P' && ty >= 5) return true;
      }
    } else {
      if (ty + 1 < 10) {
        const q = b[IX(tx, ty + 1)];
        if (q && q.c === 'b' && q.t === 'P') return true;
      }
      for (const dx of [-1, 1]) {
        const nx = tx + dx;
        if (!inB(nx, ty)) continue;
        const q = b[IX(nx, ty)];
        if (q && q.c === 'b' && q.t === 'P' && ty <= 4) return true;
      }
    }
    return false;
  }
  function inCheck(st, c) {
    const kk = findK(st, c);
    if (kk < 0) return true;
    return attacked(st, kk, opp(c));
  }

  /* ---------------------------- 落子 ---------------------------- */
  // 诸侯缓兵：抵消敌方一次奇谋
  function vCancel(st, color, ev, what) {
    const v = st.v;
    if (!v || !v.on || !v.shield) return false;
    if (v.shield.c !== color) return false;
    // 埋伏只解「下一次」奇谋，解开即用尽；期间不可再叠第二道
    v.shield = null;
    ev.push({ type: 'vcancel', c: color, what });
    return true;
  }

  // 每手之后的诸侯王事务：叛离 / 英布倒戈 / 列国择主
  function vTick(st, mover, ev) {
    const v = st.v;
    if (!v || !v.on) return;
    const vi = vIdx(st);
    if (vi < 0) return;

    if (v.owner && mover === v.owner) {
      let near = false;
      for (const [dx, dy] of DIRS8) {
        const nx = PX(vi) + dx, ny = PY(vi) + dy;
        if (!inB(nx, ny)) continue;
        const q = st.b[IX(nx, ny)];
        if (q && q.c === v.owner) { near = true; break; }
      }
      if (near) v.idle[v.owner] = 0;
      else if (++v.idle[v.owner] >= 2) {
        const old = v.owner;
        v.owner = null; v.idle = { r: 0, b: 0 }; v.shield = null; v.lock = null;
        ev.push({ type: 'defect', c: old, at: vi });
      }
    }

    if (v.owner && v.variant === 'yingbu' && !v.flip && st.ply - (v.allyPly || 0) >= 6) {
      const old = v.owner;
      v.owner = opp(old); v.flip = 1; v.idle = { r: 0, b: 0 };
      v.shield = null; v.lock = null;
      ev.push({ type: 'flip', from: old, to: v.owner, at: vi });
    }

    if (!v.shiji && st.ply >= 16) {
      v.shiji = true; v.free = true;
      ev.push({ type: 'shiji', at: vi });
    }
  }

  // 剧本军令：用一次少一次
  function useSk(st, color, kind) {
    if (st.sk && st.sk[color] && st.sk[color][kind] > 0) st.sk[color][kind]--;
  }

  function applyCore(st0, mv) {
    const st = clone(st0);
    const ev = [];

    /* —— 彭城狂飙：先择一子，再连驰两步（择子不耗回合） —— */
    if (mv.kind === 'dblpick') {
      const p = st.b[mv.from];
      if (p) st.dbl = { id: p.id, c: p.c };
      useSk(st, st.turn, 'dblpick');
      ev.push({ type: 'dblpick', at: mv.from });
      return { state: st, events: ev };
    }

    if (mv.kind === 'zhuhou') {
      const c = st.turn;
      useSk(st, c, 'zhuhou');
      st.skv = { c: opp(c) };          // 埋伏待发：等着吃对手下一道主动技
      st.ply++;
      ev.push({ type: 'zhuhou', c: c });
      st.turn = opp(c);
      vTick(st, c, ev);
      evTick(st);
      return { state: st, events: ev };
    }

    st.ply++;
    if (mv.over) st.rideUsed = true;          // 问鼎中原：越子吃只此一次

    /* —— 图穷匕见：士刺敌帅，刺客自毁，帅锁步 —— */
    if (mv.kind === 'assassin') {
      const p = st.b[mv.from];
      const c = p ? p.c : st.turn;
      if (p) {
        st.b[mv.from] = null;
        st.dead[c][p.t] = (st.dead[c][p.t] || 0) + 1;
      }
      st.kLock = { c: opp(c), until: st.ply + 2 };
      st.assassinUsed = true;
      ev.push({ type: 'assassin', from: mv.from, at: mv.to, c: c });
      st.turn = opp(c);
      vTick(st, c, ev);
      evTick(st);
      return { state: st, events: ev };
    }

    /* —— 诸侯缓兵统一闸门：敌方下一道奇谋一律化解，任何技能都漏不出去 —— */
    const shOn = (st.v && st.v.on && st.v.shield) ? st.v.shield : (st.skv || null);
    if (mv.kind !== 'vshield' && shOn
        && (mv.kind === 'mass' || mv.kind === 'spawn' || mv.kind === 'ally' || mv.kind === 'vlock'
            || mv.kind === 'zhangliang' || mv.kind === 'jixin' || mv.kind === 'dblpick'
            || mv.kind === 'flying' || mv.kind === 'fanfu' || mv.kind === 'zhuhou'
            || mv.kind === 'feixin')) {
      const v0 = st.v;
      const actor = (mv.kind === 'ally' || mv.kind === 'vlock')
        ? ((v0 && v0.owner) || st.turn)
        : (st.b[mv.from] ? st.b[mv.from].c : st.turn);
      if (shOn.c === actor) {
        if (st.skv) st.skv = null; else if (v0) v0.shield = null;
        ev.push({ type: 'vcancel', c: actor, what: mv.kind });
        if (mv.kind !== 'dblpick') vTick(st, actor, ev);
        st.turn = opp(st.turn);
        evTick(st);
        return { state: st, events: ev };
      }
    }

    /* —— 诸侯王三种互动（皆弃一手） —— */
    if (mv.kind === 'ally' || mv.kind === 'vlock' || mv.kind === 'vshield') {
      const v = st.v;
      const actor = mv.kind === 'ally' ? (st.b[mv.from] ? st.b[mv.from].c : st.turn) : (v ? v.owner : st.turn);
      let freeAlly = false;
      if (v && v.on && vCancel(st, actor, ev, mv.kind)) {
        // 被诸侯缓兵化解，回合照样耗掉
      } else if (mv.kind === 'ally') {
        const vi = vIdx(st);
        const free = !!v.free;
        v.owner = actor; v.allyPly = st.ply; v.idle = { r: 0, b: 0 };
        v.cdT = st.ply + 1;
        v.lock = null; v.shield = null;
        if (!free) {
          if (actor === 'r') v.banCopy = st.ply + 2;          // 代价：一回合不能点兵
          else if (v.banMass < st.ply) v.banMass = st.ply + 2; // 代价：一回合不能冲锋
        }
        v.free = false;
        freeAlly = free;                                  // 列国择主：这一手不算数，稍后仍归本方走
        ev.push({ type: 'ally', c: actor, at: vi, free });
      } else if (mv.kind === 'vlock') {
        const tgt = st.b[mv.to];
        v.lock = { c: opp(actor), at: mv.to, until: st.ply + 2 };
        if (v.variant === 'pengyue' && opp(actor) === 'b') v.banMass = st.ply + 2;
        if (v.freeSkill > 0) v.freeSkill--; else v.used[actor]++;
        v.cdT = st.ply + 4;
        ev.push({ type: 'vlock', c: actor, at: mv.to, name: tgt ? tgt.t : '', tgtC: tgt ? tgt.c : '' });
      } else {
        v.shield = { c: opp(actor) };   // 不设时限：埋伏待发，等敌方下一道奇谋
        if (v.freeSkill > 0) v.freeSkill--; else v.used[actor]++;
        v.cdT = st.ply + 4;
        ev.push({ type: 'vshield', c: actor });
      }
      if (mv.kind !== 'vshield') vTick(st, actor, ev);
      if (!freeAlly) st.turn = opp(st.turn);
      evTick(st);
      return { state: st, events: ev };
    }

    if (mv.kind === 'yunti') {
      const p0 = st.b[mv.from];
      if (p0) { st.b[mv.from] = null; st.b[mv.to] = p0; }
      if (st.rules && st.rules.yunti) st.rules.yunti.left = Math.max(0, (st.rules.yunti.left || 0) - 1);
      ev.push({ type: 'yunti', at: mv.to, c: st.turn });
      st.turn = opp(st.turn);
      evTick(st);
      return { state: st, events: ev };
    }

    if (mv.kind === 'feixin') {
      const me = st.turn, rnd = mkRand(st, 31);
      const y0 = me === 'r' ? 0 : 7;
      const cells = [];
      for (let y = y0; y <= y0 + 2; y++) for (let x = 3; x <= 5; x++) cells.push(IX(x, y));
      const mine = [];
      for (let i = 0; i < 90; i++) { const p = st.b[i]; if (p && p.c === me && p.t !== 'K') mine.push(i); }
      const freed = cells.filter(j => { const q = st.b[j]; return !q || (q.c !== me && q.t !== 'K' && q.t !== 'V'); });
      const lands = [];
      let moved = 0, taken = 0;
      for (const i of mine) {
        if (!freed.length) break;
        let guard = 0;
        let t = i;
        while (guard++ < 40) { const n = Math.floor(rnd() * freed.length); t = freed[n]; if (t !== i || freed.length === 1) break; }
        const idx = freed.indexOf(t); if (idx < 0) continue;
        const q = st.b[t];
        const p = st.b[i];
        if (!p || p.c !== me || p.t === 'K') { continue; }
        if (q && q.c !== me) {
          capture(st, ev, t, q, p, i); taken++;
          if (st.b[t]) { freed.splice(idx, 1); continue; }   // 被「据险扼隘／强弩拒关」挡下：此子不飞
        }
        st.b[i] = null;
        st.b[t] = p;
        moved++;
        freed.splice(idx, 1);
        lands.push(t);
      }
      useSk(st, me, 'feixin');
      ev.push({ type: 'feixin', c: me, n: moved, killed: taken, lands });
      st.turn = opp(st.turn);
      vTick(st, me, ev);
      evTick(st);
      return { state: st, events: ev };
    }

    if (mv.kind === 'zhangliang') {
      useSk(st, st.turn, 'zhangliang');
      const sw = mv.swaps || [];
      for (const [a, c] of sw) {
        const pa = st.b[a], pc = st.b[c];
        st.b[a] = pc; st.b[c] = pa;
      }
      ev.push({ type: 'zhangliang', swaps: sw });
      vTick(st, 'r', ev);
      st.turn = opp(st.turn);
      evTick(st);
      return { state: st, events: ev };
    }

    if (mv.kind === 'mass') {
      const steps = [];
      const msd = st.turn;                       // 冲锋由当前行棋方发动（红楚、黑楚皆可）
      const mdy = msd === 'b' ? -1 : 1;
      const blocked = vCancel(st, msd, ev, 'mass');
      if (!blocked) {
        for (let i = 0; i < 90; i++) {
          const p = st.b[i];
          if (!p || p.c !== msd || p.t !== 'P') continue;
          const y = PY(i);
          if (y + mdy < 0 || y + mdy > 9) continue;
          const j = IX(PX(i), y + mdy), q = st.b[j];
          if (q && q.c === msd) continue;
          if (q && q.u === '魏壁垒兵' && inPal(PX(j), PY(j), q.c)) continue;   // 壁垒兵守宫，冲锋推不动
          steps.push({ from: i, to: j, cap: !!q });
        }
        for (const s of steps) {
          const p = st.b[s.from];
          if (!p) continue;
          const q = st.b[s.to];
          st.b[s.from] = null;
          st.b[s.to] = p;
          if (q) capture(st, ev, s.to, q, p, s.from);
          s.piece = p.t;
        }
        ev.push({ type: 'mass', steps });
      }
      st.bm = (st.bm || 0) + 1;
      st.kDiag = false; st.kFrozen = false;
      st.turn = opp(msd);
      vTick(st, msd, ev);
      evTick(st);
      return { state: st, events: ev };
    }

    if (mv.kind === 'spawn') {
      const spd = st.turn;
      useSk(st, spd, 'spawn');
      if (!vCancel(st, spd, ev, 'spawn')) {
        const p = { t: 'P', c: spd, id: st.uid++ };
        st.b[mv.to] = p;
        st.charge = false;                 // 一次渡河只落一卒
        ev.push({ type: 'spawn', at: mv.to });
      }
      st.bm = (st.bm || 0) + 1;
      st.kDiag = false; st.kFrozen = false;
      st.turn = opp(spd);
      vTick(st, spd, ev);
      evTick(st);
      return { state: st, events: ev };
    }

    /* —— 剧本主动技：推退 / 整行 / 劫粮 / 互换 —— */
    if (mv.kind === 'push' || mv.kind === 'push2' || mv.kind === 'bull'
        || mv.kind === 'flood' || mv.kind === 'raid' || mv.kind === 'swap') {
      const c = st.turn, R2 = st.rules || (st.rules = { sq: {}, amb: {} });
      const pushBack = (i2) => {
        const q = st.b[i2]; if (!q) return false;
        const back = q.c === 'b' ? i2 + 9 : i2 - 9;
        if (back < 0 || back > 89) return false;
        if (Math.abs(((back / 9) | 0) - ((i2 / 9) | 0)) !== 1) return false;
        if (st.b[back]) return false;
        st.b[i2] = null; st.b[back] = q;
        ev.push({ type: 'retreat', at: back });
        return true;
      };
      const lockAt = (i2) => { R2.sq = R2.sq || {}; R2.sq[i2] = st.ply + 2; };
      if (mv.kind === 'push' || mv.kind === 'push2') {
        useSk(st, c, mv.kind);
        const q = st.b[mv.to];
        if (q) {
          const moved = pushBack(mv.to);
          if (!moved) lockAt(mv.to);            // 退无可退 → 锁一回合
        }
        if (mv.kind === 'push') R2.quyang = Object.assign({ side: c }, R2.quyang || {}, { ply: st.ply });
        else R2.jnPly = st.ply;
      } else if (mv.kind === 'bull' || mv.kind === 'flood') {
        useSk(st, c, mv.kind);
        const y = mv.to;
        for (let x = 0; x < 9; x++) {
          const i2 = IX(x, y), q = st.b[i2];
          if (!q || q.c === c) continue;
          if (q.u === '魏壁垒兵' && inPal(PX(i2), PY(i2), q.c)) continue;
          if (q.t === 'P' && R2.fushi && R2.fushi.side === q.c) continue;   // 富庶粮足：齐兵推不动
          if (!pushBack(i2)) lockAt(i2);
          else lockAt(q.c === 'b' ? i2 + 9 : i2 - 9);
        }
        if (mv.kind === 'flood') ev.push({ type: 'flood', y: y });
      } else if (mv.kind === 'raid') {
        useSk(st, c, 'raid');
        let best = -1, by = c === 'r' ? -1 : 99;
        for (let i2 = 0; i2 < 90; i2++) {
          const q = st.b[i2];
          if (!q || q.c === c || q.t !== 'P') continue;
          const yy = PY(i2);
          if (c === 'r' ? yy > by : yy < by) { by = yy; best = i2; }
        }
        if (best >= 0) {
          const q = st.b[best];
          st.b[best] = null;
          st.dead[q.c][q.t]++;
          ev.push({ type: 'capture', piece: { t: q.t, c: q.c }, at: best, own: false, raid: 1 });
        }
      } else {                                   // swap：两枚己子互换
        useSk(st, c, 'swap');
        const a2 = st.b[mv.from], b2 = st.b[mv.to];
        st.b[mv.from] = b2; st.b[mv.to] = a2;
        R2.zwPly = st.ply;
        ev.push({ type: 'swap', a: mv.from, b: mv.to });
      }
      st.ply++;
      st.turn = opp(c);
      vTick(st, c, ev);
      evTick(st);
      return { state: st, events: ev };
    }

    const p = st.b[mv.from];
    if (!p) return { state: st, events: ev };
    if (mv.kind === 'jixin') useSk(st, p.c, 'jixin');
    const killed = st.b[mv.to];
    st.b[mv.from] = null;
    st.b[mv.to] = p;
    if (killed) capture(st, ev, mv.to, killed, p, mv.from);
    // 地形：泥沼/雪原/隘口 落入即止步（狂飙连驰的第二手也一并作废）
    st.stuck = -1;
    if (st.terr) {
      const tt = terrOf(st, mv.to);
      // 雪原游骑 / 游骑 / 代骑 / 燕骑：骑类不减速
      const xue = tt === 2 && ((st.rules && st.rules.xueyuan === p.c && p.t === 'N') ||
        p.t === 'L' || (p.u && String(p.u).indexOf('骑') >= 0));   // 只有雪原免减速，泥沼照旧
      const shan = tt === 3 && !!p.u && String(p.u).indexOf('骑') >= 0;   // 代骑/游骑：山地不减速
      if (!xue && !shan && (tt === 1 || tt === 2 || tt === 3 || tt === 8)) {
        st.stuck = mv.to;
        if (st.dbl && st.dbl.id === p.id && st.dbl.c === p.c) st.dblLast = 1;
        ev.push({ type: 'terr', at: mv.to, t: tt });
      }
    }
    // 半渡自乱：齐楚之子踏进河道，本回合就此止步
    if (st.rules && st.rules.bandu && st.rules.bandu.side === p.c &&
        p.t !== 'K' && (PY(mv.to) === 4 || PY(mv.to) === 5) && !killed) {
      st.rules.sq[mv.to] = st.ply + 2;
      ev.push({ type: 'bandu', at: mv.to });
    }

    /* —— 翦除藩邦：吃掉诸侯王 —— */
    if (killed && killed.t === 'V') {
      const v = st.v;
      v.died = true; v.owner = null; v.shield = null; v.lock = null;
      v.seal[opp(p.c)] = st.ply + 2;      // 封印敌方专属技能一回合
      ev.push({ type: 'vkill', c: p.c, at: mv.to });
      if (v.variant === 'tianheng') {     // 田横：同归于尽，带走相邻敌子
        const tx0 = PX(mv.to), ty0 = PY(mv.to);
        for (const [dx, dy] of DIRS8) {
          const nx = tx0 + dx, ny = ty0 + dy;
          if (!inB(nx, ny)) continue;
          const j = IX(nx, ny), q = st.b[j];
          if (!q || q.c === p.c || q.t === 'K') continue;
          st.b[j] = null;
          st.dead[q.c][q.t]++;
          ev.push({ type: 'capture', piece: { t: q.t, c: q.c }, at: j, own: false, sweep: true });
        }
      }
      vTick(st, p.c, ev);
      st.turn = opp(st.turn);
      evTick(st);
      return { state: st, events: ev };
    }

    if (p.c === 'b') {
      st.bm = (st.bm || 0) + 1;
      st.kDiag = false;
      st.kFrozen = false;                 // 本回合走完，上回合的禁令解除
      if (p.t === 'K') {
        // 黑将渡河 → 蓄势
        if (PY(mv.from) >= 5 && PY(mv.to) <= 4) st.charge = true;
        // 斜走一格 → 下回合只能直走
        const ax = Math.abs(PX(mv.to) - PX(mv.from)), ay = Math.abs(PY(mv.to) - PY(mv.from));
        // 只有「出宫之后斜走一格」才需要歇一手；九宫内的腾挪不算，
        // 斜步踏回自家九宫也不算（回营即收兵，下一手必须能腾回底线）
        const evNow = evActive(st);
        st.kDiag = (ax === 1 && ay === 1) && !palAt(PX(mv.from), PY(mv.from))
                   && !inPal(PX(mv.to), PY(mv.to), 'b')
                   && !(evNow && evNow.id === 'fanzeng');   // 范增示玦：可连斜
        // 吃己方子 → 下回合不得动将
        if (killed && killed.c === 'b') st.kFrozen = true;
        if (st.kDiag && st.rules && st.rules.marker > 0) {   // 彭城狂飙：以标记免罚
          st.kDiag = false; st.rules.marker--;
          ev.push({ type: 'baofeng', at: mv.to });
        }
      }
    }

    // 狂飙连驰：择定之子连走两步（第二步仍限此子，走完才换手）
    if (st.dbl && st.dbl.id === p.id && st.dbl.c === p.c) {
      if (!st.dblLast) {
        st.dblLast = 1;
        if (legalMoves(st).length) { ev.push({ type: 'dblstep', c: p.c }); return { state: st, events: ev }; }
      }
      st.dblLast = 0;
    }
    // 燕骑连走（每局两次）／江东子弟·技击士·秦锐士 吃子后再走一格
    if (!st.dbl && p.t !== 'K') {
      const uu = p.u || '';
      let extra = false;
      if (uu === '燕骑' && st.sk && st.sk[p.c] && st.sk[p.c].qishe > 0 && (p.ys || 0) < 2) {
        p.ys = (p.ys || 0) + 1; extra = true;
      } else if (killed && killed.c !== p.c &&
                 (uu === '江东子弟' || uu === '技击士' || uu === '秦锐士')) {
        extra = true;
      }
      if (extra) {
        st.dbl = { id: p.id, c: p.c }; st.dblLast = 0;
        ev.push({ type: 'dblstep', c: p.c });
        return { state: st, events: ev };
      }
    }
    if (st.dbl) { st.dbl = null; if (st.event && (st.event.id === 'pengcheng2' || st.event.id === 'pofu')) st.event.until = st.ply; }
    vTick(st, p.c, ev);

    // 曹参先登：汉子入楚宫，可再走一步
    const evN = evActive(st);
    if (evN && evN.id === 'caocan' && p.c === 'r' && inPal(PX(mv.to), PY(mv.to), 'b') && !st.caocanDone) {
      st.caocanDone = 1; st.extra = { c: 'r', n: 1, until: st.ply + 6 };
      ev.push({ type: 'extra', c: 'r' });
    }
    // 三户亡秦：楚子吃子后再走一步
    if (evN && evN.id === 'sanhu' && p.c === 'b' && killed) {
      st.extra = { c: 'b', n: 1, until: st.ply + 6 };
      ev.push({ type: 'extra', c: 'b' });
    }

    st.turn = opp(st.turn);
    // 额外行动（霸王别姬／沙丘之谋／李左车之计／汉王发丧…）
    if (st.extra && st.extra.c === p.c && st.extra.n > 0 && st.ply <= st.extra.until) {
      st.extra.n--; st.turn = p.c;
      ev.push({ type: 'extra', c: p.c });
    } else if (st.skip && st.skip.c === st.turn && st.ply <= st.skip.until) {
      st.skip = null; st.turn = p.c;          // 和亲罢兵：先动者失一手
      ev.push({ type: 'skip', c: opp(p.c) });
    }
    evTick(st);
    return { state: st, events: ev };
  }

  // 记录阵亡 + 触发韩信点兵（复制）
  /* 国士点兵（韩信复制）：吃子后同类亡子当场归队。
     独立成函数，凡「被吃但未死」的护体机制也可调用，避免整段逻辑被提前 return 跳过。 */
  // 本方底线行：剧本按开局帅位定，普通局红九行、黑零行
  function baseRow(st, c) {
    const R = st && st.rules;
    if (R && R.base && R.base[c] != null) return R.base[c];
    return c === 'r' ? 9 : 0;
  }

  function gsCopy(st, ev, mover, moverFrom, q) {
    ev = ev || []; q = q || {};
    const gs = gsSide(st);
    if (!gs || !mover || mover.c !== gs) return;           // 国士点兵只归「汉」所在一方
    if (mover.temp) return;                                // 临时归队之子无功可立
    const evn = evActive(st);
    if (evn && evn.id === 'duandao') return;               // 断甬道：奇谋尽废
    if (evn && evn.id === 'guling') return;                // 固陵挫汉：招贤失灵
    if (evn && evn.id === 'aocang') return;                // 敖仓取粮：皆不得用技
    if (mover.t === 'A' || mover.t === 'K') return;      // 士自身不触发
    // 普通局：士亡则谋断；剧本里「国士无双」是关卡授予的国策，汉帅在则点兵不绝
    const stageGs = !!(st.rules && typeof st.rules.guoshi === 'string' && st.rules.guoshi === gs);
    if (!advisorAlive(st, gs) && !stageGs) return;
    // 先判定这一手到底能不能点兵：没有同类阵亡者、或该类已满编，压根不会发动，
    // 此时不得消耗敌方的「诸侯缓兵」埋伏（否则等于白送一次化解）
    // 点数对象：普通局只收同类亡子；剧情里「国士无双」另开多多益善——
    // 无同类则取阵亡册中价值最高者；册中全空则就地点出同类一员（仍在满编之内）
    const kjBan = !!(evn && evn.id === 'kengjiang');        // 坑降卒：此回合汉兵不入册，也不可被点出
    let gt = null, conjure = false;
    if (stageGs) {
      // 多多益善（剧情）：只点汉兵——车马炮相一概不招，册空就地点一卒
      if (!kjBan) {
        if ((st.dead[gs]['P'] || 0) > 0) gt = 'P';
        else {
          const c3 = MAXCNT[gs]['P'];
          if (c3 != null && count(st, gs, 'P') + 1 <= c3) { gt = 'P'; conjure = true; }
        }
      }
      if (!gt) { ev.push({ type: 'gsdry', at: moverFrom }); return; }
    } else {
      gt = (kjBan && mover.t === 'P') ? null : mover.t;
      if (!gt || (st.dead[gs][gt] || 0) <= 0) return;      // 普通局：无同类阵亡者，点兵不发
    }
    const capT = MAXCNT[gs][gt];
    if (capT == null) return;                              // 非常规兵种（游骑等）不参与点兵
    if (count(st, gs, gt) + 1 > capT) return;               // 该类已满编（如双炮俱在）
    if (st.v && st.v.on && st.v.banCopy >= st.ply) return; // 结盟代价：一回合不点兵
    if (st.noReinforce && st.noReinforce.c === gs && st.ply < st.noReinforce.until) return;  // 李左车之计
    if (vCancel(st, gs, ev, 'copy')) return;              // 诸侯缓兵：化解

    if (!conjure) st.dead[gs][gt]--;
    const np = { t: gt, c: gs, id: st.uid++, reborn: true };
    st.b[moverFrom] = np;
    ev.push({ type: 'copy', t: gt, at: moverFrom, by: mover.t });

    // 萧规曹随：本回合点兵可再发一次
    if (evActive(st) && evActive(st).id === 'xiaogui' && !st.gsTwice) {
      st.gsTwice = true;
      let t2 = null, t2c = false;
      if (stageGs) {                                   // 剧情多多益善：第二次也只点汉兵
        if ((st.dead[gs]['P'] || 0) > 0) t2 = 'P';
        else if (MAXCNT[gs]['P'] != null && count(st, gs, 'P') + 1 <= MAXCNT[gs]['P']) {
          t2 = 'P'; t2c = true;
        }
      } else {
        for (const tt of ['R', 'N', 'C', 'B', 'P']) {
          if ((st.dead[gs][tt] || 0) <= 0) continue;
          if (!t2 || EV_VAL[tt] > EV_VAL[t2]) t2 = tt;
        }
      }
      const j2 = tempSpot(st, gs);
      if (t2 && j2 >= 0) {
        if (!t2c) st.dead[gs][t2]--;
        st.b[j2] = { t: t2, c: gs, id: st.uid++, reborn: true };
        ev.push({ type: 'copy', t: t2, at: j2 });
      }
    }

    // 成也萧何：韩信阵亡即归九宫，国士无双不断
    if (q.u === '韩信' && evActive(st) && evActive(st).id === 'chengxiao') {
      const c = gs;
      const spots = c === 'r' ? [13, 12, 14, 4, 22] : [76, 75, 77, 85, 67];
      for (const j of spots) {
        if (st.b[j]) continue;
        st.b[j] = { t: 'A', c, id: st.uid++, u: '韩信', reborn: true };
        ev.push({ type: 'copy', t: 'A', at: j, hanxin: true });
        break;
      }
    }
  }

  function capture(st, ev, at, q, mover, moverFrom) {
    if (!q) return;
    if (q.t === 'V') {                     // 诸侯王：不入阵亡册，不可被复生
      ev.push({ type: 'capture', piece: { t: q.t, c: q.c }, at, own: false });
      return;
    }
    st.grave = st.grave || [];
    const R0 = st.rules;

    /* —— 沛县：乡勇招降（吃秦卒时有机会收编为汉卒） —— */
    if (R0 && R0.zhaoxiang && mover && R0.zhaoxiang.c === mover.c
        && q.t === 'P' && q.c !== mover.c && R0.zhaoxiang.left > 0) {
      const lot = ((st.ply * 37 + (q.id || 0) * 17 + (mover.id || 0) * 7 + (at * 11)) % 100);
      if (lot < 50) {
        // 原秦卒倒戈为汉卒，攻方退回原位（占位不动）
        st.b[at] = { t: 'P', c: mover.c, id: st.uid++, zx: 1 };
        if (moverFrom >= 0) st.b[moverFrom] = mover;
        R0.zhaoxiang.left--;
        ev.push({ type: 'convert', at: at, c: mover.c, left: R0.zhaoxiang.left });
        return;
      }
    }

    if (st.grave.length < 40) st.grave.push({ t: q.t, c: q.c, at: at });

    /* —— 曹阳：秦军阵亡即补一名刑徒（己方底线空位，限五） —— */
    if (R0 && R0.replen && R0.replen.left > 0 && q.c === R0.replen.c && q.t !== 'K') {
      const yy = R0.replen.c === 'b' ? 9 : 0;
      const xs = [4, 3, 5, 2, 6, 1, 7, 0, 8];
      for (const x of xs) {
        const j = IX(x, yy);
        if (!st.b[j]) {
          st.b[j] = { t: 'P', c: R0.replen.c, id: st.uid++, repl: 1 };
          R0.replen.left--;
          ev.push({ type: 'replen', at: j, c: R0.replen.c, left: R0.replen.left });
          break;
        }
      }
    }
    // 据险扼隘：赵子被吃，改为向本方底线退一格（每子一次）
    if (R0 && R0.juxian && R0.juxian.side === q.c && !q.ju && q.t !== 'K' && q.t !== 'V' && mover && mover.c !== q.c) {
      const back = q.c === 'b' ? at + 9 : at - 9;
      if (back >= 0 && back < 90 && !st.b[back] && Math.abs(((back / 9) | 0) - ((at / 9) | 0)) === 1) {
        st.b[back] = q; q.ju = 1;
        st.b[at] = mover || null;                       // 攻方必须补上这一格，否则棋子凭空消失
        ev.push({ type: 'retreat', at: back });
        gsCopy(st, ev, mover, moverFrom, q);            // 未死之子照旧可引动国士点兵
        return;
      }
    }
    // 强弩拒关：秦／三秦之子守关隘城墙，被吃改为击退（每子一次）
    if (R0 && R0.qiangnu && R0.qiangnu.side === q.c && !q.qn && q.t !== 'K' && q.t !== 'V' && mover && mover.c !== q.c) {
      const tt = terrOf(st, at);
      if (tt === 3 || tt === 5 || tt === 8) {
        q.qn = 1;
        st.b[at] = q;                                   // 守军不退
        if (moverFrom >= 0) { st.b[moverFrom] = mover; st.stuck = moverFrom; }
        ev.push({ type: 'retreat', at: at, qiangnu: 1 });
        gsCopy(st, ev, mover, moverFrom, q);
        return;
      }
    }
    // 依山为垒：代子占高地被吃，改为后退一格（每子一次）
    if (R0 && R0.yishan && R0.yishan.side === q.c && !q.ys && q.t !== 'K' && mover && mover.c !== q.c) {
      if (terrOf(st, at) === 6) {
        const back = q.c === 'b' ? at + 9 : at - 9;
        if (back >= 0 && back < 90 && !st.b[back] && Math.abs(((back / 9) | 0) - ((at / 9) | 0)) === 1) {
          st.b[back] = q; if (mover) st.b[at] = mover; q.ys = 1;
          ev.push({ type: 'retreat', at: back });
          gsCopy(st, ev, mover, moverFrom, q);
          return;
        }
      }
    }
    // 韩死士：被吃则与攻击方同归于尽
    if (q.u === '韩死士' && mover && mover.c !== q.c && mover.t !== 'K') {
      st.b[moverFrom] = null;
      st.dead[mover.c][mover.t]++;
      ev.push({ type: 'capture', piece: { t: mover.t, c: mover.c }, at: moverFrom, own: false, together: 1 });
    }
    // 残兵：被吃有一半机会退回己方后方
    if (q.u === '残兵' && mover && mover.c !== q.c && !q.rb && Math.random() < 0.5) {
      const cand = q.c === 'b' ? [81, 79, 83, 72, 70, 74] : [0, 2, 6, 9, 11, 13];
      for (const j of cand) {
        if (st.b[j]) continue;
        q.rb = 1; st.b[j] = q; if (mover) st.b[at] = mover;
        ev.push({ type: 'retreat', at: j });
        gsCopy(st, ev, mover, moverFrom, q);
        return;
      }
    }
    const evCap = evActive(st), evCapId = evCap ? evCap.id : '';
    const noDead = (evCapId === 'kengjiang' && q.t === 'P' && q.c === (gsSide(st) || 'r'));   // 坑降卒：楚吃汉兵不入册
    if (!q.temp && q.u !== '刑徒' && !noDead) st.dead[q.c][q.t]++;   // 刑徒不入阵亡册
    if ((evCapId === 'tianheng' && evCap.side === q.c && mover && mover.c !== q.c && mover.t !== 'K') ||
        (evCapId === 'longju' && q.c === 'b' && mover && mover.c !== 'b' && mover.t !== 'K')) {
      st.b[at] = null; st.dead[mover.c][mover.t]++;
      ev.push({ type: 'capture', piece: { t: mover.t, c: mover.c }, at: moverFrom, own: false, together: 1 });
    }
    ev.push({ type: 'capture', piece: { t: q.t, c: q.c }, at, own: mover ? q.c === mover.c : false });
    // 三秦互援：己方被吃，邻子补位一格（每手一次）
    if (R0 && R0.huyuan && R0.huyuan.side === q.c && q.c !== (mover ? mover.c : '') && (R0.huyuan.ply || -1) !== st.ply) {
      let best = -1, bestTo = -1;
      for (let i2 = 0; i2 < 90 && best < 0; i2++) {
        const a2 = st.b[i2];
        if (!a2 || a2.c !== q.c || a2.t === 'K' || a2.t === 'V') continue;
        const d = Math.abs(PX(i2) - PX(at)) + Math.abs(PY(i2) - PY(at));
        if (d < 1 || d > 2) continue;
        const sx = Math.sign(PX(at) - PX(i2)), sy = Math.sign(PY(at) - PY(i2));
        const tx = PX(i2) + (Math.abs(PX(at) - PX(i2)) >= Math.abs(PY(at) - PY(i2)) ? sx : 0);
        const ty = PY(i2) + (Math.abs(PY(at) - PY(i2)) > Math.abs(PX(at) - PX(i2)) ? sy : 0);
        if (!inB(tx, ty)) continue;
        const j2 = IX(tx, ty);
        if (st.b[j2]) continue;
        best = i2; bestTo = j2;
      }
      if (best >= 0) {
        st.b[bestTo] = st.b[best]; st.b[best] = null;
        R0.huyuan.ply = st.ply;
        ev.push({ type: 'retreat', at: bestTo, huyuan: 1 });
      }
    }
    // 连坐军法：吃秦子者被锁一回合
    if (R0 && R0.lianzuo && R0.lianzuo.side === q.c && (R0.lianzuo.left || 0) > 0 &&
        mover && mover.c !== q.c && mover.t !== 'K') {
      R0.lianzuo.left--;
      R0.sq[at] = st.ply + 2;
      ev.push({ type: 'lianzuo', at });
    }
    // 降卒归汉：汉吃秦卒，有机会就地收编（落在汉方底线）
    // 降卒归汉：R0.jiangzu.side 指「降卒所属之方」（如三秦），由敌对一方吃掉其卒时收编
    if (R0 && R0.jiangzu && R0.jiangzu.side && q.c === R0.jiangzu.side && q.t === 'P' && mover && mover.c === opp(R0.jiangzu.side) &&
        !q.temp && Math.random() < 0.5) {
      const hs = gsSide(st) || 'r';
      const row0 = hs === 'r' ? 0 : 9;
      for (const x of [0, 2, 4, 6, 8, 1, 3, 5, 7]) {
        const j = row0 * 9 + x;
        if (st.b[j]) continue;
        st.b[j] = { t: 'P', c: hs, id: st.uid++, defected: 1 };
        ev.push({ type: 'spawn', at: j, jiangzu: 1 });
        break;
      }
    }
    // 流民从军：张楚每损两兵，底线补一兵
    if (R0 && R0.liumin && R0.liumin.side === q.c && q.t === 'P' && (R0.liumin.left || 0) > 0) {
      R0.liumin.lost = (R0.liumin.lost || 0) + 1;
      if (R0.liumin.lost % 2 === 0) {
        const row0 = q.c === 'r' ? 0 : 9;
        for (const x of [0, 2, 4, 6, 8, 1, 3, 5, 7]) {
          const j = row0 * 9 + x;
          if (st.b[j]) continue;
          st.b[j] = { t: 'P', c: q.c, id: st.uid++ };
          R0.liumin.left--;
          ev.push({ type: 'spawn', at: j, liumin: 1 });
          break;
        }
      }
    }
    // 井陉背水：死地（己方底线）之子被吃，凭死战之气当场复生
    const gsB = gsSide(st);
    if (gsB && q.c === gsB && !q.temp && q.t !== 'K') {
      // 己方底线：由剧本开局摆位决定（汉背水时底线可能是第一行，不能写死为第九行）
      const base = baseRow(st, gsB);
      const rowAt = (at / 9) | 0;
      // 注意：吃子时被杀之子已先被移出棋盘，若恰好是最后一名国士，这里须把它算回存活
      const advOK = advisorAlive(st, gsB) || q.t === 'A';
      const kjNow = evActive(st);
      if (Math.abs(rowAt - base) <= 1 && st.rules && st.rules.backwater > 0 && advOK &&
          !(kjNow && kjNow.id === 'kengjiang' && q.t === 'P')) {   // 坑降卒只管兵：被坑之卒不得复生，其余照旧
        const dir = base === 0 ? 1 : -1;                 // 往本方阵内退一格的方向
        const xAt = at % 9, cands = [];
        for (let d = 0; d <= 1; d++) {
          const y = base + dir * d;
          if (y < 0 || y > 9) continue;
          for (let x = 0; x < 9; x++) {
            const j = IX(x, y);
            if (st.b[j]) continue;
            cands.push([j, Math.abs(x - xAt) + d * 4]);
          }
        }
        cands.sort((a, b) => a[1] - b[1]);
        if (cands.length) {
          const j = cands[0][0];
          st.b[j] = { t: q.t, c: gsB, id: st.uid++, reborn: true };
          st.rules.backwater--;
          ev.push({ type: 'copy', t: q.t, at: j, backwater: 1 });
        }
      }
    }
    if (q.jx) {                          // 纪信代主：敌方僵直一回合
      st.rules = st.rules || {};
      st.rules.freeze = { side: q.c === 'r' ? 'b' : 'r', until: st.ply + 2 };
      ev.push({ type: 'jixinfall', at });
    }

    gsCopy(st, ev, mover, moverFrom, q);
  }


  /* ============ 剧本机制计时（每走成一着即结算一次，双方一致） ============ */
  function stgTick(st, mv, pre, ev) {
    ev = ev || [];
    const R = st.rules;
    if (!R || !pre) return;
    const mover = pre.turn;
    const to = (mv && mv.to >= 0) ? mv.to : -1;
    // 曹阳：张楚疲敝，每五手禁吃一手
    if (R.fatigue && mover === R.fatigue.c) {
      R.fatigue.n = (R.fatigue.n || 0) + 1;
      if (R.fatigue.n >= 5) { R.fatigue.n = 0; R.fatigue.ban = st.ply + 1; }
    }
    // 吴中：募勇，每两次吃子兵可多走一格
    if (R.muyong && mover === R.muyong.c) {
      if (mv && mv.cap) {
        R.muyong.n = (R.muyong.n || 0) + 1;
        if (R.muyong.n % 2 === 0) st.buff = Object.assign({}, st.buff, { [mover]: { c: mover, rad: 1, only: ['P'], until: st.ply + 1 } });
      }
    }
    // 濮阳：水位逐段上淹
    if (R.water) {
      R.water.n = (R.water.n || 0) + 1;
      if (R.water.n % 8 === 0 && R.water.y > R.water.stop) { R.water.y--; ev.push({ type: 'water', y: R.water.y }); }
    }
    // 陈留：粮仓占点，三次得永久加一格
    if (R.grain && mover === R.grain.c && to >= 0) {
      const q = st.b[to];
      if (q && q.c === mover && R.grainCells && R.grainCells.indexOf(to) >= 0) {
        R.grain.n = (R.grain.n || 0) + 1;
        if (R.grain.n >= 3 && R.attack2 !== mover) { R.attack2 = mover; R.grainFull = 1; ev.push({ type: 'grainFull', c: mover }); }
      }
    }
    // 废丘：围城计时，粮尽则守军迟滞，满五则守军自崩
    if (R.siege) {
      R.siege.n = (R.siege.n || 0) + 1;
      if (R.siege.n >= 12 && !R.siege.slow) { R.siege.slow = 1; R.slow = { c: R.siege.c, until: 9999 }; ev.push({ type: 'siege', stage: 1 }); }
      if (R.siege.n >= 20 && !R.siege.broken) {
        R.siege.broken = 1; ev.push({ type: 'siege', stage: 2 });
        for (let i = 0; i < 90; i++) {
          const q = st.b[i];
          if (q && q.c === R.siege.c && q.t !== 'K' && q.t !== 'V') { st.b[i] = null; }
        }
        st.grave = st.grave || [];
      }
    }
    // 随何说英布：外交进度，满三则淮南倒戈
    if (R.diplo) {
      R.diplo.n = (R.diplo.n || 0) + 1;
      if (R.diplo.n % 4 === 0) { R.diplo.p = (R.diplo.p || 0) + 1; ev.push({ type: 'diplo', p: R.diplo.p }); }
      if ((R.diplo.p || 0) >= 3 && !R.diplo.done) {
        R.diplo.done = 1; ev.push({ type: 'diplo', p: R.diplo.p, done: 1 });
        let k = 0;
        for (let i = 0; i < 90; i++) {
          const q = st.b[i];
          if (q && q.c === R.diplo.c && q.t !== 'K' && q.t !== 'V') { if (k % 2 === 0) st.b[i] = null; k++; }
        }
      }
    }
  }

  function apply(st0, mv) {
    const pre = st0;
    const r = applyCore(st0, mv);
    try {
      if (r && r.state && pre && (r.state.ply || 0) > (pre.ply || 0)) stgTick(r.state, mv, pre, r.events);
    } catch (e) { }
    return r;
  }

  /* ------------------------- 合法着法（滤自杀） ------------------------- */
  function legalMoves(st, opts) {
    const color = st.turn;
    const raw = genMoves(st, color, opts);
    const res = [];
    // 分我一杯羹：汉帅锁步免吃，此回合红方不必应将军，也不会被判绝杀
    const evNow = evActive(st);
    const safe = !!(evNow && evNow.id === 'fenbei' && color === 'r');
    for (const mv of raw) {
      if (mv.kind === 'mass' || mv.kind === 'spawn' || mv.kind === 'zhuhou' || mv.kind === 'feixin') {
        const s2 = apply(st, mv).state;
        const kk2 = findK(s2, color);
        if (safe || kk2 < 0 || !attacked(s2, kk2, opp(color))) res.push(mv);
        continue;
      }
      const s2 = apply(st, mv).state;
      const kk = findK(s2, color);
      if (safe) { res.push(mv); continue; }
      if (kk < 0) { res.push(mv); continue; }
      if (!attacked(s2, kk, opp(color))) res.push(mv);
    }
    // 剧本禁令：前若干手禁吃子 / 禁越河（鸿沟议和等）
    if (st.rules) {
      const RB = st.rules, ply0 = st.ply || 0;
      let out2 = res;
      if (RB.skillBan > ply0) {
        const f = out2.filter(m => m.kind === 'move');
        if (f.length) out2 = f;
      }
      if (RB.attackBan > ply0) {
        const f = out2.filter(m => !m.cap && m.kind !== 'capture' && m.kind !== 'raid');
        if (f.length) out2 = f;
      }
      if (RB.riverBan > ply0) {
        const f = out2.filter(m => {
          if (m.kind !== 'move' || m.from < 0) return true;
          const fy = (m.from / 9) | 0, ty = (m.to / 9) | 0;
          return !((fy < 5 && ty >= 5) || (fy >= 5 && ty < 5));
        });
        if (f.length) out2 = f;
      }
      // 蒲坂疑兵：只许在指定渡口格过河，第 12 手后真渡口全开
      if (RB.portCells && ply0 < (RB.portOpen || 12)) {
        const P = RB.portCells;
        const f = out2.filter(m => {
          if (m.kind !== 'move' || m.from < 0) return true;
          const fy = (m.from / 9) | 0, ty = (m.to / 9) | 0;
          const crosses = (fy < 5 && ty >= 5) || (fy >= 5 && ty < 5);
          return !crosses || P.indexOf(m.to) >= 0 || P.indexOf(m.from) >= 0;
        });
        if (f.length) out2 = f;
      }
      if (out2 !== res) { res.length = 0; out2.forEach(m => res.push(m)); }
      // 曹阳：张楚疲敝之手不得吃子
      if (RB.fatigue && RB.fatigue.ban > 0 && ply0 === RB.fatigue.ban && color === RB.fatigue.c) {
        const f2 = res.filter(m => !m.cap && m.kind !== 'capture' && m.kind !== 'raid');
        if (f2.length) { res.length = 0; f2.forEach(m => res.push(m)); }
      }
      // 废丘：守军粮尽，全军只能走一格
      if (RB.slow && RB.slow.c === color && ply0 < RB.slow.until) {
        const f3 = res.filter(m => {
          if (m.kind !== 'move' && m.kind !== 'capture') return true;
          if (m.from < 0 || m.to < 0) return true;
          const dx = Math.abs((m.to % 9) - (m.from % 9));
          const dy = Math.abs(((m.to / 9) | 0) - ((m.from / 9) | 0));
          return dx + dy <= 1;
        });
        if (f3.length) { res.length = 0; f3.forEach(m => res.push(m)); }
      }
    }
    // 彭城狂飙：择定之子若被钉死/锁死而全无合法着法，解除限制，避免误判「无子可动」而直接判负
    if (!res.length && st.dbl && st.dbl.c === color && !(opts && opts.ignoreDbl)) {
      return legalMoves(st, Object.assign({}, opts, { ignoreDbl: true }));
    }
    return res;
  }

  function movesFrom(st, idx) {
    return legalMoves(st).filter(m => m.from === idx);
  }

  function findMove(st, msg) {
    const list = legalMoves(st);
    let alt = null;
    for (const m of list) {
      if (m.from === msg.from && m.to === msg.to) {
        if (m.kind === msg.kind) return m;
        if (!alt) alt = m;                 // 双方对同一着的 kind 归类不同（腾挪/飞将等）也认
      }
    }
    if (alt) return alt;
    if (msg.kind === 'mass') return list.find(m => m.kind === 'mass') || null;
    return null;
  }

  /* --------------------------- 局面判定 --------------------------- */
  function status(st) {
    if (findK(st, 'r') < 0) return 'black_win';
    if (findK(st, 'b') < 0) return 'red_win';
    if (legalMoves(st).length === 0) return st.turn === 'r' ? 'black_win' : 'red_win';
    return 'playing';
  }

  function hash(st) {
    let s = st.turn;
    for (let i = 0; i < 90; i++) {
      const p = st.b[i];
      s += p ? (p.c + p.t) : '..';
    }
    s += '|' + st.dead.r.A + st.dead.r.B + st.dead.r.N + st.dead.r.R + st.dead.r.C + st.dead.r.P;
    s += '|' + st.dead.b.A + st.dead.b.B + st.dead.b.N + st.dead.b.R + st.dead.b.C + st.dead.b.P;
    if (st.v && st.v.on) s += '|' + (st.v.owner || '-') + (vIdx(st) >= 0 ? '1' : '0');
    return s;
  }

  /* ---------------------------- 棋谱 ---------------------------- */
  function cnNum(n) { return '一二三四五六七八九'[n - 1] || String(n); }
  function fileOf(idx, c) { return c === 'r' ? 9 - PX(idx) : PX(idx) + 1; }

  function notation(st, mv) {
    if (mv.kind === 'mass') return '破釜沉舟（诸卒齐进）';
    if (mv.kind === 'ally') { const p = st.b[mv.from]; return '约盟 · ' + (p ? CN[p.t][p.c] : '') + '会诸侯'; }
    if (mv.kind === 'vlock') { const q = st.b[mv.to]; return '藩旗锁路 · 锁' + (q ? CN[q.t][q.c] : '') + cnNum(fileOf(mv.to, q ? q.c : 'r')); }
    if (mv.kind === 'vshield') return '诸侯缓兵 · 以待敌谋';
    if (mv.kind === 'dblpick') { const p = st.b[mv.from]; return '彭城狂飙 · ' + (p ? CN[p.t][p.c] : '') + '受命'; }
    if (mv.kind === 'zhangliang') return '张良筹谋 · 易楚军' + ((mv.swaps || []).length) + '子';
    if (mv.kind === 'feixin') return '汉王亲军 · 诸子飞入九宫';
    if (mv.kind === 'jixin') { const p = st.b[mv.from]; return '纪信诳楚 · ' + (p ? CN[p.t][p.c] : '') + '入宫'; }
    if (mv.kind === 'spawn') return '乌江渡 · 楚地落卒 ' + cnNum(9 - PX(mv.to)) + '路' + cnNum(10 - PY(mv.to)) + '线';
    const p = st.b[mv.from];
    if (!p) return '';
    const c = p.c, name = CN[p.t][c];
    const f1 = fileOf(mv.from, c), f2 = fileOf(mv.to, c);
    const y1 = PY(mv.from), y2 = PY(mv.to);
    const fwd = c === 'r' ? y2 > y1 : y2 < y1;
    let s = name + cnNum(f1);
    if (mv.kind === 'teleport') return name + cnNum(f1) + '腾挪·' + cnNum(f2) + '路' + cnNum(10 - y2) + '线';
    if (p.t === 'N' || p.t === 'B' || p.t === 'A') {
      s += (y1 === y2 ? '平' : fwd ? '进' : '退') + cnNum(f2);
    } else if (y1 === y2) {
      s += '平' + cnNum(f2);
    } else {
      s += (fwd ? '进' : '退') + cnNum(Math.abs(y2 - y1));
    }
    return s;
  }

  return {
    IX, PX, PY, inB, inPal, opp, MAXCNT, CN,
    newGame, clone, genMoves, legalMoves, movesFrom, apply, attacked, inCheck,
    status, hash, notation, findK, count, redAdvisorAlive, findMove, clearBetween, bkGeom,
    EVENTS, EV_TXT, rollEvent, startEvent, evActive,
    vIdx, vOwner, adj8, VNAME
  };
})();

if (typeof module !== 'undefined') module.exports = Engine;