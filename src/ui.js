/* =======================================================================
 *  楚河汉界 · 技能象棋   ——  界面 / 绘制 / 特效 / 对局流程
 * ======================================================================= */
(function () {
  'use strict';
  const E = Engine;
  const $ = id => document.getElementById(id);
  const cv = $('board');
  const ctx = cv.getContext('2d');

  let CELL = 56, PAD = 34, DPR = 1, W = 0, H = 0;

  const G = {
    st: E.newGame(),
    mode: 'ai', side: 'r', level: 'normal',
    sel: -1, hints: [], legal: [], skArm: null,
    over: false, busy: false, thinking: false,
    spawnMode: false,
    last: null,
    hist: [], log: [], posCount: {}, repLog: {},
    netColor: 'r', netRole: null, aiToken: 0,
    result: null,
    hover: -1,
    skin: 'rongyang', evSkin: null, mood: true, fog: false, voice: true,
    p3d: (function () { try { return localStorage.getItem('cq_3d_v1') === '1'; } catch (e) { return false; } })(),
    terrOn: false, boardSel: 'rand', terrBoard: '', lastBoard: '', netBoard: '',
    netClock: { on: true, sec: 90 }, clockLeft: 0,
    events: true, evToken: 0, evMax: 2, dblPick: false,
    vassal: 'on', vVariant: 'pengyue',
    vs: { ally: 0, used: 0, killed: false, defected: false, flipped: 0 },
    lockMode: false,
    started: false,
    anims: []
  };

  /* ============================ 音效 ============================ */
  const MASTER_VOL = 2.8;   // 总音量基准（原声偏小，整体放大）
  const VOL_KEY = 'cq_vol_v1';
  function loadVol() {
    let v = 140;
    try { const raw = localStorage.getItem(VOL_KEY); if (raw != null) v = parseInt(raw, 10); } catch (e) {}
    if (!isFinite(v)) v = 140;
    return Math.max(0, Math.min(500, v));
  }
  const Sfx = {
    ac: null, on: true, master: null,
    vol: loadVol(),
    init() {
      if (!this.ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) try { this.ac = new AC(); } catch (e) { this.ac = null; }
      }
      if (this.ac && !this.master) {
        this.master = this.ac.createGain();
        this.master.gain.value = this.gainNow();
        this.master.connect(this.ac.destination);
      }
      if (this.ac && this.ac.state === 'suspended') this.ac.resume();
    },
    gainNow() { return Math.max(0, this.vol / 100) * MASTER_VOL; },
    setVol(v) {
      this.vol = Math.max(0, Math.min(500, v || 0));
      if (this.master) this.master.gain.value = this.gainNow();
      try { localStorage.setItem(VOL_KEY, String(Math.round(this.vol))); } catch (e) {}
    },
    _env(node, g, t0, a, d) {
      const gn = this.ac.createGain();
      gn.gain.setValueAtTime(0, t0);
      gn.gain.linearRampToValueAtTime(g, t0 + a);
      gn.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
      node.connect(gn); gn.connect(this.master || this.ac.destination);
      return gn;
    },
    tone(f1, f2, dur, type, gain, delay) {
      if (!this.on || !this.ac) return;
      const t0 = this.ac.currentTime + (delay || 0);
      const o = this.ac.createOscillator();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f1, t0);
      if (f2 && f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
      this._env(o, gain == null ? .08 : gain, t0, .008, dur);
      o.start(t0); o.stop(t0 + dur + .05);
    },
    noise(dur, cut, gain, delay) {
      if (!this.on || !this.ac) return;
      const t0 = this.ac.currentTime + (delay || 0);
      const len = Math.max(1, Math.floor(this.ac.sampleRate * dur));
      const buf = this.ac.createBuffer(1, len, this.ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ac.createBufferSource(); src.buffer = buf;
      const bp = this.ac.createBiquadFilter();
      bp.type = 'lowpass'; bp.frequency.value = cut || 1200;
      src.connect(bp);
      this._env(bp, gain == null ? .12 : gain, t0, .005, dur);
      src.start(t0);
    },
    click() { this.tone(1050, 760, .055, 'triangle', .045); },
    capture() { this.noise(.22, 900, .16); this.tone(180, 70, .22, 'sine', .12); },
    skill() {
      this.tone(523, 523, .18, 'triangle', .05, 0);
      this.tone(784, 784, .22, 'triangle', .05, .09);
      this.tone(1046, 1046, .34, 'sine', .04, .18);
      this.noise(.3, 4200, .05, .02);
    },
    gong() {
      this.tone(120, 92, 1.5, 'sine', .16);
      this.tone(180, 150, 1.2, 'sine', .05);
      this.noise(.5, 700, .1);
    },
    check() { this.tone(320, 880, .18, 'sawtooth', .05); this.noise(.18, 2600, .08); },
    fall() {
      this.tone(116, 52, 2.8, 'sine', .2);            // 沉钟
      this.tone(174, 82, 2.2, 'triangle', .07);
      this.tone(233, 116, 1.6, 'sine', .05, .5);
      this.tone(311, 155, 1.2, 'sine', .035, 1.05);
      this.noise(2.2, 420, .1, .05);
    },
    event() {
      this.tone(392, 392, .5, 'sine', .05, 0);
      this.tone(587, 587, .5, 'sine', .05, .13);
      this.tone(880, 880, 1.1, 'sine', .05, .27);
      this.noise(.7, 3400, .04, .05);
    },
    chugeOn: false, chugeTimer: null,
    chugeStart() {
      if (this.chugeOn || !this.on) return;
      this.chugeOn = true;
      // 优先播放「四面楚歌」苍凉配乐；播放失败再退回合成箫声
      const el = Bgm.chugeEl;
      if (el) {
        el.currentTime = 0;
        Bgm.duck(true);
        const p = el.play();
        if (p && p.catch) p.catch(() => this.chugeSynth());
        return;
      }
      this.chugeSynth();
    },
    chugeSynth() {
      this.init();
      if (!this.ac) return;
      const scale = [146.83, 174.61, 196, 220, 233.08, 293.66, 311.13];
      const pick = () => {
        if (!this.chugeOn) return;
        const f = scale[(Math.random() * scale.length) | 0];
        // 长气息、带下滑的苍凉箫音
        this.tone(f, f * .985, 3.2 + Math.random() * 2.6, 'sine', .03 + Math.random() * .012);
        if (Math.random() > .5) this.tone(f * 1.002, f * .97, 2.4, 'triangle', .008, .12);
        this.chugeTimer = setTimeout(pick, 2600 + Math.random() * 2400);
      };
      setTimeout(() => { if (this.chugeOn) { this.tone(73.42, 72, 6, 'sine', .04); pick(); } }, 200);
    },
    chugeStop() {
      this.chugeOn = false;
      if (this.chugeTimer) { clearTimeout(this.chugeTimer); this.chugeTimer = null; }
      const el = Bgm.chugeEl;
      if (el) { try { el.pause(); el.currentTime = 0; } catch (e) {} }
      Bgm.duck(false);
    },
    win() { this.gong(); this.tone(523, 523, .5, 'sine', .05, .12); this.tone(659, 659, .5, 'sine', .05, .24); this.tone(784, 784, .9, 'sine', .06, .36); }
  };

  /* ============================ 背景音乐（史诗配乐） ============================ */
  const BGM_KEY = 'cq_bgm_v1';
  const MUS_KEY = 'cq_musvol_v1';
  function loadMus() {
    let v = 90;
    try { const raw = localStorage.getItem(MUS_KEY); if (raw != null) v = parseInt(raw, 10); } catch (e) {}
    if (!isFinite(v)) v = 90;
    return Math.max(0, Math.min(200, v));
  }
  const Bgm = {
    el: null, chugeEl: null, on: true, ducked: false, wanted: false, musVol: loadMus(),
    init() {
      const g = id => document.getElementById(id);
      this.el = g('bgmA') || this.el;
      this.chugeEl = g('chugeA') || this.chugeEl;
      try { if (localStorage.getItem(BGM_KEY) === '0') this.on = false; } catch (e) {}
      if (this.el) { this.el.loop = true; this.el.volume = 0; }
      this.applyVol();
    },
    base() { return Math.min(1, Math.max(0, this.musVol / 200)); },
    applyVol() {
      if (!this.el) { if (this._initing) return; this._initing = true; this.init(); this._initing = false; }
      if (!this.el) return;
      const v = this.base();                            // 背景乐独立音量 0–200%
      this.el.volume = this.on ? (this.ducked ? v * .25 : v) : 0;
      if (this.chugeEl) this.chugeEl.volume = Math.min(1, v * (this.ducked ? 1.05 : .95));
    },
    setMus(v) {
      this.musVol = Math.max(0, Math.min(200, Math.round(v) || 0));
      try { localStorage.setItem(MUS_KEY, String(this.musVol)); } catch (e) {}
      this.applyVol();
    },
    play() {
      if (!this.el) { this._initing = true; this.init(); this._initing = false; }
      if (!this.el || !this.on) return;
      this.wanted = true;
      const p = this.el.play();
      if (p && p.catch) p.catch(() => {});
    },
    pause() { if (this.el) { try { this.el.pause(); } catch (e) {} } this.wanted = false; },
    duck(on) { this.ducked = !!on; this.applyVol(); },
    toggle(on) {
      this.on = !!on;
      try { localStorage.setItem(BGM_KEY, on ? '1' : '0'); } catch (e) {}
      if (on) { if (G.started) this.play(); } else this.pause();
    }
  };

  /* ============================ 成就 ============================ */
  const ACH = [
    { id: '卧槽马', g: '绝杀名录', n: '卧槽马', d: '马踏槽心，将死当场' },
    { id: '马后炮', g: '绝杀名录', n: '马后炮', d: '马作炮架，隔子取将' },
    { id: '重炮', g: '绝杀名录', n: '重炮', d: '双炮叠线，宫门轰开' },
    { id: '铁门栓', g: '绝杀名录', n: '铁门栓', d: '车锁宫门，进退无路' },
    { id: '大刀剜心', g: '绝杀名录', n: '大刀剜心', d: '车剜中宫，直取心腹' },
    { id: '十面埋伏', g: '绝杀名录', n: '十面埋伏', d: '三子围宫，四顾皆敌' },
    { id: '双将', g: '绝杀名录', n: '双将', d: '两路夹击，顾此失彼' },
    { id: '闷宫', g: '绝杀名录', n: '闷宫', d: '自塞其门，闷死宫中' },
    { id: 'stage_daze', g: '剧情剧本', n: '大泽乡起', d: '秦失其鹿 · 揭竿斩木破秦军' },
    { id: 'stage_julu', g: '剧情剧本', n: '巨鹿破釜', d: '秦失其鹿 · 沉舟破釜，二十手破秦' },
    { id: 'stage_julu2', g: '剧情剧本', n: '援赵甬道', d: '秦失其鹿 · 执秦守甬道，撑满十五手' },
    { id: 'stage_lantian', g: '剧情剧本', n: '蓝田入关', d: '秦失其鹿 · 先入关者王之' },
    { id: 'stage_hongmen', g: '剧情剧本', n: '鸿门赴宴', d: '楚汉相争 · 帐中剑舞，生擒汉王' },
    { id: 'stage_chencang', g: '剧情剧本', n: '暗度陈仓', d: '楚汉相争 · 明修栈道，还定三秦' },
    { id: 'stage_pengcheng', g: '剧情剧本', n: '彭城之战', d: '楚汉相争 · 三万精骑破五十六万' },
    { id: 'stage_jingxing', g: '剧情剧本', n: '井陉背水', d: '楚汉相争 · 背水列阵，死地反杀破赵' },
    { id: 'stage_weishui', g: '剧情剧本', n: '潍水半渡', d: '楚汉相争 · 囊沙壅水，半渡而击' },
    { id: 'stage_xingyang', g: '剧情剧本', n: '荥阳突围', d: '楚汉相争 · 纪信代主，帅抵出口' },
    { id: 'stage_chenggao', g: '剧情剧本', n: '成皋拉锯', d: '楚汉相争 · 不争一将，只争敖仓' },
    { id: 'stage_guangwu', g: '剧情剧本', n: '广武对峙', d: '楚汉相争 · 斗智不斗力，撑满十五手' },
    { id: 'stage_gaixia', g: '剧情剧本', n: '垓下合围', d: '决战垓下 · 十面张网，收此残局' },
    { id: 'stage_wujiang', g: '剧情剧本', n: '乌江突围', d: '决战垓下 · 不问胜负，只问能否渡江' },
    { id: 'stage_baideng', g: '剧情剧本', n: '白登之围', d: '汉初定鼎 · 撑满十三手，待阏氏解围' },
    { id: 'stage_yingbu', g: '剧情剧本', n: '淮南平叛', d: '汉初定鼎 · 御驾亲征，二十手斩英布' },
    { id: 'sp_noskill', g: '剧情特典', n: '不假外物', d: '任一剧本不用军令而通关' },
    { id: 'sp_julu', g: '剧情特典', n: '破釜之勇', d: '巨鹿局十二手内破秦' },
    { id: 'sp_wujiang', g: '剧情特典', n: '江东可王', d: '乌江局中霸王成功渡江' },
    { id: 'sp_chenggao', g: '剧情特典', n: '敖仓在手', d: '成皋局占敖仓且双车未损' },
    { id: 'sp_baideng', g: '剧情特典', n: '七日之围', d: '白登局守满且双车未损' },
    { id: 'hard_red', g: '棋力', n: '大风起兮', d: '困难人机执红取胜' },
    { id: 'hard_black', g: '棋力', n: '力拔山兮', d: '困难人机执黑取胜' },
    { id: 'egg_soldier', g: '彩蛋', n: '孤家寡人', d: '霸王自食最后一卒' },
    { id: 'egg_chuge', g: '彩蛋', n: '四面楚歌', d: '久战不下，闻一曲楚歌' },
    { id: 'vas_ally2', g: '诸侯', n: '纵横之士', d: '一局两次约盟，两谋皆出' },
    { id: 'vas_kill', g: '诸侯', n: '翦除列国', d: '不盟而斩诸侯，犹能取胜' },
    { id: 'vas_defect', g: '诸侯', n: '众叛亲离', d: '诸侯离心而去，仍收此局' }
  ];
  // 扩章剧本（全战役总表）自动补「通关」成就
  if (typeof STAGE_DEFS !== 'undefined') {
    STAGE_DEFS.forEach(sd => {
      if (ACH.some(a => a.id === sd.id)) return;
      ACH.push({ id: sd.id, g: '剧情剧本', n: sd.name, d: sd.era + ' · ' + String(sd.desc || '').slice(0, 24) });
    });
  }
  // 剧本「完美」成就：与关卡同 id 前缀 pf_，通关并达成完美条件方可得
  if (typeof STAGE_DEFS !== 'undefined') {
    STAGE_DEFS.forEach(sd => ACH.push({
      id: 'pf_' + sd.id, g: '剧本完美', n: '完美 · ' + sd.name,
      d: '通关并以完美条件取胜'
    }));
  }
  const ACH_KEY = 'cq_ach_v1';
  let ACH_ON = [];
  try { ACH_ON = JSON.parse(localStorage.getItem(ACH_KEY) || '[]') || []; } catch (e) { ACH_ON = []; }
  function achHas(id) { return ACH_ON.indexOf(id) >= 0; }
  function achUnlock(id) {
    if (!id || achHas(id) || !ACH.some(a => a.id === id)) return null;
    ACH_ON.push(id);
    try { localStorage.setItem(ACH_KEY, JSON.stringify(ACH_ON)); } catch (e) {}
    renderAch();
    return ACH.find(a => a.id === id);
  }
  function renderAch() {
    const wrap = $('achWrap'); if (!wrap) return;
    let html = '';
    for (const g of ['绝杀名录', '剧情剧本', '剧本完美', '剧情特典', '棋力', '彩蛋', '诸侯']) {
      const list = ACH.filter(a => a.g === g);
      const got = list.filter(a => achHas(a.id)).length;
      html += '<div class="ach-g"><div class="ach-gh"><span>' + g + '</span><span class="cnt">' + got + ' / ' + list.length + '</span></div><div class="ach-grid">';
      for (const a of list) {
        html += '<div class="ach' + (achHas(a.id) ? ' on' : '') + '"><div class="an">' + esc(a.n) + '</div><div class="ad">' + esc(a.d) + '</div></div>';
      }
      html += '</div></div>';
    }
    wrap.innerHTML = html;
  }

  /* ============================ 剧情残局 ============================ */
  const STAGES = (typeof STAGE_DEFS !== 'undefined' ? STAGE_DEFS : []).slice();
  const STAGE_BY_ID = {};
  STAGES.forEach(s => { STAGE_BY_ID[s.id] = s; });
  const ERAS = ['秦失其鹿', '楚汉相争', '决战垓下', '汉初定鼎'];

  /* ---------- 剧情对白（打字机） ---------- */
  let dlgQueue = [], dlgAfter = null, dlgTimer = null, dlgTyping = false, dlgFullText = '';
  function startDialogue(scene, lines, after) {
    if (!lines || !lines.length) { if (after) after(); return; }
    dlgQueue = lines.slice(); dlgAfter = after || null;
    const sc = $('dlgScene'); if (sc) sc.textContent = scene || '';
    $('dlgScreen').classList.add('show');
    dlgStep();
  }
  function dlgStep() {
    const l = dlgQueue.shift();
    if (!l) { closeDialogue(); return; }
    const f = $('dlgFace');
    if (f) { f.textContent = l[3] || (l[0] || '').slice(0, 1); f.className = 'dlg-face' + (l[1] === 'b' ? ' blk' : l[1] === 'n' ? ' neu' : ''); }
    const nm = $('dlgName'); if (nm) nm.textContent = l[0] || '';
    dlgFullText = l[2] || '';
    speakLine(l[0] || '', l[1] || '', dlgFullText);
    const tx = $('dlgText'); if (!tx) return;
    tx.textContent = '';
    dlgTyping = true;
    let i = 0;
    clearInterval(dlgTimer);
    dlgTimer = setInterval(() => {
      i++;
      tx.textContent = dlgFullText.slice(0, i);
      if (i >= dlgFullText.length) { clearInterval(dlgTimer); dlgTyping = false; }
    }, 34);
  }
  function dlgNext() {
    speakStop();
    if (dlgTyping) {
      clearInterval(dlgTimer); dlgTyping = false;
      const tx = $('dlgText'); if (tx) tx.textContent = dlgFullText;
      return;
    }
    dlgStep();
  }
  function closeDialogue() {
    speakStop();
    clearInterval(dlgTimer); dlgTyping = false;
    $('dlgScreen').classList.remove('show');
    const after = dlgAfter; dlgAfter = null; dlgQueue = [];
    if (after) setTimeout(after, 220);
  }

  /* ---------- 人物配音（浏览器语音，按人物调声） ---------- */
  const VOICE_KEY = 'cq_voice_v1';
  const VOICE_TONE = {
    '项羽': { p: .72, r: .86 }, '项王': { p: .72, r: .86 }, '项庄': { p: .92, r: .95 },
    '刘邦': { p: .96, r: .95 }, '汉王': { p: .96, r: .95 }, '张良': { p: 1.18, r: 1.02 },
    '范增': { p: .74, r: .82 }, '韩信': { p: 1.02, r: .95 }, '萧何': { p: .92, r: .92 },
    '陈平': { p: 1.06, r: .98 }, '纪信': { p: .88, r: .92 }, '英布': { p: .80, r: .90 },
    '章邯': { p: .86, r: .90 }, '王离': { p: .94, r: .94 }, '陈胜': { p: .90, r: .96 },
    '吴广': { p: 1.0, r: .97 }, '樊哙': { p: .68, r: 1.06 }, '冒顿': { p: .74, r: .88 },
    '阏氏': { p: 1.24, r: .96 }, '龙且': { p: .84, r: .92 }, '彭越': { p: .90, r: .96 },
    '虞姬': { p: 1.30, r: .90 }, '亭长': { p: .92, r: .94 }, '周勃': { p: .86, r: .94 },
    '灌婴': { p: .98, r: .98 }, '曹参': { p: .90, r: .93 }
  };
  let voiceZh = null, spokenAt = 0;
  function pickVoice() {
    if (voiceZh) return voiceZh;
    try {
      const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
      voiceZh = vs.find(v => /zh[-_]CN/i.test(v.lang) && /female|女|Xiao|Ting|Mei/i.test(v.name))
        || vs.find(v => /zh[-_]CN/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang)) || null;
    } catch (e) { voiceZh = null; }
    return voiceZh;
  }
  if (window.speechSynthesis) {
    try { speechSynthesis.onvoiceschanged = () => { voiceZh = null; pickVoice(); }; } catch (e) {}
  }
  function speakLine(name, side, text) {
    if (!G.voice || !window.speechSynthesis || !text) return;
    try {
      speechSynthesis.cancel();
      const t = VOICE_TONE[name] || (side === 'b' ? { p: .80, r: .90 } : side === 'r' ? { p: 1.04, r: .97 } : { p: 1.0, r: .95 });
      const u = new SpeechSynthesisUtterance(String(text).replace(/[「」“”…—]/g, ''));
      const v = pickVoice(); if (v) u.voice = v;
      u.lang = 'zh-CN'; u.pitch = t.p; u.rate = t.r; u.volume = .92;
      spokenAt = performance.now();
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function speakStop() { try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {} }

  /* ---------- 剧情保底典故：每关按手数降临一次 ---------- */
  function stageEvBeat() {
    const s = G.stage;
    if (G.mode !== 'stage' || !s || !G.events || G.over) return;
    // 支持 evs:[{id,at}] 多条典故，按手数依次降临
    const list = (s.evs && s.evs.length) ? s.evs : (s.ev ? [{ id: s.ev, at: s.evAt || 6 }] : []);
    if (!list.length) return;
    if (G.st.event) return;   // 已有典故在演，等它落幕
    const step = G.stageEvStep || 0;
    if (step >= list.length) return;
    const cur = list[step];
    if (G.st.ply < (cur.at || 6)) return;
    const ev = E.startEvent(G.st, cur.id || 'xiaohe', true);
    if (!ev) return;
    G.stageEvStep = step + 1;
    G.stageEvDone = G.stageEvStep >= list.length;
    G.legal = E.legalMoves(G.st);
    setTimeout(() => {
      if (G.over) return;
      showEvent(ev);
      syncUI(); draw();
    }, 620);
  }

  let stageEra = ERAS[0];

  function objText(s) {
    const o = s.obj || { t: 'kill' };
    if (o.t === 'hold') return '守满 ' + Math.ceil((o.n || 0) / 2) + ' 手';
    if (o.t === 'occupy') return o.only === 'K' ? (s.esc ? '帅抵出口' : '将抵渡口') : '占点取胜';
    if (o.t === 'wipe') return '全歼敌军';
    return s.limit ? '限 ' + Math.ceil(s.limit / 2) + ' 手斩将' : '斩将取胜';
  }

  function pfText(s) {
    const pf = s.pf; if (!pf) return '—';
    if (pf.t === 'quick') return '限 ' + Math.ceil((pf.n || 0) / 2) + ' 手内取胜';
    if (pf.t === 'intact') {
      const nm = { R: '双车', N: '双马', C: '双炮', A: '士' };
      return (pf.types || ['R']).map(t => nm[t] || '主力').join('、') + '未损';
    }
    if (pf.t === 'noskill') return '不用独有能力';
    if (pf.t === 'nofriendly') return '全程不自食己子';
    if (pf.t === 'noadj') return '主帅全程不与霸王相邻';
    if (pf.t === 'notshot') return '全程未被霸王善射锁定';
    if (pf.t === 'alone') return '孤身抵达渡口（余子尽亡）';
    if (pf.t === 'hanxin') return '韩信全程存活';
    return '—';
  }
  function pfMet(s) {
    const pf = s.pf; if (!pf) return false;
    if (pf.t === 'quick') return G.st.ply <= (pf.n || 0);
    if (pf.t === 'noskill') {
      let used = !!(G.instUsed && Object.keys(G.instUsed).length);
      if (s.sk) for (const c of ['r', 'b']) {
        const g0 = s.sk[c] || {};
        for (const k in g0) if (((G.st.sk && G.st.sk[c] && G.st.sk[c][k]) || 0) < g0[k]) used = true;
      }
      return !used;
    }
    if (pf.t === 'nofriendly') return !G.stageFriendly;
    if (pf.t === 'noadj') return !G.stageAdj;
    if (pf.t === 'notshot') return !G.stageShot;
    if (pf.t === 'alone') {
      let n = 0;
      for (let i = 0; i < 90; i++) { const p = G.st.b[i]; if (p && p.c === 'b' && p.t !== 'K' && p.t !== 'V') n++; }
      return n === 0;
    }
    if (pf.t === 'hanxin') return E.count(G.st, 'r', 'A') > 0;
    if (pf.t === 'intact') {
      const c = s.side;
      for (const t of (pf.types || ['R'])) {
        const full = { R: 2, N: 2, C: 2, A: 1 }[t] || 1;
        if (E.count(G.st, c, t) < full) return false;
      }
      return true;
    }
    return false;
  }

  function fch(name) {                          // 剧本卡里的势力名用其配色
    const f = (typeof FACTION_COL !== 'undefined') && FACTION_COL[name];
    const t = f ? shade(f.m, lum(f.m) > .45 ? -.35 : .5) : '#d8b26a';
    return '<b style="color:' + t + '">' + esc(name) + '</b>';
  }
  function renderStages() {
    const box = $('stageList'); if (!box) return;
    if (ERAS.indexOf(stageEra) < 0) stageEra = ERAS[0];
    let html = '<div class="era-tabs">';
    for (const e of ERAS) {
      const list = STAGES.filter(s => s.era === e);
      const got = list.filter(s => achHas(s.id)).length;
      html += '<button class="era-tab' + (e === stageEra ? ' on' : '') + '" data-era="' + e + '">' + e +
        '<i>' + got + '/' + list.length + '</i></button>';
    }
    html += '</div><div class="stage-grid">';
    for (const st of STAGES.filter(x => x.era === stageEra)) {
      const done = achHas(st.id);
      const modes = st.modes || ['solo'];
      const pfOk = achHas('pf_' + st.id);
      html += '<div class="stage-item' + (done ? ' done' : '') + '">' +
        '<div class="sn">' + fch(st.fr.r.s) + ' × ' + fch(st.fr.b.s) +
          '<span class="bdn">棋盘 · ' + esc((st.bd && st.bd.name) || '—') + '</span></div>' +
        '<div class="st">' + esc(st.name) + (done ? '<span class="ok">已通关</span>' : '') +
          (pfOk ? '<span class="ok pf">完美</span>' : '') + '</div>' +
        '<div class="sb">' + esc(st.bg || st.desc) + '</div>' +
        '<div class="sd">' + esc(st.desc) + '</div>' +
        '<div class="sm">' + esc(st.mech || '') + '</div>' +
        '<div class="ss">执 ' + esc(st.side === 'r' ? st.fr.r.n : st.fr.b.n) + ' · ' + esc(objText(st)) +
          ' · 推演 ' + (st.sim === false ? '关闭' : '开放') +
          ' · 完美 ' + esc(pfText(st)) + '</div>' +
        '<div class="ssk">' + ['r', 'b'].map(c => fch(st.fr[c].s) + '：' +
          ((st.allow && st.allow[c]) || []).map(k => (SKILL_DEF[k] || {}).n).filter(Boolean).join('、')).join('　|　') + '</div>' +
        (st.evN && st.evN.length ? '<div class="sev">限定事件 · ' + st.evN.map(esc).join(' / ') + '</div>' : '') +
        '<div class="stmodes">' +
          (modes.indexOf('solo') >= 0 ? '<button class="sm-chip" data-stage="' + st.id + '" data-smode="solo">单人</button>' : '') +
          (modes.indexOf('local') >= 0 ? '<button class="sm-chip" data-stage="' + st.id + '" data-smode="local">同屏双人</button>' : '') +
          (modes.indexOf('net') >= 0 ? '<button class="sm-chip" data-stage="' + st.id + '" data-smode="net">联机</button>' : '') +
        '</div></div>';
    }
    html += '</div>';
    box.innerHTML = html;
    box.querySelectorAll('[data-era]').forEach(el => el.addEventListener('click', () => { stageEra = el.dataset.era; renderStages(); }));
    box.querySelectorAll('[data-stage]').forEach(el => el.addEventListener('click', () => {
      const st = STAGE_BY_ID[el.dataset.stage]; if (!st) return;
      startStage(st, el.dataset.smode || 'solo');
    }));
  }

  function startStage(s, mode) {
    mode = mode || 'solo';
    $('stageScreen').classList.remove('show');
    $('startScreen').classList.remove('show');
    if (mode === 'net') {                        // 剧本联机：先开房，连上再双双入戏
      G.pendingStage = s; G.stage = null; G.pvp = 'net';
      $('netScreen').classList.add('show');
      switchNetTab('host');
      toast('剧本联机 · 你执红先手，开房发链接给对手');
      return;
    }
    G.stage = s; G.pvp = mode;
    const side = mode === 'local' ? 'r' : s.side;
    const go = () => startGame({
      mode: 'stage', side, pvp: mode, netColor: 'r', stage: s,
      level: s.level || 'normal',
      events: pickEv === 'on', evMax: Math.max(3, pickEvm)
    });
    startDialogue('剧情 · ' + s.name, s.dlg, go);
    toast('剧情 · ' + s.name);
  }

  /* ---------- 剧本军令（技能条） ---------- */
  function RU_OF(s) { return (s && s.ru) || {}; }
  function stageEvIndex(ev) {
    const s = G.stage;
    if (!s || !ev || !s.evs) return -1;
    return s.evs.findIndex(e => e.id === ev.id);
  }
  function stageEvMeta(ev) {
    const s = G.stage, i = stageEvIndex(ev);
    if (i < 0 || !s.evD || !s.evD[i]) return null;
    const base = evMeta(ev.id) || {};
    return { name: s.evD[i].n, desc: s.evD[i].d, tone: base.tone || 'gold' };
  }
  const EV_KIND = { jixin: 'jixin', pengcheng2: 'dblpick', zhangliang: 'zhangliang' };


  /* 韩信在刘邦军中之关（前206 拜将起，至前203 自请为齐王前；含垓下会师诸战） */
  const HAS_HANXIN = {
    stage_chencang: 1, stage_jingxing: 1, stage_weishui: 1, stage_gaixia: 1, stage_wujiang: 1,
    stage2_b27: 1, stage2_b29: 1, stage2_b30: 1, stage2_b32: 1, stage2_b35: 1, stage2_b36: 1,
    stage2_b37: 1, stage2_b39: 1, stage2_b41: 1, stage2_b42: 1, stage2_b47: 1
  };

  /* ================= 剧本独有规则（v4.3） ================= */
  function stageFx(i, color) {
    if (i == null || i < 0) return;
    const o = posOf(i);
    ring(o.x, o.y, CELL * .18, CELL * 1.4, color, .9, 2.2);
    burst(o.x, o.y, color, 10, .7);
  }

  function stageInstant(key) {
    const R = G.st.rules || (G.st.rules = { sq: {}, amb: {} });
    if (key === 'lifta') {
      const b = G.st.b; let n = 0;
      for (let i = 0; i < 90; i++) {                 // y 由小到大，同一卒不会连推
        const p = b[i]; if (!p || p.c !== 'r' || p.t !== 'P') continue;
        const y = (i / 9) | 0; if (y < 1) continue;
        const j = i - 9;
        if (b[j]) continue;                          // 前有子，不动
        b[j] = p; b[i] = null; n++;
        stageFx(j, 'rgba(244,214,150,1)');
      }
      G.inst.lifta--; if (G.instUsed) G.instUsed.lifta = 1;
      banner('揭 竿', '斩木为兵 · 诸卒齐进', 'gold', 2000);
      if (window.Sfx) Sfx.event();
      G.legal = E.legalMoves(G.st); syncUI(); draw();
      toast(n ? ('揭竿而起 · ' + n + ' 卒各进一格') : '前路皆塞，此计空回');
      return;
    }
    if (key === 'dam') {
      let n = 0;
      for (let i = 0; i < 90; i++) {
        const p = G.st.b[i]; if (!p || p.c !== 'b') continue;
        const y = (i / 9) | 0;
        if (y === 4 || y === 5) { R.sq[i] = G.st.ply + 2; n++; stageFx(i, 'rgba(150,220,240,1)'); }
      }
      R.banMass = G.st.ply + 2;
      G.inst.dam--; if (G.instUsed) G.instUsed.dam = 1;
      banner('囊沙壅水', '决堤灌敌 · 楚军不得齐进', 'gold', 2300);
      shake = 12;
      G.legal = E.legalMoves(G.st); syncUI(); draw();
      toast(n ? ('水淹河道 · 锁敌 ' + n + ' 子') : '河道无敌，水势空过');
      return;
    }
    if (key === 'qidi') {                     // 弃地诱敌：清本方锁锋/滞碍，三手内免锁
      let n = 0;
      for (let i = 0; i < 90; i++) {
        const p = G.st.b[i]; if (!p || p.c !== G.st.turn) continue;
        if (R.sq && R.sq[i]) { delete R.sq[i]; n++; stageFx(i, 'rgba(240,210,150,1)'); }
      }
      R.qidi = { c: G.st.turn, until: G.st.ply + 3 };
      G.inst.qidi--; if (G.instUsed) G.instUsed.qidi = 1;
      banner('弃 地 诱 敌', '弃一处据点 · 全军免锁三手', 'gold', 2100);
      G.legal = E.legalMoves(G.st); syncUI(); draw();
      toast(n ? ('弃地整军 · 解 ' + n + ' 子之锁') : '弃地整军 · 三手内不再受锁');
      return;
    }
    if (key === 'gouhuo') {
      const foe = 'b';            // 张楚（红）施术，敌为秦（黑）；不随玩家执色变动
      R.pawnHold = { side: foe, until: G.st.ply + 2 };
      G.inst.gouhuo--;
      if (G.instUsed) G.instUsed.gouhuo = 1;
      banner('篝火狐鸣', '狐鸣夜呼 · 敌兵不敢进', 'red', 2000);
      G.legal = E.legalMoves(G.st); syncUI(); draw();
      toast('篝火狐鸣 · 敌兵本回合不得进兵');
      return;
    }
    if (key === 'fanfu') {
      if (G.st.v) { G.st.v.owner = null; G.st.v.free = false; G.st.v.cdT = G.st.ply + 2; }
      if (G.inst && G.inst.fanfu > 0) G.inst.fanfu--;      // 计次扣减，别让它无限用
      if (G.instUsed) G.instUsed.fanfu = 1;
      if (G.st.sk && G.st.sk.b) G.st.sk.b.fanfu = 0;
      banner('反覆无常', '盟约既毁 · 汉使再来须倍偿', 'black', 2200);
      G.legal = E.legalMoves(G.st); syncUI(); draw();
      toast('反覆无常 · 盟约已毁');
      return;
    }
    if (key === 'ambush') {
      G.ambMode = 1;
      toast('点选棋盘空处布下伏点（将帅踩中无效）');
      return;
    }
  }

  function tickSpawn(side, kind) {
    const b = G.st.b, y = side === 'b' ? 9 : 0;      // 己方底线
    let at = -1;
    const order = side === 'b' ? [0, 2, 4, 6, 8, 1, 3, 5, 7] : [4, 0, 8, 2, 6, 1, 7, 3, 5];
    for (const x of order) { const j = y * 9 + x; if (!b[j]) { at = j; break; } }
    if (at < 0) return;                              // 后方无空位：跳过，不累积
    const R = G.st.rules || (G.st.rules = {});
    const capN = kind === 'kongxian' ? 6 : 99;
    R.spawned = R.spawned || { b: 0, r: 0 };
    if (R.spawned[side] >= capN) return;
    R.spawned[side]++;
    b[at] = { t: 'P', c: side, id: G.st.uid++ };
    stageFx(at, side === 'b' ? 'rgba(180,200,255,1)' : 'rgba(255,190,150,1)');
    const fac = facOf(side);
    let nm = '增卒';
    if (kind === 'kongxian') nm = '控弦增援';
    else if (kind === 'fengqi') nm = '蜂起聚众';
    else if (fac === '秦') nm = '徭役增卒';
    else if (fac === '张楚') nm = '流民从军';
    banner(nm, fac + ' · 底线落一卒', side === 'b' ? 'black' : 'red', 1700);
  }

  function tickRemove(side) {
    const cand = [];
    for (let i = 0; i < 90; i++) {
      const p = G.st.b[i];
      if (p && p.c === side && p.t !== 'K' && p.t !== 'V') cand.push(i);
    }
    if (!cand.length) return;
    const at = cand[Math.floor(Math.random() * cand.length)];
    stageFx(at, 'rgba(180,180,190,1)');
    G.st.b[at] = null;
    toast(side === 'b' ? '粮道失利 · 楚军折一子' : '汉军折一子');
  }

  function tickShoot() {
    const rK = E.findK(G.st, 'r'); if (rK < 0) return;
    if (((rK / 9) | 0) > 6) return;                  // 帅躲在后阵，箭不及身
    G.st.rules.kLockR = G.st.ply + 2;
    G.stageShot = true;
    banner('霸王善射', '一箭及胸 · 汉帅锁锋', 'black', 2100);
    stageFx(rK, 'rgba(220,120,90,1)');
  }

  function tickSwap3() {
    const cand = [];
    for (let i = 0; i < 90; i++) {
      const p = G.st.b[i];
      if (p && p.c === 'b' && p.t !== 'K' && p.t !== 'V') cand.push(i);
    }
    if (cand.length < 2) return;
    const pick = [];
    while (pick.length < 3 && cand.length) pick.push(cand.splice(Math.floor(Math.random() * cand.length), 1)[0]);
    const ps = pick.map(i => G.st.b[i]);
    for (let k = 0; k < pick.length; k++) G.st.b[pick[k]] = ps[(k + 1) % ps.length];
    pick.forEach(i => stageFx(i, 'rgba(190,170,255,1)'));
    toast('十面易阵 · 楚阵自乱');
  }

  function tickQibi() {
    const b = G.st.b;
    let at = -1;
    for (let i = 89; i >= 0; i--) {
      const q = b[i];
      if (q && q.c === 'b' && q.t !== 'K' && q.t !== 'V' && q.t !== 'A') { at = i; break; }
    }
    if (at < 0) return;
    const y = (at / 9) | 0, x = at % 9;
    if (y <= 0) return;
    const j = (y - 1) * 9 + x;
    if (b[j]) return;
    b[j] = b[at]; b[at] = null;
    stageFx(j, 'rgba(220,180,120,1)');
    banner('弃壁骄兵', '赵将弃壁而前 · 后阵露隙', 'black', 1900);
  }

  function tickMingdi() {
    const R = G.st.rules || (G.st.rules = { sq: {} });
    R.sq = R.sq || {};
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    const d = dirs[Math.floor(Math.random() * dirs.length)];
    let n = 0;
    for (let i = 0; i < 90; i++) {
      const p = G.st.b[i];
      if (!p || p.c !== 'r' || p.t === 'K') continue;
      const y = (i / 9) | 0, x = i % 9;
      const outer = d[1] < 0 ? y <= 3 : d[1] > 0 ? y >= 6 : d[0] < 0 ? x <= 2 : x >= 6;
      if (!outer) continue;
      R.sq[i] = G.st.ply + 2; n++;
      if (n >= 3) break;
    }
    if (n) banner('鸣镝齐射', '镝鸣所指 · 汉军不得外移', 'black', 2000);
  }

  function doTick(kind, side) {
    if (kind === 'spawnRank') tickSpawn(side || 'b');
    else if (kind === 'kongxian') tickSpawn(side || 'b', 'kongxian');
    else if (kind === 'fengqi') tickSpawn(side || 'b', 'fengqi');
    else if (kind === 'mingdi') tickMingdi();
    else if (kind === 'qibi') tickQibi();
    else if (kind === 'shoot') tickShoot();
    else if (kind === 'swap3') tickSwap3();
    else if (kind === 'removeBoth') { tickRemove('r'); tickRemove('b'); }
    else if (kind === 'shrinkB') tickRemove('b');
    else if (kind === 'refill') {
      const sd = (side || 'b');
      G.st.sk = G.st.sk || {}; G.st.sk[sd] = G.st.sk[sd] || {};
      G.st.sk[sd].dblpick = Math.min(2, (G.st.sk[sd].dblpick || 0) + 1);
      toast(sd === 'b' ? '席间剑舞 · 军令再添一道' : '汉军军令再添一道');
    }
    else if (kind === 'extramove') {
      if (!stagePvp() && G.st.turn === 'r' && !G.over) {
        G.st.turn = 'b'; G.legal = E.legalMoves(G.st);
        syncUI(); draw();
        setTimeout(maybeAI, 280);
      }
    }
  }

  /* 通用二选一弹窗：标题 + 说明 + 两三个选项 */
  function askChoice(title, sub, opts) {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(12,9,6,.74)';
    const box = document.createElement('div');
    box.style.cssText = 'width:min(88vw,430px);padding:22px 20px 18px;border-radius:14px;background:linear-gradient(180deg,#2a2118,#17110c);border:1px solid rgba(198,160,90,.5);box-shadow:0 18px 48px rgba(0,0,0,.65);color:#f3e7cf;text-align:center';
    const h = document.createElement('div');
    h.textContent = title;
    h.style.cssText = 'font-size:19px;letter-spacing:.18em;color:#f0d9a8;margin-bottom:8px';
    const p2 = document.createElement('div');
    p2.textContent = sub || '';
    p2.style.cssText = 'font-size:13px;line-height:1.7;color:#cbb99a;margin-bottom:16px';
    box.appendChild(h); box.appendChild(p2);
    opts.forEach(o => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.style.cssText = 'display:block;width:100%;margin:8px 0;padding:11px 12px;border-radius:10px;border:1px solid rgba(198,160,90,.45);background:linear-gradient(180deg,rgba(120,86,40,.55),rgba(60,42,20,.6));color:#f6ecd6;font-size:15px;letter-spacing:.08em;cursor:pointer';
      btn.innerHTML = '<b style="display:block;font-size:16px;margin-bottom:3px">' + o.label + '</b><span style="font-size:12px;color:#c9b795">' + (o.desc || '') + '</span>';
      btn.onclick = () => { ov.remove(); try { o.cb(); } catch (e) {} };
      box.appendChild(btn);
    });
    ov.appendChild(box);
    document.body.appendChild(ov);
  }

  function stageAfterMove(mv, res) {
    if (G.mode !== 'stage' || !G.stage || G.over) return;
    // 鸿沟议和：满八回合弹出守约／背约
    {
      const R0 = G.st.rules || {};
      if (G.stage.id === 'stage2_b45' && R0.mohu && !R0.mohuChosen && (G.st.ply || 0) >= 16) {
        R0.attackBan = 0; R0.riverBan = 0; R0.skillBan = 0;
        setTimeout(() => {
          if (G.over) return;
          askChoice('鸿 沟 之 约', '八回合已过。守约罢兵，还是背约一战？', [
            { label: '守 约', desc: '划鸿沟而治，本关以和议记功', cb: () => {
                R0.mohuChosen = '守';
                banner('守 约', '鸿沟为界 · 各归其土', '', 2600);
                setTimeout(() => { if (!G.over) endGame(G.stage.side === 'r' ? 'red_win' : 'black_win', '鸿沟议和 · 守约罢兵'); }, 1500);
              } },
            { label: '背 约', desc: '全军解禁，追亡逐北', cb: () => {
                R0.mohuChosen = '背';
                banner('背 约', '界约既毁 · 诸军尽出', 'red', 2400);
                toast('禁令已解 · 技能与越河全开');
                syncSkillbar(); syncStageBar(); draw();
              } }
          ]);
        }, 500);
      }
    }
    const ru = G.stage.ru || {};
    const R = G.st.rules || (G.st.rules = { sq: {}, amb: {} });
    // 伏兵：敌子踏入即锁锋
    if (R.amb && mv && mv.to >= 0 && R.amb[mv.to]) {
      const p = G.st.b[mv.to];
      if (p && p.c !== G.stage.side && p.t !== 'K' && p.t !== 'V') {
        R.sq[mv.to] = G.st.ply + 2;
        delete R.amb[mv.to];
        banner('伏兵起', '敌子入伏 · 锁锋一回合', 'gold', 1900);
        stageFx(mv.to, 'rgba(236,206,140,1)');
      }
    }
    // 相邻判定：完美条件用
    const rK = E.findK(G.st, 'r'), bK = E.findK(G.st, 'b');
    if (rK >= 0 && bK >= 0) {
      const dx = Math.abs((rK % 9) - (bK % 9)), dy = Math.abs(((rK / 9) | 0) - ((bK / 9) | 0));
      if (dx <= 1 && dy <= 1) G.stageAdj = true;
    }
    // 新剧本：势力被动按回合自动结算（旧 16 关已有手写 tick，不重复）
    if (!(ru.tick && ru.tick.length)) {
      const acts = {};
      ['r', 'b'].forEach(c => {
        ((G.stage.allow && G.stage.allow[c]) || []).forEach(k => { acts[k] = c; });
      });
      const sp = (side, cap) => {
        const R2 = G.st.rules || (G.st.rules = {});
        R2.spawned = R2.spawned || { b: 0, r: 0 };
        if (R2.spawned[side] >= cap) return;
        tickSpawn(side);
      };
      const RR0 = G.st.rules || (G.st.rules = {});
      RR0.mv = RR0.mv || { r: 0, b: 0 };
      const mover = mv && mv.from >= 0 && G.st.b[mv.to] ? G.st.b[mv.to].c : null;
      if (mover) RR0.mv[mover] = (RR0.mv[mover] || 0) + 1;
      if (acts.yaoyi && mover === acts.yaoyi && RR0.mv[mover] % 4 === 0) sp(acts.yaoyi, 99);
      if (acts.kuhan && mover === acts.kuhan && RR0.mv[mover] % 3 === 0) sp(acts.kuhan, 4);
      if (acts.kongxian && mover === acts.kongxian && RR0.mv[mover] % 2 === 0) { const c = acts.kongxian; tickSpawn(c, 'kongxian'); }
      if (acts.juxiao) {                     // 每损两卒，后方补一卒（上限三）
        const c = acts.juxiao;
        const R3 = G.st.rules || (G.st.rules = {});
        R3.jx = R3.jx || { b: 0, r: 0, lost: { b: 0, r: 0 } };
        const dead = (G.st.dead || []).filter(d => d && d.c === c && d.t === 'P').length;
        if (dead - R3.jx.lost[c] >= 2) { R3.jx.lost[c] = dead; if (R3.jx[c] < 3) { R3.jx[c]++; sp(c, 3); } }
      }
      if (acts.lianjun && acts.lianjun === G.st.turn) {   // 联军不合：每回合随机一子不听号令
        const own = [];
        for (let i = 0; i < 90; i++) {
          const p = G.st.b[i];
          if (p && p.c === G.st.turn && p.t !== 'K' && p.t !== 'V') own.push(i);
        }
        if (own.length > 1) {
          const at = own[(Math.random() * own.length) | 0];
          R.sq[at] = G.st.ply + 2;
          stageFx(at, 'rgba(210,190,150,1)');
        }
      }
    }
    (ru.tick || []).forEach(tk => {
      if (G.over) return;
      const period = Math.max(2, (tk.n || 1) * 2);
      if (G.st.ply % period !== 0) return;
      doTick(tk.do, tk.side);
    });
  }

  function stageSkillList(side) {
    const s = G.stage; if (!s) return [];
    const have = (G.st && G.st.sk && G.st.sk[side]) || {};
    const list = ((s.skn && s.skn[side]) || []).map(it => {
      if (it.k.indexOf('inst:') === 0) {
        const kk = it.k.slice(5);
        return { k: it.k, n: it.n, t: it.t, left: (G.inst && G.inst[kk]) || 0, inst: true };
      }
      return { k: it.k, n: it.n, t: it.t, left: have[it.k] || 0 };
    });
    // 场上典故临时授予的本事：用剧本里的名字，不占军令次数
    const ev = G.st && G.st.event ? G.st.event : null;
    const kind = ev ? EV_KIND[ev.id] : null;
    if (kind && !list.some(x => x.k === kind && x.left > 0)) {
      const m = stageEvMeta(ev);
      if (m) list.push({ k: kind, n: m.name, t: m.desc, left: 1, ev: true });
    }
    return list;
  }

  function syncClockUI() {
    const row = $('clkRow'), v = $('stClk');
    if (!row || !v) return;
    const on = netPlay() && G.netClock && G.netClock.on;
    row.style.display = on ? '' : 'none';
    if (!on) return;
    const t = Math.max(0, G.clockLeft || 0);
    const m = Math.floor(t / 60), sec = Math.floor(t % 60);
    v.textContent = (m > 0 ? m + '′' : '') + (sec < 10 && m > 0 ? '0' : '') + sec + '″  · ' + (G.st.turn === 'r' ? '红' : '黑');
    v.style.color = t <= 10 ? '#e2705c' : '';
    v.style.fontWeight = t <= 10 ? '700' : '';
  }
  function clockLose() {
    if (G.over || !G.st) return;
    const loser = G.st.turn;
    banner('时 尽', '超时判负 · 兵贵神速', 'gold', 2300);
    endGame(loser === 'r' ? 'black_win' : 'red_win', '超时判负 · 时限已尽');
  }

  function syncStageBar() {
    const bar = $('stagBar'); if (!bar) return;
    const isStage = G.mode === 'stage' && G.stage;
    if (!isStage) { bar.classList.remove('show'); bar.innerHTML = ''; return; }
    const side = G.st.turn;
    const list = stageSkillList(side);
    const key = (G.stage ? G.stage.id : '') + side + '|' + (G.skArm ? G.skArm.key : '') + '|' + list.map(x => x.k + x.left + (x.ev ? 'e' : '')).join(',');
    if (bar.dataset.key !== key) {
      bar.dataset.key = key;
      bar.innerHTML = list.map(x => {
        const armed = !!(G.skArm && G.skArm.key === x.k);
        const dis = (!armed && !x.ev && x.left <= 0) ? ' disabled' : '';
        const lab = armed ? (x.n + ' · 点此取消')
          : (x.n + (x.ev ? ' · 典故' : '（余 ' + x.left + '）'));
        return '<button data-sk="' + x.k + '"' + dis + '>' + esc(lab) + '</button>';
      }).join('');
      bar.querySelectorAll('[data-sk]').forEach(b => b.addEventListener('click', () => useStageSkill(b.dataset.sk)));
    }
    bar.querySelectorAll('[data-sk]').forEach(b =>
      b.classList.toggle('on', !!(G.skArm && G.skArm.key === b.dataset.sk)));
    const show = list.length > 0 && !G.over && canActNow();
    bar.classList.toggle('show', show);
    const sfc = facColor(side);
    if (sfc) {
      bar.style.setProperty('--sbM', sfc.m);
      bar.style.setProperty('--sbL', shade(sfc.m, .35));
      bar.style.setProperty('--sbG', rgbaHex(sfc.m, .35));
    }
  }

  // 只点目标格即可的军令
  function stageQuick(kind, tip) {
    const list = G.legal.filter(m => m.kind === kind);
    if (!list.length) { toast('此令已用尽，或当前不可用'); return; }
    G.sel = -1; G.hints = list; G.jixFrom = null;
    G.quick = kind;
    toast(tip);
    draw();
  }

  /* ---- 技能撤销：按第二下取消（与「推演」同理） ---- */
  function skSnapshot() {
    return {
      st: JSON.parse(JSON.stringify(G.st)),
      log: G.log.slice(),
      last: G.last ? Object.assign({}, G.last) : null,
      posCount: Object.assign({}, G.posCount),
      inst: JSON.parse(JSON.stringify(G.inst || {})),
      instUsed: JSON.parse(JSON.stringify(G.instUsed || {})),
      histLen: G.hist.length
    };
  }
  function skArmNow(key, mode) {
    G.skArm = Object.assign({ key: key, mode: mode }, skSnapshot());
  }
  function skCancelArm(silent) {
    const a = G.skArm; if (!a) return false;
    if (a.mode === 'undo') {
      while (G.hist.length > a.histLen) G.hist.pop();
      G.st = a.st; G.log = a.log; G.last = a.last; G.posCount = a.posCount;
      G.inst = a.inst; G.instUsed = a.instUsed;
    }
    G.skArm = null; G.quick = null; G.jixFrom = null; G.stgLock = false;
    G.sel = -1; G.hints = []; G.spawnMode = false; G.dblPick = false; G.lockMode = false; G.ambMode = 0;
    G.legal = E.legalMoves(G.st);
    if (!silent) { banner('已取消', '此令收回 · 未动一兵', 'gold', 1500); toast('已取消 · 此令可再用'); }
    syncUI(); draw();
    return true;
  }

  function useStageSkill(k) {
    if (G.over || G.busy) return;
    if (!canActNow()) { toast('尚未轮到你'); return; }
    if (G.skArm && G.skArm.key === k) { skCancelArm(); return; }   // 再点一次＝取消
    if (k === 'lock2') {
      skArmNow(k, 'mode');
      const have = (G.st.sk && G.st.sk[G.st.turn] && G.st.sk[G.st.turn].lock2) || 0;
      if (!(have > 0)) { toast('此令已尽'); return; }
      G.stgLock = true;
      toast('点选一枚敌方非将帅棋子，封其一回合');
      return;
    }
    if (k.indexOf('inst:') === 0) {
      const key = k.slice(5);
      if (!(G.inst && G.inst[key] > 0)) { toast('此计已用尽'); return; }
      if (key === 'ambush') { skArmNow(k, 'mode'); stageInstant(key); syncUI(); draw(); return; }
      const snap = skSnapshot();
      stageInstant(key);
      if (G.st.ply === snap.st.ply && (G.inst && G.inst[key]) !== snap.inst[key]) {
        G.skArm = Object.assign({ key: k, mode: 'undo' }, snap);
        toast('此令已发 · 再点同一按钮可取消');
      }
      syncUI();
      return;
    }
    const side = G.st.turn;
    const have = (G.st.sk && G.st.sk[side]) || {};
    const evFree = !!(G.st.event && G.legal.some(m => m.kind === k));
    if (!(have[k] > 0) && !evFree) { toast('此令已尽'); return; }
    if (k === 'zhangliang') {
      const mv = G.legal.find(m => m.kind === 'zhangliang');
      if (!mv) { toast('此令当前不可用'); return; }
      skArmNow(k, 'mode');
      G.quick = 'zhangliang'; G.sel = -1; G.hints = [];
      toast('点棋盘任意处发动十面易阵 · 再点按钮取消');
      draw(); return;
    }
    if (k === 'dblpick') {
      const any = G.legal.find(m => m.kind === 'dblpick');
      if (!any) { toast('此令当前不可用'); return; }
      skArmNow(k, 'mode');
      G.quick = null; G.sel = -1;
      G.hints = G.legal.filter(m => m.kind === 'dblpick');
      G.quick = 'dblpick';
      toast('点选一子，令其再驰一步');
      draw(); return;
    }
    if (k === 'mass') {                        // 诸卒齐进：先亮出卒位，点卒发动，按第二下取消
      const mv = G.legal.find(m => m.kind === 'mass');
      if (!mv) { toast('此令当前不可用'); return; }
      skArmNow(k, 'mode');
      G.quick = 'mass'; G.sel = -1; G.jixFrom = null; G.hints = [];
      mv.steps.forEach(st2 => G.hints.push({ from: st2.from, to: st2.to, kind: 'mass', cap: !!st2.cap }));
      toast('点任一高亮卒位发动 · 再点同一按钮取消');
      draw(); return;
    }
    if (k === 'zhuhou') {                     // 诸侯援兵：举令 → 点棋盘发动；再点按钮取消
      const mv = G.legal.find(m => m.kind === 'zhuhou');
      if (!mv) { toast('此令当前不可用（已有援兵令在身）'); return; }
      skArmNow(k, 'mode');
      G.quick = 'zhuhou'; G.sel = -1; G.hints = [];
      toast('点棋盘任意处发动援兵令 · 再点同一按钮取消');
      syncUI(); draw(); return;
    }
    if (k === 'push' || k === 'push2' || k === 'bull' || k === 'flood' || k === 'raid' || k === 'swap' || k === 'dash') {
      const ms = G.legal.filter(m => m.kind === k);
      if (!ms.length) { toast('此令当前不可用'); return; }
      skArmNow(k, 'mode');
      G.quick = k; G.sel = -1; G.jixFrom = null;
      if (k === 'bull' || k === 'flood') {          // 整行技：把可选的整行都点亮，点该行任一格即可
        G.hints = [];
        ms.forEach(m => { for (let x = 0; x < 9; x++) G.hints.push({ from: m.to * 9 + x, to: m.to * 9 + x, kind: k }); });
      } else {
        G.hints = ms.filter(m => m.from >= 0 || k === 'raid').map(m => ({ from: Math.max(0, m.from), to: m.to, kind: k, cap: !!m.cap }));
      }
      toast(k === 'raid' ? '点棋盘任意处劫粮 · 再点按钮取消'
        : k === 'swap' ? '先点一枚己子，再点另一枚互换 · 再点按钮取消'
        : k === 'dash' ? '先点己方士，再点落点 · 再点按钮取消'
        : '点高亮处发动 · 再点按钮取消');
      syncUI(); draw(); return;
    }
    if (k === 'yunti') {
      const ms = G.legal.filter(m => m.kind === 'yunti');
      if (!ms.length) { toast('云梯已用，或城墙行已无空处'); return; }
      skArmNow(k, 'undo');
      G.quick = 'yunti'; G.sel = -1; G.jixFrom = null;
      G.hints = ms.map(m => ({ from: m.from, to: m.to, kind: 'yunti' }));
      toast('点城墙行空处，架梯越墙（再点按钮取消）');
      syncUI(); draw(); return;
    }
    if (k === 'feixin') {
      const mv = G.legal.find(m => m.kind === 'feixin');
      if (!mv) { toast('九宫已满，或已无可飞之子'); return; }
      skArmNow(k, 'undo');
      G.quick = 'feixin'; G.sel = -1; G.hints = []; G.jixFrom = null;
      toast('点棋盘任意处 · 诸子飞入九宫（再点按钮取消）');
      syncUI(); draw(); return;
    }
    if (k === 'jixin') { skArmNow(k, 'mode'); stageQuick('jixin', '点选落点：任一子直入自家九宫'); return; }
    if (k === 'spawn') { skArmNow(k, 'mode'); stageQuick('spawn', '点选己方半场空格，落一卒'); return; }
  }

  /* ---------- 目标判定 ---------- */
  function stageObjNow() {
    if (G.mode !== 'stage' || !G.stage) return null;
    return G.stage.obj || { t: 'kill' };
  }

  function stageWinSide(c, note) {
    endGame(c === 'r' ? 'red_win' : 'black_win', note);
  }

  function checkStageObjective() {
    const o = stageObjNow();
    if (!o || G.over || !G.st) return false;
    const st = G.st;
    if (o.t === 'hold') {
      if (st.ply >= (o.n || 0)) {
        const me = G.stage ? G.stage.side : (mySide() || (G.side === 'b' ? 'b' : 'r'));
        stageWinSide(me, '撑满 ' + Math.ceil((o.n || 0) / 2) + ' 手 · 阵脚未乱');
        return true;
      }
      return false;
    }
    if (o.t === 'occupy') {
      for (let i = 0; i < 90; i++) {
        const p = st.b[i];
        if (!p || p.t === 'V') continue;
        if (o.only && p.t !== o.only) continue;
        if (p.c !== (G.stage && G.stage.side)) continue;   // 只认本方占点，敌军踩上不算
        if ((i % 9) === o.x && ((i / 9) | 0) === o.y) {
          stageWinSide(p.c, o.only === 'K' ? '霸王踏岸 · 江东犹在' : '已据敖仓 · 粮道大通');
          return true;
        }
      }
      return false;
    }
    if (o.t === 'wipe') {
      let left = 0;
      for (let i = 0; i < 90; i++) {
        const p = st.b[i];
        if (p && p.t !== 'K' && p.t !== 'V') left++;
      }
      if (!left) { stageWinSide(st.turn === 'r' ? 'b' : 'r', '全歼敌军 · 片甲不留'); return true; }
      return false;
    }
    return false;
  }

  /* ============================ 坐标 ============================ */
  let FLIP = false;                       // 执黑视角：棋盘上下翻转，己方在下
  const gx = x => PAD + (FLIP ? (8 - x) : x) * CELL;
  const gy = y => PAD + (FLIP ? y : (9 - y)) * CELL;
  const posOf = i => ({ x: gx(i % 9), y: gy((i / 9) | 0) });

  /* ============================ 特效池 ============================ */
  let fx = [], shake = 0, flagT = 0, flagColor = 'rgba(192,36,44,1)', mournT = 0;

  function addFx(o) { o.t = 0; o.delay = o.delay || 0; fx.push(o); return o; }

  function burst(x, y, color, n, power, delay) {
    const parts = [];
    n = n || 22;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (power || 1) * (40 + Math.random() * 200);
      parts.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        r: 1 + Math.random() * 2.6, life: .5 + Math.random() * .5, t: 0
      });
    }
    addFx({ kind: 'burst', parts, color, life: 1, delay: delay || 0 });
  }
  function ring(x, y, r0, r1, color, life, w, delay) {
    addFx({ kind: 'ring', x, y, r0, r1, color, life: life || .55, w: w || 3, delay: delay || 0 });
  }
  function trail(x1, y1, x2, y2, color, life, delay) {
    addFx({ kind: 'trail', x1, y1, x2, y2, color, life: life || .5, delay: delay || 0 });
  }
  function ghost(x1, y1, x2, y2, ch, color, life, delay) {
    addFx({ kind: 'ghost', x1, y1, x2, y2, ch, color, life: life || .8, delay: delay || 0 });
  }
  function floatText(x, y, str, color, life, delay, fs) {
    addFx({ kind: 'text', x, y, str, color, life: life || 1.1, delay: delay || 0, fs: fs || 0 });
  }

  function petals(x, y, n) {
    const parts = [];
    for (let i = 0; i < n; i++) {
      parts.push({
        x: x + (Math.random() - .5) * CELL * 5,
        y: y - CELL * .4 - Math.random() * CELL * 2.4,
        vy: 14 + Math.random() * 34,
        ph: Math.random() * 6.28,
        r: 1.3 + Math.random() * 2.4,
        life: 1.9 + Math.random() * 1.6,
        t: 0
      });
    }
    addFx({ kind: 'petal', parts, life: 3.4 });
  }

  function updateFx(dt) {
    for (let k = fx.length - 1; k >= 0; k--) {
      const f = fx[k];
      if (f.delay > 0) { f.delay -= dt; continue; }
      f.t += dt / 1000;
      if (f.kind === 'burst') {
        for (const p of f.parts) {
          p.t += dt / 1000;
          p.x += p.vx * dt / 1000;
          p.y += p.vy * dt / 1000;
          p.vy += 620 * dt / 1000;
          p.vx *= .985; p.vy *= .985;
        }
      }
      if (f.kind === 'petal') {
        for (const q of f.parts) {
          q.t += dt / 1000;
          q.y += q.vy * dt / 1000;
          q.x += Math.sin(q.t * 1.6 + q.ph) * 14 * dt / 1000;
        }
      }
      if (f.t > f.life) fx.splice(k, 1);
    }
    if (shake > 0) shake = Math.max(0, shake - dt * 0.028);
    if (flagT > 0) flagT = Math.max(0, flagT - dt / 700);
    if (mournT > 0) mournT = Math.max(0, mournT - dt / 2800);
  }

  /* ============================ 棋子平移动画 ============================ */
  const easeOutC = t => 1 - Math.pow(1 - t, 3);

  function locById(id) {
    for (let i = 0; i < 90; i++) { const p = G.st.b[i]; if (p && p.id === id) return i; }
    return -1;
  }

  function startAnims(mv, res, now) {
    const st = G.st;
    const evs = res.events || [];
    if (mv.kind === 'mass' && mv.steps) {
      for (const s of mv.steps) {
        const p = st.b[s.to];
        if (p) G.anims.push({ id: p.id, from: s.from, to: s.to, start: now + Math.random() * 30, dur: 260 });
      }
    } else if (mv.kind === 'spawn') {
      const p = st.b[mv.to];
      if (p) G.anims.push({ id: p.id, from: mv.to, to: mv.to, start: now + 40, dur: 300, pop: true });
    } else if (mv.from >= 0 && ['ally', 'vlock', 'vshield', 'zhangliang', 'dblpick', 'feixin'].indexOf(mv.kind) < 0) {
      const p = st.b[mv.to];
      if (p) {
        const a = posOf(mv.from), b = posOf(mv.to);
        const dist = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, CELL);
        const tele = (mv.kind === 'teleport' || mv.kind === 'flying');
        const dur = tele ? 300 : 132 + Math.min(76, dist * 13);
        G.anims.push({ id: p.id, from: mv.from, to: mv.to, start: now, dur, tele });
      }
    }
    for (const e of evs) {
      if (e.type === 'copy') {
        const p = st.b[e.at];
        if (p) G.anims.push({ id: p.id, from: e.at, to: e.at, start: now + 230, dur: 330, pop: true });
      }
    }
  }

  function updateAnims() {
    const now = performance.now();
    for (let i = G.anims.length - 1; i >= 0; i--) {
      const a = G.anims[i];
      if (now - a.start > a.dur + 30) G.anims.splice(i, 1);
    }
  }

  function introAnims() {
    const now = performance.now();
    G.anims = [];
    for (let i = 0; i < 90; i++) {
      const p = G.st.b[i];
      if (!p) continue;
      const x = i % 9, y = (i / 9) | 0;
      G.anims.push({ id: p.id, from: i, to: i, start: now + 60 + x * 26 + (9 - y) * 16, dur: 420, pop: true });
    }
  }

  /* ============================ 绘制 ============================ */
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  const MARKS = [[1, 2], [7, 2], [1, 7], [7, 7], [0, 3], [2, 3], [4, 3], [6, 3], [8, 3], [0, 6], [2, 6], [4, 6], [6, 6], [8, 6]];

  const SKINS = {
    rongyang: {
      name: '荥阳壁垒', sub: '攻守拉锯 · 夯土营垒',
      c0: '#7a5c3a', c1: '#5a4327', c2: '#3a2a13',
      glow: 'rgba(244,208,140,.12)',
      line: 'rgba(46,30,12,.55)', strong: 'rgba(34,21,6,.82)',
      mark: 'rgba(46,30,12,.44)', river: 'rgba(40,26,10,.5)',
      frame: 'rgba(226,188,116,.18)', paint: 'earth', pc: 'ivory', rt: 'rgba(58,38,18,.52)'
    },
    gaixia: {
      name: '垓下荒原', sub: '残局萧瑟 · 枯草残旗',
      c0: '#2b3f44', c1: '#1b2c31', c2: '#0c1417',
      glow: 'rgba(158,214,203,.10)',
      line: 'rgba(150,192,180,.42)', strong: 'rgba(196,228,214,.72)',
      mark: 'rgba(150,190,178,.32)', river: 'rgba(170,212,196,.38)',
      frame: 'rgba(150,205,190,.18)', paint: 'waste', pc: 'dark', rt: 'rgba(206,216,198,.42)'
    },
    guangwu: {
      name: '广武山峙', sub: '高山深涧 · 冷青岩壁',
      c0: '#6d8088', c1: '#4a5c64', c2: '#26333a',
      glow: 'rgba(206,236,242,.16)',
      line: 'rgba(14,26,32,.6)', strong: 'rgba(8,16,22,.86)',
      mark: 'rgba(14,26,32,.45)', river: 'rgba(10,20,26,.5)',
      frame: 'rgba(206,232,236,.2)', paint: 'mountain', pc: 'ivory', rt: 'rgba(226,242,246,.52)'
    },
    hangu: {
      name: '函谷古关', sub: '石鼓铭文 · 古朴厚重',
      c0: '#4e3a22', c1: '#3a2a17', c2: '#20160b',
      glow: 'rgba(232,190,116,.10)',
      line: 'rgba(24,14,4,.55)', strong: 'rgba(16,9,2,.85)',
      mark: 'rgba(24,14,4,.42)', river: 'rgba(212,168,96,.34)',
      frame: 'rgba(216,172,96,.22)', paint: 'pass', pc: 'bronze', rt: 'rgba(240,206,146,.44)'
    },
    sishui: {
      name: '泗水轻舟', sub: '淡墨山水 · 清雅护眼',
      c0: '#f7f2e6', c1: '#efe7d5', c2: '#e3d9c2',
      glow: 'rgba(255,255,255,.26)',
      line: 'rgba(72,60,44,.52)', strong: 'rgba(46,36,24,.74)',
      mark: 'rgba(72,60,44,.42)', river: 'rgba(56,82,94,.55)',
      frame: 'rgba(120,102,74,.24)', paint: 'water', pc: 'ivory', rt: 'rgba(60,52,38,.55)'
    },
    junzhang: {
      name: '军帐夜弈', sub: '暗调夜景 · 烛火金线',
      c0: '#14203a', c1: '#0d1628', c2: '#050a14',
      glow: 'rgba(255,196,110,.10)',
      line: 'rgba(214,176,110,.34)', strong: 'rgba(246,214,150,.6)',
      mark: 'rgba(214,176,110,.3)', river: 'rgba(150,230,210,.45)',
      frame: 'rgba(232,196,132,.2)', paint: 'night', pc: 'dark', rt: 'rgba(214,228,255,.5)'
    }
  };

  /* 剧情战场：十六块专属棋盘，各自配色（外观可选，通关解锁） */
  const STAGE_PAL = {
    stage_daze:      { c0: '#4b4a33', c1: '#33321f', c2: '#1a1a10', pc: 'ivory', paint: 'waste' },
    stage_julu:      { c0: '#465761', c1: '#2f3d46', c2: '#131c22', pc: 'dark',  paint: 'water' },
    stage_julu2:     { c0: '#5b4a2d', c1: '#42331c', c2: '#20180c', pc: 'bronze', paint: 'earth' },
    stage_lantian:   { c0: '#5b636b', c1: '#3f474e', c2: '#1d2328', pc: 'ivory', paint: 'pass' },
    stage_hongmen:   { c0: '#4a2e29', c1: '#33201c', c2: '#170f0d', pc: 'ivory', paint: 'night' },
    stage_chencang:  { c0: '#4d3b26', c1: '#34261a', c2: '#1a130c', pc: 'bronze', paint: 'pass' },
    stage_pengcheng: { c0: '#6c5b3d', c1: '#4d4028', c2: '#241d11', pc: 'ivory', paint: 'earth' },
    stage_jingxing:  { c0: '#354240', c1: '#233230', c2: '#101a18', pc: 'dark',  paint: 'mountain' },
    stage_weishui:   { c0: '#4b5855', c1: '#34423f', c2: '#161f1d', pc: 'dark',  paint: 'water' },
    stage_xingyang:  { c0: '#5d5448', c1: '#433b30', c2: '#221c14', pc: 'ivory', paint: 'earth' },
    stage_chenggao:  { c0: '#6e5b37', c1: '#504123', c2: '#2a2113', pc: 'bronze', paint: 'earth' },
    stage_guangwu:   { c0: '#56676e', c1: '#3b4b53', c2: '#18242a', pc: 'dark',  paint: 'mountain' },
    stage_gaixia:    { c0: '#3b433d', c1: '#282f2a', c2: '#111514', pc: 'dark',  paint: 'waste' },
    stage_wujiang:   { c0: '#415159', c1: '#2c3b43', c2: '#121b21', pc: 'dark',  paint: 'water' },
    stage_baideng:   { c0: '#dfe8f2', c1: '#c9d6e4', c2: '#aebfd0', pc: 'ivory', paint: 'waste' },
    stage_yingbu:    { c0: '#3f4b34', c1: '#2c3623', c2: '#141a10', pc: 'dark',  paint: 'water' }
  };
  // 全战役新棋盘配色（campaign2.js 提供）
  if (typeof STAGE_PAL2 !== 'undefined') Object.keys(STAGE_PAL2).forEach(k => { STAGE_PAL[k] = STAGE_PAL2[k]; });
  const STAGE_SKINS = {};
  STAGES.forEach(s => {
    const p = STAGE_PAL[s.id]; if (!p || !s.bd) return;
    const light = p.pc === 'ivory' || p.pc === 'bronze';
    STAGE_SKINS['st_' + s.id] = {
      name: s.bd.name, sub: s.era + ' · ' + s.name, stage: s.id, pat: s.bd.pat, seal: s.bd.seal,
      c0: p.c0, c1: p.c1, c2: p.c2, paint: p.paint, pc: p.pc,
      glow: light ? 'rgba(255,246,220,.14)' : 'rgba(214,232,255,.10)',
      line: light ? 'rgba(44,32,16,.55)' : 'rgba(232,214,178,.34)',
      strong: light ? 'rgba(30,20,8,.84)' : 'rgba(248,226,184,.62)',
      mark: light ? 'rgba(44,32,16,.42)' : 'rgba(232,214,178,.28)',
      river: light ? 'rgba(46,64,70,.5)' : 'rgba(150,222,206,.42)',
      frame: light ? 'rgba(226,196,140,.22)' : 'rgba(232,200,148,.2)',
      rt: light ? 'rgba(60,46,28,.55)' : 'rgba(226,232,246,.5)'
    };
  });

  // 棋子配色：随皮肤切换（暗盘用暖朱红发光 / 墨黑暗红描边）
  const PPAL = {
    ivory: {
      r: { g0: '#fff8e6', g1: '#f0dfb8', g2: '#c8a97a', rim: '#a8232a', rim2: 'rgba(168,35,42,.55)', ink: '#a8202a', glow: '' },
      b: { g0: '#f4f0e6', g1: '#ded6c4', g2: '#b6a992', rim: '#2b2f3c', rim2: 'rgba(43,47,60,.55)', ink: '#20242e', glow: '' },
      v: { g0: '#f4f8f5', g1: '#cfdcd8', g2: '#93aaa6', rim: '#2c5f5e', rim2: 'rgba(44,95,94,.55)', ink: '#224d4b', glow: '' }
    },
    bronze: {
      r: { g0: '#f7e3bc', g1: '#dcbd8a', g2: '#a98553', rim: '#8c2a1e', rim2: 'rgba(140,42,30,.6)', ink: '#8a2318', glow: '' },
      b: { g0: '#e8dcc4', g1: '#c6b391', g2: '#8d7b5c', rim: '#2a2014', rim2: 'rgba(42,32,20,.58)', ink: '#231a10', glow: '' },
      v: { g0: '#e6efe9', g1: '#c3d4cd', g2: '#8ea69f', rim: '#2c5f5e', rim2: 'rgba(44,95,94,.55)', ink: '#224d4b', glow: '' }
    },
    dark: {
      r: { g0: '#a83a2f', g1: '#7e241f', g2: '#48100f', rim: '#f0b978', rim2: 'rgba(240,185,120,.65)', ink: '#ffeacb', glow: 'rgba(255,138,86,.75)' },
      b: { g0: '#414a5e', g1: '#262d3c', g2: '#0f131c', rim: '#8e2b2e', rim2: 'rgba(158,52,54,.7)', ink: '#e3e8f4', glow: 'rgba(120,140,205,.45)' },
      v: { g0: '#4d6764', g1: '#33494a', g2: '#1b282a', rim: '#8fe2da', rim2: 'rgba(143,226,218,.6)', ink: '#dcfffb', glow: 'rgba(126,222,212,.6)' }
    }
  };


  /* ===== 势力配色（v4.5） ===== */
  function hx(h) {
    h = (h || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
  }
  function h2s(a) {
    return '#' + a.map(v => { const t = Math.max(0, Math.min(255, Math.round(v))).toString(16); return t.length < 2 ? '0' + t : t; }).join('');
  }
  function shade(h, p) {                       // p>0 提亮，p<0 压暗
    const a = hx(h), t = p > 0 ? 255 : 0, k = Math.abs(p);
    return h2s(a.map(v => v + (t - v) * k));
  }
  function mix(a, b, t) { const x = hx(a), y = hx(b); return h2s(x.map((v, i) => v + (y[i] - v) * t)); }
  function lum(h) { const a = hx(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; }
  function contrastOf(a, b) { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05); }
  function rgbaHex(h, al) { const a = hx(h); return 'rgba(' + a[0] + ',' + a[1] + ',' + a[2] + ',' + al + ')'; }
  function facNameOf(c) {
    if (G.mode === 'stage' && G.stage && G.stage.fr && G.stage.fr[c]) return G.stage.fr[c].s;
    return c === 'r' ? '汉' : '楚';
  }
  function facColor(c) {
    const n = facNameOf(c);
    return (typeof FACTION_COL !== 'undefined' && FACTION_COL[n]) ? FACTION_COL[n] : null;
  }
  function facInk(base, main) {               // 墨色与底色对比不足时提亮，保证棋子字可读
    if (contrastOf(base, main) >= 3) return base;
    return mix(base, '#ffffff', .58);
  }
  function facPiecePal(c) {
    const f = facColor(c); if (!f) return null;
    const dark = skin().pc === 'dark';
    const m = f.m;
    return {
      g0: shade(m, dark ? .22 : .24), g1: m, g2: shade(m, dark ? -.55 : -.32),
      rim: mix(f.i, m, .30), rim2: rgbaHex(f.i, .55),
      ink: facInk(f.i, m), glow: rgbaHex(m, dark ? .55 : .34)
    };
  }
  function applyFacVars() {
    const rt = document.documentElement.style;
    const set = (pre, f) => {
      rt.setProperty('--' + pre + 'M', f ? f.m : '');
      rt.setProperty('--' + pre + 'I', f ? f.i : '');
      rt.setProperty('--' + pre + 'IC', f ? (contrastOf(f.i, f.m) >= 3 ? f.i : shade(f.i, lum(f.m) > .35 ? -.15 : .55)) : '');
      rt.setProperty('--' + pre + 'L', f ? shade(f.m, .45) : '');
      rt.setProperty('--' + pre + 'T', f ? (contrastOf(f.i, '#141010') >= 3 ? f.i : shade(f.m, .66)) : '');
    };
    if (G.mode === 'stage' && G.stage && G.stage.fr) {
      set('fr', FACTION_COL[G.stage.fr.r.s] || null);
      set('br', FACTION_COL[G.stage.fr.b.s] || null);
      document.body.setAttribute('data-fac', G.stage.fr.r.s + '/' + G.stage.fr.b.s);
    } else {
      set('fr', FACTION_COL['汉']); set('br', FACTION_COL['楚']);
      document.body.removeAttribute('data-fac');
    }
  }

  function stageBd() {
    return (G.mode === 'stage' && G.stage && G.stage.bd) ? G.stage.bd : null;
  }
  /* ===== 地形棋盘（普通模式） ===== */
  const TERR_KEY = 'cq_terr_v1';
  function terrActive() { return !!(G.terrOn && G.mode !== 'stage' && G.terrBoard); }
  function resolveBoard() {
    if (!G.terrOn) { G.terrBoard = ''; return ''; }
    let id = G.boardSel;
    if (!id || id === 'rand' || !BOARD_BY_ID[id]) {
      // 随机：不与上一局同张（全战役棋盘一并参与）
      const ALL = (typeof BOARDS2 !== 'undefined') ? BOARDS.concat(BOARDS2) : BOARDS;
      let pool = ALL.filter(b => b.id !== G.lastBoard);
      if (!pool.length) pool = ALL;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      id = pick.id;
    }
    G.terrBoard = id; G.lastBoard = id;
    return id;
  }

  function skin() {
    if (G.evSkin && SKINS[G.evSkin]) return SKINS[G.evSkin];
    if (terrActive() && STAGE_SKINS['st_' + G.terrBoard]) return STAGE_SKINS['st_' + G.terrBoard];
    const bd = stageBd();
    if (bd) {
      if (G.stage && STAGE_SKINS['st_' + G.stage.id]) return STAGE_SKINS['st_' + G.stage.id];
      if (SKINS[bd.sk]) return SKINS[bd.sk];
    }
    return STAGE_SKINS[G.skin] || SKINS[G.skin] || SKINS.rongyang;
  }
  function pal() { return PPAL[skin().pc] || PPAL.ivory; }

  let tableCache = null, tableKey = '';

  function paintTable(c) {
    const S = skin();
    const g = c.createLinearGradient(0, 0, W * .42, H);
    g.addColorStop(0, S.c0); g.addColorStop(.5, S.c1); g.addColorStop(1, S.c2);
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    const rg = c.createRadialGradient(W * .5, H * .42, 10, W * .5, H * .5, H * .82);
    rg.addColorStop(0, S.glow);
    rg.addColorStop(.62, 'rgba(0,0,0,0)');
    rg.addColorStop(1, S.pc === 'ivory' ? 'rgba(40,26,10,.22)' : 'rgba(0,0,0,.5)');
    c.fillStyle = rg; c.fillRect(0, 0, W, H);

    if (S.paint === 'earth') paintEarth(c);
    else if (S.paint === 'waste') paintWaste(c);
    else if (S.paint === 'mountain') paintMountain(c);
    else if (S.paint === 'pass') paintPass(c);
    else if (S.paint === 'water') paintWater(c);
    else if (S.paint === 'night') paintNight(c);

    const bd = stageBd() || (S.pat ? { pat: S.pat, seal: S.seal, name: S.name } : null);
    if (bd && bd.pat) paintStagePat(c, bd, S);
    if (terrActive() || (G.st && G.st.terr) || (G.mode === 'stage' && G.stage && G.stage.zones)) paintTerr(c, S);
    paintFrame(c, S);
    if (G.p3d) paintPlate3D(c, S);
    if (bd) {
      // 棋盘落款：底部小字 + 朱印（不压子）
      c.save();
      const light = S.pc === 'ivory';
      const fs = Math.max(9, CELL * .21);
      c.font = '700 ' + fs + 'px "Noto Serif SC","Songti SC",serif';
      c.textAlign = 'left'; c.textBaseline = 'middle';
      const ty = H - PAD * .42;
      const nm = bd.name || '';
      c.fillStyle = light ? 'rgba(96,72,44,.62)' : 'rgba(226,206,166,.56)';
      c.fillText(nm, PAD * .9, ty);
      if (bd.seal) {
        const sr = fs * .78, sx = PAD * .9 + c.measureText(nm).width + fs * .5;
        c.fillStyle = light ? 'rgba(158,40,44,.86)' : 'rgba(196,96,82,.82)';
        c.fillRect(sx, ty - sr, sr * 2, sr * 2);
        c.fillStyle = light ? 'rgba(255,248,236,.96)' : 'rgba(16,10,8,.94)';
        c.font = '700 ' + (fs * 1.05) + 'px "Noto Serif SC",serif';
        c.textAlign = 'center';
        c.fillText(bd.seal, sx + sr, ty + 1);
      }
      c.restore();
    }
  }

  /* ---------- 剧本专属棋盘纹样 ---------- */
  /* 地形格位：低透明色块 + 篆字水印，不压子 */
  function paintTerr(c, S) {
    let zs = [];
    if (G.mode === 'stage' && G.stage && G.stage.zones) zs = G.stage.zones;
    else {
      const bid = G.terrBoard || (G.stage && G.stage.id) || '';
      const bd = BOARD_BY_ID[bid];
      if (bd) zs = zonesOf(bid);
    }
    if (!zs.length) return;
    const r = CELL * .455;
    const colOf = k => (typeof ZONE2 !== 'undefined' && ZONE2[k]) || TERR[k] || ZONE2[6];
    c.save();
    zs.forEach(function (z) {
      const T = colOf(z.k); if (!T) return;
      const big = (z.k === 6 || z.k === 8) && (z.c || []).length > 6;   // 大片要地（城／空地／草原）只铺底色
      (z.c || []).forEach(function (p) {
        const x = gx(p[0]), y = gy(p[1]);
        if (big) {
          c.fillStyle = T.col;
          c.fillRect(x - CELL * .5, y - CELL * .5, CELL, CELL);
          if (z.k === 8) {                     // 城垣：砖缝，别让人看成「没效果」的底色
            c.save();
            c.globalAlpha = .38;
            c.strokeStyle = T.ink; c.lineWidth = Math.max(1, CELL * .022);
            c.strokeRect(x - CELL * .47, y - CELL * .47, CELL * .94, CELL * .94);
            c.beginPath();
            c.moveTo(x - CELL * .42, y); c.lineTo(x + CELL * .42, y);
            c.moveTo(x, y - CELL * .47); c.lineTo(x, y);
            c.moveTo(x, y); c.lineTo(x, y + CELL * .47);
            c.stroke();
            c.restore();
          }
          return;
        }
        c.beginPath();
        if (c.roundRect) c.roundRect(x - r, y - r, r * 2, r * 2, CELL * .14);
        else c.rect(x - r, y - r, r * 2, r * 2);
        c.fillStyle = T.col; c.fill();
        if (z.k === 6 || z.k === 8) { c.setLineDash([CELL * .12, CELL * .1]); }
        c.strokeStyle = T.ink; c.lineWidth = Math.max(1, CELL * .024); c.stroke();
        if (z.k === 6 || z.k === 8) { c.setLineDash([]); }
      });
      if (z.k !== 6 && (z.c || []).length) {
        const mc = z.c[Math.floor(z.c.length / 2)];
        c.save();
        c.globalAlpha = .5;
        c.font = '700 ' + Math.round(CELL * .56) + 'px "Noto Serif SC","Songti SC",serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = T.ink;
        c.fillText(T.g, gx(mc[0]), gy(mc[1]) + 1);
        c.restore();
      }
    });
    c.restore();
  }

  function paintStagePat(c, bd, S) {
    const light = S.pc === 'ivory';
    const ink = light ? 'rgba(52,38,20,.42)' : 'rgba(232,210,164,.38)';
    const ink2 = light ? 'rgba(52,38,20,.24)' : 'rgba(232,210,164,.22)';
    c.save();
    const x0 = PAD * .55, y0 = PAD * .55, w = W - PAD * 1.1, h = H - PAD * 1.1;
    if (bd.pat === 'plank') {
      // 栈道：一排排木栈板 + 立柱
      c.strokeStyle = ink; c.lineWidth = Math.max(1, CELL * .03);
      for (let i = 0; i < 13; i++) {
        const y = y0 + h * (i + .5) / 13;
        c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + w, y); c.stroke();
      }
      c.strokeStyle = ink2; c.lineWidth = Math.max(1, CELL * .018);
      for (let i = 0; i <= 13; i++) {
        const y = y0 + h * i / 13;
        for (let k = 0; k < 9; k++) {
          const x = x0 + w * (k + .5) / 9;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + h / 13 * .8); c.stroke();
        }
      }
      // 两侧悬空阴影
      c.fillStyle = light ? 'rgba(60,46,26,.10)' : 'rgba(0,0,0,.28)';
      c.fillRect(x0, y0, w, h * .035); c.fillRect(x0, y0 + h * .965, w, h * .035);
    } else if (bd.pat === 'tunnel') {
      // 甬道：两道土墙夹一条中道
      c.fillStyle = light ? 'rgba(58,42,22,.13)' : 'rgba(0,0,0,.3)';
      c.fillRect(x0, y0, w * .17, h); c.fillRect(x0 + w * .83, y0, w * .17, h);
      c.strokeStyle = ink; c.lineWidth = Math.max(1, CELL * .032);
      for (let i = 0; i <= 20; i++) {
        const y = y0 + h * i / 20;
        c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + w * .17, y); c.moveTo(x0 + w * .83, y); c.lineTo(x0 + w, y); c.stroke();
      }
      c.strokeStyle = ink2; c.lineWidth = Math.max(1, CELL * .02);
      c.beginPath(); c.moveTo(x0 + w * .5, y0); c.lineTo(x0 + w * .5, y0 + h); c.stroke();
    } else if (bd.pat === 'cliff') {
      // 山壁：裂纹与层岩
      c.strokeStyle = ink2; c.lineWidth = Math.max(1, CELL * .02);
      for (let i = 0; i < 16; i++) {
        const sx = x0 + (i * 137 % 100) / 100 * w, sy = y0 + (i * 71 % 100) / 100 * h;
        c.beginPath(); c.moveTo(sx, sy);
        for (let k = 1; k <= 4; k++) c.lineTo(sx + (k % 2 ? 1 : -1) * CELL * .3 * k * .6, sy + CELL * .28 * k);
        c.stroke();
      }
      c.strokeStyle = ink; c.lineWidth = Math.max(1, CELL * .026);
      for (let i = 0; i < 5; i++) {
        const y = y0 + h * (i + .5) / 5;
        c.beginPath();
        for (let k = 0; k <= 12; k++) {
          const x = x0 + w * k / 12, yy = y + Math.sin(k * 1.7 + i) * CELL * .18;
          k ? c.lineTo(x, yy) : c.moveTo(x, yy);
        }
        c.stroke();
      }
    } else if (bd.pat === 'grass') {
      // 荒原：枯草与碎石
      c.strokeStyle = ink2; c.lineWidth = Math.max(1, CELL * .017);
      for (let i = 0; i < 150; i++) {
        const sx = x0 + ((i * 733) % 1000) / 1000 * w, sy = y0 + ((i * 389) % 1000) / 1000 * h;
        const len = CELL * (.10 + ((i % 5) * .03));
        c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + CELL * .04, sy - len); c.stroke();
      }
      c.fillStyle = ink2;
      for (let i = 0; i < 26; i++) {
        const sx = x0 + ((i * 211) % 1000) / 1000 * w, sy = y0 + ((i * 617) % 1000) / 1000 * h;
        c.beginPath(); c.ellipse(sx, sy, CELL * .07, CELL * .045, i, 0, 7); c.fill();
      }
    } else if (bd.pat === 'water') {
      // 河泽：水波
      c.strokeStyle = ink2; c.lineWidth = Math.max(1, CELL * .019);
      for (let i = 0; i < 12; i++) {
        const y = y0 + h * (i + .5) / 12;
        c.beginPath();
        for (let k = 0; k <= 24; k++) {
          const x = x0 + w * k / 24, yy = y + Math.sin(k * .9 + i * 1.3) * CELL * .11;
          k ? c.lineTo(x, yy) : c.moveTo(x, yy);
        }
        c.stroke();
      }
    } else if (bd.pat === 'wall') {
      // 城垒：砖缝
      c.strokeStyle = ink; c.lineWidth = Math.max(1, CELL * .022);
      const rows = 10;
      for (let r = 0; r <= rows; r++) {
        const y = y0 + h * r / rows;
        c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + w, y); c.stroke();
        c.strokeStyle = ink2;
        for (let k = 0; k < 9; k++) {
          const x = x0 + w * (k + (r % 2 ? .5 : 0)) / 9;
          if (x > x0 && x < x0 + w) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + h / rows); c.stroke(); }
        }
        c.strokeStyle = ink;
      }
    } else if (bd.pat === 'granary') {
      // 粮仓：仓廪圆纹与麻袋
      c.strokeStyle = ink2; c.lineWidth = Math.max(1, CELL * .02);
      for (let i = 0; i < 30; i++) {
        const sx = x0 + ((i * 449) % 1000) / 1000 * w, sy = y0 + ((i * 827) % 1000) / 1000 * h;
        c.beginPath(); c.arc(sx, sy, CELL * .11, 0, 7); c.stroke();
      }
      c.strokeStyle = ink;
      for (let i = 0; i < 4; i++) {
        const y = y0 + h * (i + .5) / 4;
        c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + w, y); c.stroke();
      }
    } else if (bd.pat === 'tent') {
      // 军帐：帐幔斜纹与烛光
      c.strokeStyle = ink2; c.lineWidth = Math.max(1, CELL * .02);
      for (let i = -6; i < 22; i++) {
        c.beginPath(); c.moveTo(x0 + w * i / 12, y0); c.lineTo(x0 + w * (i - 5) / 12, y0 + h); c.stroke();
      }
      c.strokeStyle = ink; c.lineWidth = Math.max(1, CELL * .03);
      c.strokeRect(x0, y0, w, h);
    } else if (bd.pat === 'snow') {
      // 雪原：积雪块与风痕
      c.fillStyle = light ? 'rgba(255,255,255,.5)' : 'rgba(224,238,250,.10)';
      for (let i = 0; i < 40; i++) {
        const sx = x0 + ((i * 137) % 1000) / 1000 * w, sy = y0 + ((i * 911) % 1000) / 1000 * h;
        c.beginPath(); c.ellipse(sx, sy, CELL * .2, CELL * .08, i, 0, 7); c.fill();
      }
      c.strokeStyle = ink2; c.lineWidth = Math.max(1, CELL * .018);
      for (let i = 0; i < 10; i++) {
        const y = y0 + h * (i + .5) / 10;
        c.beginPath();
        for (let k = 0; k <= 16; k++) {
          const x = x0 + w * k / 16, yy = y + Math.sin(k * 1.2 + i) * CELL * .07;
          k ? c.lineTo(x, yy) : c.moveTo(x, yy);
        }
        c.stroke();
      }
    }
    c.restore();
  }

  // 统一外框：古铜包边
  function paintFrame(c, S) {    c.save();
    const m = CELL * .18;
    c.strokeStyle = S.frame;
    c.lineWidth = Math.max(1.4, CELL * .05);
    c.strokeRect(m, m, W - m * 2, H - m * 2);
    c.strokeStyle = 'rgba(0,0,0,' + (S.pc === 'ivory' ? .18 : .35) + ')';
    c.lineWidth = Math.max(1, CELL * .022);
    c.strokeRect(m + CELL * .12, m + CELL * .12, W - (m + CELL * .12) * 2, H - (m + CELL * .12) * 2);
    c.restore();
  }

  /* 立体棋盘：整块木板受光、四边倒角、下方落影（纯观感） */
  function paintPlate3D(c, S) {
    const light = S.pc === 'ivory';
    // 单侧光源：左上受光、右下转暗，把整块板从背景里「抬」起来
    const l = c.createLinearGradient(0, 0, W * .6, H);
    l.addColorStop(0, 'rgba(255,246,220,' + (light ? .13 : .09) + ')');
    l.addColorStop(.42, 'rgba(255,240,208,0)');
    l.addColorStop(1, 'rgba(16,8,2,' + (light ? .1 : .18) + ')');
    c.fillStyle = l; c.fillRect(0, 0, W, H);

    // 板面内阴影：四边向内渐暗，像嵌在厚木框里的盘面
    const e = Math.max(4, CELL * .34);
    const mk = (x0, y0, x1, y1, a) => {
      const g = c.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(0,0,0,' + a + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      return g;
    };
    const aTop = light ? .14 : .22, aSide = light ? .16 : .26, aBot = light ? .2 : .32;
    c.fillStyle = mk(0, 0, 0, e, aTop);      c.fillRect(0, 0, W, e);
    c.fillStyle = mk(0, H, 0, H - e, aBot);  c.fillRect(0, H - e, W, e);
    c.fillStyle = mk(0, 0, e, 0, aSide);     c.fillRect(0, 0, e, H);
    c.fillStyle = mk(W, 0, W - e, 0, aSide); c.fillRect(W - e, 0, e, H);

    // 倒角反光：左上一道细亮边，右下压一道暗边
    c.save();
    c.lineWidth = Math.max(1, CELL * .045);
    c.strokeStyle = 'rgba(255,248,226,' + (light ? .5 : .3) + ')';
    c.beginPath(); c.moveTo(0, 1); c.lineTo(W, 1); c.stroke();
    c.beginPath(); c.moveTo(1, 0); c.lineTo(1, H); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,' + (light ? .22 : .4) + ')';
    c.beginPath(); c.moveTo(0, H - 1); c.lineTo(W, H - 1); c.stroke();
    c.beginPath(); c.moveTo(W - 1, 0); c.lineTo(W - 1, H); c.stroke();
    c.restore();
  }

  function paintEarth(c) {
    c.save();
    // 夯土层横纹
    for (let i = 0; i < 26; i++) {
      const y = (i + .5) * H / 26 + Math.sin(i * 1.7) * CELL * .04;
      c.beginPath();
      c.moveTo(0, y); c.lineTo(W, y);
      c.strokeStyle = i % 3 ? 'rgba(38,24,10,.055)' : 'rgba(255,232,190,.07)';
      c.lineWidth = i % 3 ? 1 : CELL * .05;
      c.stroke();
    }
    // 土墙裂痕
    for (let i = 0; i < 34; i++) {
      let px = Math.random() * W, py = Math.random() * H;
      c.beginPath(); c.moveTo(px, py);
      for (let k = 0; k < 4; k++) {
        px += (Math.random() - .5) * CELL * .5; py += (Math.random() - .2) * CELL * .45;
        c.lineTo(px, py);
      }
      c.strokeStyle = 'rgba(26,16,6,.16)'; c.lineWidth = Math.random() * 1.2 + .3; c.stroke();
    }
    // 木栅栏（上下边）
    for (const yy of [CELL * .5, H - CELL * .5]) {
      c.strokeStyle = 'rgba(40,26,12,.16)'; c.lineWidth = Math.max(1, CELL * .03);
      for (let x = CELL * .4; x < W - CELL * .3; x += CELL * .42) {
        c.beginPath(); c.moveTo(x, yy - CELL * .26); c.lineTo(x, yy + CELL * .26); c.stroke();
      }
      c.beginPath(); c.moveTo(CELL * .3, yy); c.lineTo(W - CELL * .3, yy); c.stroke();
    }
    // 壕沟（河界）
    const y0 = gy(4), y1 = gy(5);
    const gg = c.createLinearGradient(0, y0, 0, y1);
    gg.addColorStop(0, 'rgba(48,32,14,.16)');
    gg.addColorStop(.5, 'rgba(34,22,10,.30)');
    gg.addColorStop(1, 'rgba(48,32,14,.16)');
    c.fillStyle = gg; c.fillRect(0, y0, W, y1 - y0);
    c.strokeStyle = 'rgba(30,18,6,.28)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(0, y0 + 1); c.lineTo(W, y0 + 1);
    c.moveTo(0, y1 - 1); c.lineTo(W, y1 - 1); c.stroke();
    // 残旗（河界两侧）
    const flag = (fx, fy, col, dir) => {
      c.strokeStyle = 'rgba(30,20,10,.5)'; c.lineWidth = Math.max(1, CELL * .035);
      c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx, fy - CELL * .62); c.stroke();
      c.beginPath();
      c.moveTo(fx, fy - CELL * .62);
      c.lineTo(fx + dir * CELL * .4, fy - CELL * .52);
      c.lineTo(fx + dir * CELL * .36, fy - CELL * .44);
      c.lineTo(fx + dir * CELL * .4, fy - CELL * .34);
      c.lineTo(fx, fy - CELL * .34);
      c.closePath();
      c.fillStyle = col; c.fill();
    };
    flag(gx(1.1), (y0 + y1) / 2 + CELL * .2, 'rgba(150,44,40,.4)', 1);
    flag(gx(7.0), (y0 + y1) / 2 + CELL * .2, 'rgba(46,44,58,.42)', 1);
    // 营寨 / 投石机小图标（四角）
    for (const [px, py] of [[.06, .94], [.94, .06]]) {
      const x = px * W, y = py * H;
      c.strokeStyle = 'rgba(34,22,10,.4)'; c.lineWidth = Math.max(1, CELL * .028);
      c.beginPath();
      c.moveTo(x - CELL * .3, y); c.lineTo(x - CELL * .3, y - CELL * .28);
      c.lineTo(x, y - CELL * .46); c.lineTo(x + CELL * .3, y - CELL * .28);
      c.lineTo(x + CELL * .3, y); c.stroke();
      c.beginPath(); c.moveTo(x, y - CELL * .06); c.lineTo(x, y - CELL * .3); c.stroke();
    }
    c.restore();
  }

  // 垓下荒原：枯草草痕、碎石、枯水河道、断矛残旗
  function paintWaste(c) {
    c.save();
    // 杂乱草痕
    for (let i = 0; i < 220; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      const hh = CELL * (.1 + Math.random() * .26);
      c.beginPath(); c.moveTo(x, y);
      c.quadraticCurveTo(x + (Math.random() - .5) * CELL * .2, y - hh * .6,
        x + (Math.random() - .5) * CELL * .42, y - hh);
      c.strokeStyle = Math.random() > .5 ? 'rgba(96,92,64,.22)' : 'rgba(70,66,48,.16)';
      c.lineWidth = Math.random() * .9 + .3;
      c.stroke();
    }
    // 碎石
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * W, y = Math.random() * H, r = Math.random() * CELL * .05 + 1;
      c.beginPath(); c.ellipse(x, y, r, r * .7, Math.random() * 3, 0, 7);
      c.fillStyle = Math.random() > .5 ? 'rgba(52,50,44,.2)' : 'rgba(178,176,158,.16)';
      c.fill();
    }
    // 枯水河道
    const y0 = gy(4), y1 = gy(5);
    c.fillStyle = 'rgba(44,48,44,.12)'; c.fillRect(0, y0, W, y1 - y0);
    for (let k = 0; k < 3; k++) {
      const yy = y0 + (y1 - y0) * (.3 + k * .2);
      c.beginPath();
      for (let x = 0; x <= W; x += CELL * .3) {
        const yv = yy + Math.sin(x / (CELL * .8) + k * 1.4) * CELL * .05;
        x === 0 ? c.moveTo(x, yv) : c.lineTo(x, yv);
      }
      c.strokeStyle = 'rgba(120,132,124,.2)'; c.lineWidth = 1.2; c.stroke();
    }
    // 折断的矛戈
    for (let i = 0; i < 7; i++) {
      const x = CELL * (.8 + Math.random() * 7.4);
      const y = (i % 2 ? y0 : y1) + (Math.random() - .5) * CELL * .35;
      const len = CELL * (.35 + Math.random() * .3);
      c.save(); c.translate(x, y); c.rotate((Math.random() - .5) * 1.5);
      c.strokeStyle = 'rgba(56,50,40,.42)'; c.lineWidth = Math.max(1, CELL * .03);
      c.beginPath(); c.moveTo(0, 0); c.lineTo(len, 0); c.stroke();
      c.beginPath(); c.moveTo(len, -CELL * .05); c.lineTo(len + CELL * .12, 0); c.lineTo(len, CELL * .05); c.fillStyle = 'rgba(56,50,40,.4)'; c.fill();
      c.restore();
    }
    // 篝火余烬（左下）
    const ex = CELL * 1.0, ey = H - CELL * .9;
    const rg2 = c.createRadialGradient(ex, ey, 1, ex, ey, CELL * 1.3);
    rg2.addColorStop(0, 'rgba(206,110,54,.18)');
    rg2.addColorStop(.5, 'rgba(160,80,40,.07)');
    rg2.addColorStop(1, 'rgba(160,80,40,0)');
    c.fillStyle = rg2; c.beginPath(); c.arc(ex, ey, CELL * 1.3, 0, 7); c.fill();
    c.restore();
  }

  // 广武山：层叠山脊、岩壁裂纹、深涧
  function paintMountain(c) {
    c.save();
    // 远山（只压在上下两端，中间留白保证棋子辨识）
    for (let L = 0; L < 3; L++) {
      const up = L % 2 === 0;
      const yb = up ? H * (.1 + L * .045) : H * (.94 - L * .03);
      const amp = H * (.035 + L * .012);
      c.beginPath();
      c.moveTo(-10, up ? yb + amp : yb - amp);
      for (let x = 0; x <= W + 10; x += W / 6) {
        c.quadraticCurveTo(x + W / 12, up ? yb - amp * (1 + Math.sin(x * .9 + L) * .4) : yb + amp * (1 + Math.sin(x * .9 + L) * .4), x + W / 6, up ? yb + amp * .4 : yb - amp * .4);
      }
      if (up) { c.lineTo(W + 10, 0); c.lineTo(-10, 0); }
      else { c.lineTo(W + 10, H); c.lineTo(-10, H); }
      c.closePath();
      c.fillStyle = 'rgba(14,28,34,' + (.06 + L * .02) + ')';
      c.fill();
      c.strokeStyle = 'rgba(208,236,240,' + (.1 - L * .02) + ')';
      c.lineWidth = 1; c.stroke();
    }
    // 岩壁裂纹
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      let px = x, py = y;
      c.beginPath(); c.moveTo(px, py);
      const n = 3 + (Math.random() * 3 | 0);
      for (let k = 0; k < n; k++) {
        px += (Math.random() - .5) * CELL * .7; py += (Math.random() - .35) * CELL * .6;
        c.lineTo(px, py);
      }
      c.strokeStyle = Math.random() > .55 ? 'rgba(10,20,26,.16)' : 'rgba(216,240,244,.075)';
      c.lineWidth = Math.random() * 1.2 + .4;
      c.stroke();
    }
    // 深涧（河界）：中间深、两侧有岩脊高光
    const y0 = gy(4), y1 = gy(5);
    const gg = c.createLinearGradient(0, y0, 0, y1);
    gg.addColorStop(0, 'rgba(8,18,24,.10)');
    gg.addColorStop(.32, 'rgba(6,14,20,.30)');
    gg.addColorStop(.68, 'rgba(6,14,20,.30)');
    gg.addColorStop(1, 'rgba(8,18,24,.10)');
    c.fillStyle = gg; c.fillRect(0, y0, W, y1 - y0);
    c.strokeStyle = 'rgba(214,238,242,.22)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(0, y0 + 1); c.lineTo(W, y0 + 1);
    c.moveTo(0, y1 - 1); c.lineTo(W, y1 - 1); c.stroke();
    // 石粒
    for (let i = 0; i < 180; i++) {
      c.beginPath();
      c.arc(Math.random() * W, Math.random() * H, Math.random() * 1.4 + .3, 0, 7);
      c.fillStyle = Math.random() > .5 ? 'rgba(8,16,22,.1)' : 'rgba(214,238,242,.06)';
      c.fill();
    }
    c.restore();
  }

  // 函谷古关：石鼓铭文、关门隘口、铜戈浮雕
  function paintPass(c) {
    c.save();
    // 石刻横纹（夯石层）
    for (let i = 0; i < 16; i++) {
      const y = (i + .5) * H / 16;
      c.beginPath(); c.moveTo(0, y); c.lineTo(W, y);
      c.strokeStyle = i % 2 ? 'rgba(14,8,2,.16)' : 'rgba(226,182,110,.05)';
      c.lineWidth = i % 2 ? CELL * .08 : CELL * .03;
      c.stroke();
    }
    // 石鼓铭文（篆意小字块）
    for (let r0 = 0; r0 < 7; r0++) for (let k = 0; k < 9; k++) {
      if (Math.random() > .42) continue;
      const x = CELL * (.9 + k * .92) + Math.random() * CELL * .2;
      const y = CELL * (1.1 + r0 * 1.24);
      c.save();
      c.translate(x, y); c.rotate((Math.random() - .5) * .18);
      c.strokeStyle = 'rgba(232,192,124,.11)';
      c.lineWidth = 1;
      const sz = CELL * (.1 + Math.random() * .07);
      c.strokeRect(-sz, -sz, sz * 2, sz * 2);
      c.beginPath(); c.moveTo(-sz * .7, 0); c.lineTo(sz * .7, 0); c.stroke();
      c.beginPath(); c.moveTo(0, -sz * .8); c.lineTo(0, sz * .8); c.stroke();
      c.restore();
    }
    // 关门隘口（河界中央）
    const y0 = gy(4), y1 = gy(5), cxm = gx(4);
    c.fillStyle = 'rgba(10,6,2,.32)';
    c.beginPath();
    c.moveTo(cxm - CELL * 1.35, y1); c.lineTo(cxm - CELL * 1.35, y0 + CELL * .12);
    c.quadraticCurveTo(cxm, y0 - CELL * .38, cxm + CELL * 1.35, y0 + CELL * .12);
    c.lineTo(cxm + CELL * 1.35, y1); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(228,186,116,.16)'; c.lineWidth = Math.max(1, CELL * .03); c.stroke();
    // 铜戈浮雕（四角）
    for (const [px, py] of [[.055, .055], [.945, .055], [.055, .945], [.945, .945]]) {
      const x = px * W, y = py * H;
      c.save(); c.translate(x, y); c.rotate(px < .5 ? -.7 : .7);
      c.strokeStyle = 'rgba(232,192,124,.13)'; c.lineWidth = Math.max(1, CELL * .035);
      c.beginPath(); c.moveTo(0, CELL * .42); c.lineTo(0, -CELL * .3); c.stroke();
      c.beginPath(); c.moveTo(0, -CELL * .3); c.lineTo(CELL * .26, -CELL * .12); c.lineTo(0, -CELL * .04); c.closePath();
      c.fillStyle = 'rgba(232,192,124,.10)'; c.fill();
      c.restore();
    }
    c.restore();
  }

  // 泗水轻舟：淡墨山水、水波、小舟芦苇
  function paintWater(c) {
    c.save();
    // 淡墨晕染
    for (let i = 0; i < 10; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      const rg = c.createRadialGradient(x, y, 2, x, y, CELL * (1.4 + Math.random() * 2));
      rg.addColorStop(0, 'rgba(120,120,110,.05)');
      rg.addColorStop(1, 'rgba(120,120,110,0)');
      c.fillStyle = rg; c.beginPath(); c.arc(x, y, CELL * 3.2, 0, 7); c.fill();
    }
    // 远山
    c.beginPath(); c.moveTo(0, H * .2);
    for (let x = 0; x <= W; x += W / 6) {
      c.quadraticCurveTo(x + W / 12, H * (.12 + Math.random() * .05), x + W / 6, H * .2);
    }
    c.strokeStyle = 'rgba(78,88,86,.3)'; c.lineWidth = 1.4; c.stroke();
    // 河界水波
    const y0 = gy(4), y1 = gy(5), rh = y1 - y0;
    for (const frac of [.16, .30, .72, .86]) {
      const yy = y0 + rh * frac;
      c.beginPath();
      for (let x = 0; x <= W; x += CELL * .4) {
        c.moveTo(x, yy + Math.sin(x / (CELL * .5) + frac * 9) * CELL * .04);
        c.lineTo(x + CELL * .24, yy + Math.sin((x + CELL * .24) / (CELL * .5) + frac * 9) * CELL * .04);
      }
      c.strokeStyle = 'rgba(62,92,104,.34)'; c.lineWidth = 1.1; c.stroke();
    }
    // 小舟剪影
    const bx = gx(6.4), by = (gy(4) + gy(5)) / 2 + CELL * .06;
    c.beginPath();
    c.moveTo(bx - CELL * .42, by);
    c.quadraticCurveTo(bx, by + CELL * .24, bx + CELL * .42, by);
    c.closePath();
    c.fillStyle = 'rgba(42,52,58,.62)'; c.fill();
    c.beginPath(); c.moveTo(bx - CELL * .1, by - CELL * .02); c.lineTo(bx + CELL * .06, by - CELL * .3);
    c.strokeStyle = 'rgba(42,52,58,.6)'; c.lineWidth = 1.5; c.stroke();
    // 芦苇（四角）
    for (const [px, py] of [[.05, .95], [.95, .95], [.06, .06], [.94, .06]]) {
      const x = px * W, y = py * H;
      for (let k = 0; k < 7; k++) {
        const bx2 = x + (Math.random() - .5) * CELL * .7, h = CELL * (.5 + Math.random() * .7);
        c.beginPath(); c.moveTo(bx2, y);
        c.quadraticCurveTo(bx2 + (Math.random() - .5) * CELL * .3, y - h * .6, bx2 + (Math.random() - .5) * CELL * .5, y - h);
        c.strokeStyle = 'rgba(84,92,74,.42)'; c.lineWidth = 1.1; c.stroke();
      }
    }
    c.restore();
  }

  // 军帐夜弈：帐幔、四角烛光、萤火河界
  function paintNight(c) {
    c.save();
    // 帐幔纹（顶部与两侧弧褶）
    for (let i = 0; i < 9; i++) {
      const x = (i + .5) * W / 9;
      c.beginPath();
      c.moveTo(x, 0);
      c.quadraticCurveTo(x + CELL * .5, CELL * 1.3, x - CELL * .1, CELL * 2.4);
      c.strokeStyle = 'rgba(120,140,190,.05)'; c.lineWidth = CELL * .16; c.stroke();
    }
    // 四角烛光
    for (const [px, py] of [[.07, .07], [.93, .07], [.07, .93], [.93, .93]]) {
      const x = px * W, y = py * H;
      const rg = c.createRadialGradient(x, y, 2, x, y, CELL * 3.1);
      rg.addColorStop(0, 'rgba(255,196,110,.20)');
      rg.addColorStop(.45, 'rgba(240,166,80,.07)');
      rg.addColorStop(1, 'rgba(240,166,80,0)');
      c.fillStyle = rg; c.beginPath(); c.arc(x, y, CELL * 3.1, 0, 7); c.fill();
      c.beginPath(); c.arc(x, y, CELL * .05, 0, 7);
      c.fillStyle = 'rgba(255,226,168,.75)'; c.fill();
    }
    // 萤火河界
    const y0 = gy(4), y1 = gy(5);
    const gg = c.createLinearGradient(0, y0, 0, y1);
    gg.addColorStop(0, 'rgba(90,220,196,0)');
    gg.addColorStop(.5, 'rgba(120,236,210,.10)');
    gg.addColorStop(1, 'rgba(90,220,196,0)');
    c.fillStyle = gg; c.fillRect(0, y0, W, y1 - y0);
    for (let k = 0; k < 42; k++) {
      const x = Math.random() * W, y = y0 + Math.random() * (y1 - y0);
      c.beginPath(); c.arc(x, y, Math.random() * 1.5 + .5, 0, 7);
      c.fillStyle = 'rgba(170,255,226,' + (.12 + Math.random() * .25) + ')'; c.fill();
    }
    // 星屑
    for (let i = 0; i < 120; i++) {
      c.beginPath();
      c.arc(Math.random() * W, Math.random() * H, Math.random() * 1.1 + .2, 0, 7);
      c.fillStyle = 'rgba(220,232,255,' + (.04 + Math.random() * .07) + ')';
      c.fill();
    }
    c.restore();
  }

  function drawTable() {
    // 事件联动：楚歌四起自动暂切「垓下荒原」，事件结束自动还原
    const evNow = E.evActive(G.st);
    const wantEv = evNow && evNow.id === 'chuge' ? 'gaixia' : null;
    if (wantEv !== G.evSkin) { G.evSkin = wantEv; tableCache = null; }
    const S = skin();
    const bdKey = stageBd() ? ('S' + G.stage.id + (G.stage.bd.pat || ''))
      : (S.pat ? ('K' + (S.stage || G.skin) + S.pat) : '') + '|T' + (terrActive() ? G.terrBoard : '');
    const key = Math.round(W) + 'x' + Math.round(H) + '@' + DPR + '#' + (G.evSkin || G.skin) + bdKey + (G.p3d ? '|3d' : '|2d');
    if (!tableCache || tableKey !== key) {
      const oc = document.createElement('canvas');
      oc.width = Math.round(W * DPR); oc.height = Math.round(H * DPR);
      const c2 = oc.getContext('2d');
      c2.setTransform(DPR, 0, 0, DPR, 0, 0);
      paintTable(c2);
      tableCache = oc; tableKey = key;
    }
    ctx.drawImage(tableCache, 0, 0, W, H);

    const t = (performance.now() / 1000) % 12 / 12;
    const x0 = -W * .5 + t * (W * 2);
    const g = ctx.createLinearGradient(x0, 0, x0 + W * .55, H);
    g.addColorStop(0, 'rgba(255,242,206,0)');
    g.addColorStop(.5, 'rgba(255,242,206,' + (S.pc === 'ivory' ? .05 : .07) + ')');
    g.addColorStop(1, 'rgba(255,242,206,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 事件联动：楚歌枯叶 / 大风沙尘 / 萧何粮光
    const evn = E.evActive(G.st);
    const id = evn ? evn.id : '';
    const now = performance.now();
    if (id === 'chuge') {
      ctx.save();
      for (let k = 0; k < 26; k++) {
        const seed = k * 37.13;
        const yy = ((now / 46 + seed * 41) % (H + 80)) - 40;
        const xx = (seed * 97 + Math.sin(now / 900 + k) * CELL * .9) % W;
        ctx.globalAlpha = .1 + .12 * Math.sin(now / 700 + k);
        ctx.fillStyle = k % 3 ? 'rgba(198,186,140,1)' : 'rgba(150,176,164,1)';
        ctx.beginPath();
        ctx.ellipse(xx < 0 ? xx + W : xx, yy, CELL * .06, CELL * .025, now / 1400 + k, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    }
    if (id === 'dafeng') {
      const gg = ctx.createLinearGradient(0, 0, W, H);
      gg.addColorStop(0, 'rgba(214,186,130,.16)');
      gg.addColorStop(.5, 'rgba(196,164,110,.10)');
      gg.addColorStop(1, 'rgba(206,176,120,.18)');
      ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H);
      ctx.save();
      for (let k = 0; k < 60; k++) {
        const xx = (now / 3.2 + k * 71) % W;
        const yy = (k * 53 + Math.sin(now / 500 + k) * 14) % H;
        ctx.fillStyle = 'rgba(238,214,166,' + (.05 + Math.random() * .07) + ')';
        ctx.fillRect(xx, yy, CELL * .18, 1.2);
      }
      ctx.restore();
    }
    if (id === 'xiaohe') {
      const band = (Math.sin(now / 620) * .5 + .5);
      const y0 = gy(4), y1 = gy(5);
      const rg2 = ctx.createLinearGradient(gx(0), 0, gx(8), 0);
      rg2.addColorStop(0, 'rgba(255,226,150,0)');
      rg2.addColorStop(Math.min(.95, .15 + band * .7), 'rgba(255,228,156,' + (.10 + band * .16) + ')');
      rg2.addColorStop(1, 'rgba(255,226,150,0)');
      ctx.fillStyle = rg2;
      ctx.fillRect(gx(0), y0, gx(8) - gx(0), y1 - y0);
    }
  }

  function drawGrid() {
    const S = skin();
    ctx.save();
    ctx.strokeStyle = S.line;
    ctx.lineWidth = Math.max(1, CELL * .017);
    ctx.lineCap = 'square';

    // 横线
    for (let y = 0; y <= 9; y++) {
      ctx.beginPath();
      ctx.moveTo(gx(0), gy(y)); ctx.lineTo(gx(8), gy(y)); ctx.stroke();
    }
    // 竖线（楚河汉界断开）
    for (let x = 0; x <= 8; x++) {
      if (x === 0 || x === 8) {
        ctx.beginPath(); ctx.moveTo(gx(x), gy(0)); ctx.lineTo(gx(x), gy(9)); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(gx(x), gy(0)); ctx.lineTo(gx(x), gy(4)); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(gx(x), gy(5)); ctx.lineTo(gx(x), gy(9)); ctx.stroke();
      }
    }
    // 外框加粗
    ctx.lineWidth = Math.max(1.6, CELL * .032);
    ctx.strokeStyle = S.strong;
    ctx.strokeRect(gx(0) - CELL * .12, gy(9) - CELL * .12, CELL * 8 + CELL * .24, CELL * 9 + CELL * .24);

    // 九宫斜线
    ctx.lineWidth = Math.max(1, CELL * .017);
    ctx.strokeStyle = S.line;
    const dia = (x1, y1, x2, y2) => {
      ctx.beginPath(); ctx.moveTo(gx(x1), gy(y1)); ctx.lineTo(gx(x2), gy(y2)); ctx.stroke();
    };
    dia(3, 0, 5, 2); dia(5, 0, 3, 2);
    dia(3, 9, 5, 7); dia(5, 9, 3, 7);

    // 兵炮位记号
    ctx.lineWidth = Math.max(1, CELL * .014);
    ctx.strokeStyle = S.mark;
    for (const [mx, my] of MARKS) {
      const cx = gx(mx), cy = gy(my), d = CELL * .13, L = CELL * .13;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        if (mx === 0 && sx < 0) continue;
        if (mx === 8 && sx > 0) continue;
        ctx.beginPath();
        ctx.moveTo(cx + sx * d, cy + sy * (d + L));
        ctx.lineTo(cx + sx * d, cy + sy * d);
        ctx.lineTo(cx + sx * (d + L), cy + sy * d);
        ctx.stroke();
      }
    }

    // 楚河汉界
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = S.rt || S.river;
    ctx.font = '600 ' + (CELL * .56) + 'px "Ma Shan Zheng","STKaiti",serif';
    const mid = (gy(4) + gy(5)) / 2;
    const chars = ['楚', '河'];
    chars.forEach((ch, k) => ctx.fillText(ch, gx(1.55) + k * CELL * 1.0, mid));
    const chars2 = ['汉', '界'];
    chars2.forEach((ch, k) => ctx.fillText(ch, gx(6.9) + k * CELL * 1.0, mid));
    ctx.restore();
  }

  function drawPieceAt(cx, cy, p, opt) {
    opt = opt || {};
    const isBk = p.c === 'b' && p.t === 'K';
    const r = CELL * (G.p3d ? .405 : .425) * (opt.scale || 1) * (isBk ? 1.17 : 1);
    const alpha = opt.alpha == null ? 1 : opt.alpha;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy - (opt.lift || 0));

    // 悬停光晕
    if (opt.hover) {
      const t = performance.now() / 420;
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, r * (1.16 + Math.sin(t) * .03), 0, 7);
      ctx.strokeStyle = 'rgba(255,236,180,' + (.3 + Math.sin(t) * .12) + ')';
      ctx.lineWidth = r * .07;
      ctx.shadowColor = 'rgba(255,220,140,.8)'; ctx.shadowBlur = r * .5;
      ctx.stroke();
      ctx.restore();
    }

    // 立体（3D）：棋子有厚度，先落一层侧壁与投影
    const TH = G.p3d ? r * .52 : 0;

    // 阴影
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,' + (G.p3d ? .6 : .34) + ')';
    ctx.shadowBlur = r * (G.p3d ? .56 : .2);
    ctx.shadowOffsetY = r * (G.p3d ? .3 : .05);
    ctx.beginPath(); ctx.ellipse(0, TH * .92, r * .99, r * (G.p3d ? .96 : 1), 0, 0, 7);
    ctx.fillStyle = skin().pc === 'ivory' ? '#c8b28a' : '#1a1c24';
    ctx.fill();
    ctx.restore();

    // 招贤之师：复生子带淡淡金晕
    if (p.reborn) {
      const t = performance.now() / 780;
      const gg = ctx.createRadialGradient(0, 0, r * .8, 0, 0, r * (1.5 + Math.sin(t) * .07));
      gg.addColorStop(0, 'rgba(255,226,150,.34)');
      gg.addColorStop(.45, 'rgba(255,208,120,.16)');
      gg.addColorStop(1, 'rgba(255,200,110,0)');
      ctx.beginPath(); ctx.arc(0, 0, r * 1.62, 0, 7);
      ctx.fillStyle = gg; ctx.fill();
    }

    // 盘面（随皮肤配色：暗盘为暖朱红发光 / 墨黑暗红描边）
    const PL = pal();
    let fpk = (p.t === 'V') ? null : facPiecePal(p.c);
    if (p.t === 'V' && G.mode === 'stage' && typeof FACTION_COL !== 'undefined') {
      const own = G.st && G.st.v ? G.st.v.owner : null;
      const fc = FACTION_COL[own ? (facNameOf(own)) : '诸侯'];
      if (fc) fpk = {
        g0: shade(fc.m, .3), g1: fc.m, g2: shade(fc.m, -.3),
        rim: mix(fc.i, fc.m, .3), rim2: rgbaHex(fc.i, .55),
        ink: facInk(fc.i, fc.m), glow: rgbaHex(fc.m, .3)
      };
    }
    const pk = fpk || (p.c === 'r' ? PL.r : (p.t === 'V' ? PL.v : PL.b));
    if (pk.glow) {
      const t0 = performance.now() / 700;
      const gg0 = ctx.createRadialGradient(0, 0, r * .82, 0, 0, r * (1.42 + Math.sin(t0) * .05));
      gg0.addColorStop(0, pk.glow.replace(/[\d.]+\)$/, '.26)'));
      gg0.addColorStop(.55, pk.glow.replace(/[\d.]+\)$/, '.14)'));
      gg0.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath(); ctx.arc(0, 0, r * 1.5, 0, 7);
      ctx.fillStyle = gg0; ctx.fill();
    }
    // 木材质：底子按势力色的明暗选木种——深色走乌木、浅色走枫木，字色按对比度兜底
    const dk = skin().pc === 'dark';
    const L0 = lum(pk.g1);
    const darkWood = L0 < .3;
    const wA = darkWood ? '#a97748' : '#f0d3a4',
          wB = darkWood ? '#6e4326' : '#d7a86c',
          wC = darkWood ? '#331d0e' : '#9c6b36';
    const mixK = darkWood ? (dk ? .34 : .52) : (dk ? .22 : .18);
    const wo = {
      g0: mix(darkWood ? shade(pk.g1, -.06) : pk.g0, darkWood ? wB : wA, mixK),
      g1: mix(pk.g1, wB, mixK),
      g2: mix(pk.g2, wC, darkWood ? mixK + .1 : mixK + .04),
      side: darkWood ? '#2b1a0c' : (dk ? '#4a3016' : '#8a5f31'),
      side2: darkWood ? '#0f0804' : (dk ? '#1d1207' : '#57391a')
    };
    // 侧壁与盘面同色系（避免出现一圈「黑饼」）
    wo.side = shade(wo.g1, -.14);
    wo.side2 = shade(wo.g2, -.2);
    // 字色：默认取势力墨色，与木底对比不足时改浅刻米白／深刻焦墨
    const inkCol = (p.t === 'V') ? pk.ink
      : (contrastOf(pk.ink, wo.g1) >= 2.9 ? pk.ink : (lum(wo.g1) > .42 ? '#3a1e10' : '#fff4df'));
    // 侧壁（厚度）
    if (TH) {
      const sgd = ctx.createLinearGradient(0, 0, 0, TH + r * .5);
      sgd.addColorStop(0, shade(wo.side, .10));
      sgd.addColorStop(.45, wo.side);
      sgd.addColorStop(1, wo.side2);
      // 柱面：上下同宽的两条竖边 + 下半椭圆
      ctx.beginPath();
      ctx.moveTo(-r, 0); ctx.lineTo(-r, TH);
      ctx.ellipse(0, TH, r, r, 0, Math.PI, 0, true);
      ctx.lineTo(r, 0);
      ctx.closePath();
      ctx.fillStyle = sgd; ctx.fill();
      // 底沿一道暗线，强化「落地」
      ctx.beginPath(); ctx.ellipse(0, TH, r * .995, r * .995, 0, 0, Math.PI, false);
      ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = Math.max(.8, r * .05); ctx.stroke();
    }

    const grd = ctx.createRadialGradient(-r * .3, -r * .38, r * .1, 0, 0, r * 1.05);
    grd.addColorStop(0, wo.g0); grd.addColorStop(.55, wo.g1); grd.addColorStop(1, wo.g2);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7);
    ctx.fillStyle = grd; ctx.fill();

    /* —— 木纹：以棋子 id 为种子，短弧纹理，稳定不抖 —— */
    (function grain() {
      const seed = ((p.id || 1) * 2654435761) % 4096;
      const rr = k => (((seed * (k + 3) * 1103515245) % 1000) / 1000);
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, r * .9, 0, 7); ctx.clip();
      const n = 6;
      for (let k = 0; k < n; k++) {
        const base = -r * .82 + (k + rr(k) * .6) * (r * 1.64 / n);
        const amp = r * (.05 + rr(k + 9) * .09);
        const x0 = -r * (.55 + rr(k + 4) * .5), x1 = r * (.35 + rr(k + 7) * .6);
        ctx.beginPath();
        ctx.moveTo(x0, base);
        ctx.bezierCurveTo((x0 + x1) * .35, base - amp, (x0 + x1) * .7, base + amp, x1, base - amp * .3);
        ctx.strokeStyle = (k % 3 === 1) ? 'rgba(255,248,230,.10)' : 'rgba(60,34,12,.10)';
        ctx.lineWidth = Math.max(.5, r * (.013 + rr(k + 20) * .017));
        ctx.stroke();
      }
      ctx.restore();
    })();

    /* —— 木色薄罩：统一到木调，压掉漆面「塑料感」 —— */
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const washG = ctx.createRadialGradient(-r * .2, -r * .3, r * .1, 0, 0, r);
    washG.addColorStop(0, 'rgba(196,150,96,.10)');
    washG.addColorStop(.7, 'rgba(126,82,44,.16)');
    washG.addColorStop(1, 'rgba(66,38,16,.30)');
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = washG; ctx.fill();
    ctx.restore();

    /* —— 倒角高光与内影：让棋子像一片厚木 —— */
    ctx.save();
    const dsc = lum(wo.g1) < .3;                       // 深色木（乌木／玄漆）要收敛受光，否则会被照成土黄
    ctx.beginPath(); ctx.arc(0, 0, r * .94, Math.PI * 1.08, Math.PI * 1.92);
    const hi = G.p3d ? 1 : .34;
    ctx.strokeStyle = 'rgba(255,250,232,' + ((dsc ? .26 : (dk ? .22 : .42)) * hi).toFixed(3) + ')';
    ctx.lineWidth = r * (G.p3d ? .07 : .045); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * .94, Math.PI * .08, Math.PI * .92);
    ctx.strokeStyle = 'rgba(56,30,10,' + ((dsc ? .55 : (dk ? .5 : .26)) * (G.p3d ? 1 : .45)).toFixed(3) + ')';
    ctx.lineWidth = r * (G.p3d ? .07 : .045); ctx.stroke();
    // 漆面柔光（左上）
    const sg = ctx.createRadialGradient(-r * .34, -r * .42, r * .02, -r * .34, -r * .42, r * .82);
    sg.addColorStop(0, 'rgba(255,252,240,' + (dsc ? .1 : (dk ? .16 : .26)) * (G.p3d ? 1 : .5) + ')');
    sg.addColorStop(.55, 'rgba(255,250,235,.05)');
    sg.addColorStop(1, 'rgba(255,250,235,0)');
    ctx.beginPath(); ctx.arc(0, 0, r * .96, 0, 7); ctx.fillStyle = sg; ctx.fill();
    ctx.restore();

    // 外圈（势力描边线型：实线／虚线／点线）
    const rim = pk.rim;
    ctx.lineWidth = Math.max(1.2, r * .075);
    const lsName = (G.mode === 'stage' && G.stage && p.t !== 'V') ? facNameOf(p.c) : null;
    const lsd = (lsName && typeof FACTION_COL !== 'undefined' && FACTION_COL[lsName] && FACTION_COL[lsName].ls) || 'solid';
    if (lsd === 'dot') ctx.setLineDash([r * .10, r * .14]);
    else if (lsd === 'dash') ctx.setLineDash([r * .34, r * .20]);
    else ctx.setLineDash([]);
    ctx.strokeStyle = rim;
    if (pk.glow) { ctx.shadowColor = pk.rim; ctx.shadowBlur = r * .3; }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    // 内圈
    ctx.beginPath(); ctx.arc(0, 0, r * .78, 0, 7);
    ctx.lineWidth = Math.max(.8, r * .035);
    ctx.strokeStyle = pk.rim2;
    ctx.stroke();

    // ------- 甲胄纹饰 -------
    if (p.c === 'r') {
      // 汉式甲胄：札甲片 + 双肩兽扣
      ctx.save();
      ctx.strokeStyle = 'rgba(168,35,42,.42)';
      ctx.lineWidth = Math.max(.7, r * .028);
      for (let k = 0; k < 12; k++) {
        const a0 = k / 12 * Math.PI * 2, a1 = (k + .62) / 12 * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * .9, a0, a1);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(150,110,40,.5)';
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sgn * r * .58, -r * .42, r * .085, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    } else if (p.t !== 'K' && p.t !== 'V') {
      // 楚军短甲：披膊 + 铆钉
      ctx.save();
      ctx.strokeStyle = 'rgba(40,44,58,.45)';
      ctx.lineWidth = Math.max(.8, r * .035);
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sgn * r * .12, r * .05, r * .84, Math.PI * (sgn > 0 ? -0.42 : 1.42), Math.PI * (sgn > 0 ? 0.42 : 1.0));
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(60,64,80,.5)';
      for (const [sx, sy] of [[-.62, .36], [.62, .36], [0, -.72]]) {
        ctx.beginPath(); ctx.arc(sx * r, sy * r, r * .07, 0, 7); ctx.fill();
      }
      ctx.restore();
    }

    // 霸王玄甲：重甲包边 + 兽面扣
    if (isBk) {
      ctx.save();
      ctx.strokeStyle = 'rgba(186,158,92,.75)';
      ctx.lineWidth = Math.max(1.2, r * .055);
      ctx.beginPath(); ctx.arc(0, 0, r * .93, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(150,124,226,.45)';
      ctx.lineWidth = Math.max(.7, r * .026);
      for (let k = 0; k < 16; k++) {
        const a0 = k / 16 * Math.PI * 2 + .1, a1 = (k + .55) / 16 * Math.PI * 2 + .1;
        ctx.beginPath(); ctx.arc(0, 0, r * .84, a0, a1); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(196,164,96,.85)';
      for (const sgn of [-1, 1]) {
        ctx.beginPath(); ctx.arc(sgn * r * .6, -r * .5, r * .085, 0, 7); ctx.fill();
      }
      ctx.restore();
    }

    // 特殊光环：只给汉之韩信（其余势力的士不发金光）
    const gsGlow = gsSide();
    if (p.t === 'A' && gsGlow && p.c === gsGlow && !p.jx) {
      const t = performance.now() / 700;
      ctx.beginPath(); ctx.arc(0, 0, r * (1.12 + Math.sin(t) * .05), 0, 7);
      ctx.strokeStyle = 'rgba(246,214,134,' + (.55 + Math.sin(t) * .22) + ')';
      ctx.lineWidth = r * .09;
      ctx.shadowColor = 'rgba(246,214,134,.9)'; ctx.shadowBlur = r * .6;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (p.c === 'b' && p.t === 'K') {
      const t = performance.now() / 640;
      const kc = facColor('b');
      const kbase = kc ? kc.m : '#967ce2';
      ctx.beginPath(); ctx.arc(0, 0, r * (1.1 + Math.sin(t) * .045), 0, 7);
      ctx.strokeStyle = rgbaHex(kbase, (.5 + Math.sin(t) * .2).toFixed(2));
      ctx.lineWidth = r * .1;
      ctx.shadowColor = rgbaHex(kbase, .9); ctx.shadowBlur = r * .7;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // 诸侯王：中立灰青 · 附盟者色
    if (p.t === 'V') {
      const own = G.st && G.st.v ? G.st.v.owner : null;
      const t2 = performance.now() / (own ? 560 : 1400);
      const oc = own ? facColor(own) : null;
      const col = oc ? rgbaHex(oc.m, 1).replace(',1)', ',')
        : (own === 'r' ? 'rgba(206,124,102,' : own === 'b' ? 'rgba(140,132,232,' : 'rgba(150,196,190,');
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, r * (1.16 + Math.sin(t2) * (own ? .035 : .02)), 0, 7);
      ctx.strokeStyle = col + (own ? (.44 + Math.sin(t2) * .14) : (.24 + Math.sin(t2) * .08)) + ')';
      ctx.lineWidth = r * (own ? .055 : .045);
      if (own) { ctx.shadowColor = col + '.6)'; ctx.shadowBlur = r * .42; }
      ctx.stroke();
      if (own) {
        ctx.beginPath(); ctx.arc(0, 0, r * 1.015, 0, 7);
        ctx.strokeStyle = col + '.55)'; ctx.lineWidth = r * .025; ctx.stroke();
      }
      ctx.restore();
      // 旗徽
      ctx.save();
      const oc2 = own ? facColor(own) : null;
      ctx.strokeStyle = oc2 ? rgbaHex(oc2.i, .55)
        : (own === 'r' ? 'rgba(176,52,44,.5)' : own === 'b' ? 'rgba(78,74,168,.5)' : 'rgba(52,96,94,.42)');
      ctx.lineWidth = Math.max(.8, r * .03);
      for (let k = 0; k < 8; k++) {
        const a0 = k / 8 * Math.PI * 2, a1 = (k + .42) / 8 * Math.PI * 2;
        ctx.beginPath(); ctx.arc(0, 0, r * .88, a0, a1); ctx.stroke();
      }
      ctx.restore();
    }

    // 临时归队（阵前约和）
    if (p.temp) {
      const tt = performance.now() / 900;
      ctx.save();
      ctx.setLineDash([r * .15, r * .11]);
      ctx.lineDashOffset = -(performance.now() / 55) % 40;
      ctx.beginPath(); ctx.arc(0, 0, r * (1.2 + Math.sin(tt) * .03), 0, 7);
      ctx.strokeStyle = 'rgba(150,224,255,.92)';
      ctx.lineWidth = r * .085;
      ctx.shadowColor = 'rgba(120,205,255,.95)'; ctx.shadowBlur = r * .55;
      ctx.stroke();
      ctx.restore();
    }

    // 字：剧本里非汉／楚的势力，主帅直接刻势力字（如「秦」）
    const sbd = stageBd();
    const frw = (sbd && G.stage && G.stage.fr) ? G.stage.fr[p.c] : null;
    const exotic = frw && frw.s !== '汉' && frw.s !== '楚';
    const gmap = (G.stage && G.stage.gly && G.stage.gly[p.c]) || null;
    const U2 = (p.u && typeof UNIT2 !== 'undefined') ? UNIT2[p.u] : null;
    const glyph = U2 ? U2.g : (p.jx ? '纪'
      : ((exotic && p.t === 'K') ? (frw.g || frw.s)
        : ((gmap && gmap[p.t]) || E.CN[p.t][p.c])));
    const isV = p.t === 'V';
    ctx.font = '700 ' + (r * (isV ? .78 : 1.1)) + 'px "Noto Serif SC","Songti SC",serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (U2) {
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, r * .99, 0, 7);
      ctx.strokeStyle = U2.rim; ctx.lineWidth = Math.max(1.2, r * .072);
      ctx.globalAlpha = .92; ctx.stroke();
      ctx.restore();
    }
    // 字：刻在木上——字面清晰，只给一道极淡的投影，避免重影
    ctx.save();
    ctx.fillStyle = inkCol;
    ctx.shadowColor = lum(inkCol) > .45 ? 'rgba(0,0,0,.45)' : 'rgba(0,0,0,.55)';
    ctx.shadowBlur = r * .05;
    ctx.shadowOffsetY = r * .022;
    ctx.fillText(glyph, 0, r * .04);
    ctx.restore();

    if (p.temp) {
      ctx.font = '700 ' + (r * .5) + 'px "Noto Serif SC","Songti SC",serif';
      ctx.fillStyle = 'rgba(60,170,225,.95)';
      ctx.fillText('临', r * .62, -r * .6);
    }
    // 剧本势力印：每个子右上角一枚小字（秦／楚／赵／齐……）
    if (frw && frw.g) {
      const ch = frw.g;
      ctx.save();
      ctx.font = '700 ' + (r * .52) + 'px "Noto Serif SC","Songti SC",serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = p.c === 'r' ? 'rgba(168,32,42,.92)' : 'rgba(38,40,52,.92)';
      if (skin().pc === 'dark') ctx.fillStyle = p.c === 'r' ? 'rgba(255,224,180,.95)' : 'rgba(226,232,250,.95)';
      ctx.fillText(ch, r * .60, -r * .62);
      ctx.restore();
    }
    if (opt.locked) {
      ctx.save();
      ctx.setLineDash([r * .17, r * .13]);
      ctx.beginPath(); ctx.arc(0, 0, r * 1.2, 0, 7);
      ctx.strokeStyle = 'rgba(122,222,208,.9)'; ctx.lineWidth = Math.max(1.2, r * .055);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(158,240,228,.98)';
      ctx.font = '700 ' + (r * .52) + 'px "Noto Serif SC",serif';
      ctx.fillText('锁', 0, -r * 1.42);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawHighlights() {
    const now = performance.now();

    // 上一步
    if (G.last && G.last.to >= 0) {
      const b = posOf(G.last.to);
      const a = G.last.from >= 0 ? posOf(G.last.from) : null;
      ctx.save();
      const brackets = (p, r, len, color, lw) => {
        ctx.strokeStyle = color; ctx.lineWidth = lw;
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(p.x + sx * r, p.y + sy * (r - len));
          ctx.lineTo(p.x + sx * r, p.y + sy * r);
          ctx.lineTo(p.x + sx * (r - len), p.y + sy * r);
          ctx.stroke();
        }
      };
      if (a) brackets(a, CELL * .4, CELL * .16, 'rgba(216,178,106,.34)', 1.6);
      brackets(b, CELL * .47, CELL * .2, 'rgba(246,220,164,.85)', 2.2);
      ctx.restore();
    }

    // 选中
    if (G.sel >= 0) {
      const p = posOf(G.sel);
      const t = now / 500;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,226,150,' + (.7 + Math.sin(t) * .2) + ')';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([CELL * .18, CELL * .13]);
      ctx.lineDashOffset = -now / 40;
      ctx.beginPath(); ctx.arc(p.x, p.y, CELL * .48, 0, 7); ctx.stroke();
      ctx.restore();
    }

    // 可落点（缓慢呼吸：约 2.6 秒一轮，全部落点同一节拍）
    const hb = hintBreath();
    const capSq = {};
    for (const m of G.hints) {
      const tq = G.st.b[m.to];
      if (m.cap && !(tq && tq.c === G.st.turn)) capSq[m.to] = 1;
    }
    G.hints.forEach((m) => {
      if (!m.cap && capSq[m.to]) return;                // 同一格能吃时，技能色不再盖住红光
      const p = posOf(m.to);
      const br = hb.s;                                 // -1 → 1
      const scl = hb.scl;                              // 0.92 ~ 1.08 倍
      const lum = hb.lum;                              // 0.60 ~ 0.92 亮度
      ctx.save();
      if (m.kind === 'spawn') {
        ctx.fillStyle = 'rgba(178,152,255,' + (lum * 0.62).toFixed(2) + ')';
        ctx.shadowColor = 'rgba(186,150,255,.85)';
        ctx.shadowBlur = 6 + (br * 0.5 + 0.5) * 8;
        ctx.beginPath(); ctx.arc(p.x, p.y, CELL * .058 * scl, 0, 7); ctx.fill();
        ctx.shadowBlur = 0;
      } else if (G.st.b[m.to]) {
        const q2 = G.st.b[m.to];
        const own = q2.c === G.st.turn;
        // 光色：吃子=红，正面不吃=绿，有害不吃=蓝，自吃=紫
        const tone = hintTone(m, own);
        const rgb = tone === 'cap' ? '255,120,100'
          : tone === 'good' ? '124,232,158'
            : tone === 'bad' ? '118,186,255'
              : '168,140,250';
        const col = 'rgba(' + rgb + ',';
        ctx.strokeStyle = col + lum.toFixed(2) + ')';
        ctx.lineWidth = 2.2 + (br * 0.5 + 0.5) * 0.9;
        ctx.shadowColor = 'rgba(' + rgb + ',.9)';
        ctx.shadowBlur = 8 + (br * 0.5 + 0.5) * 10;
        ctx.beginPath(); ctx.arc(p.x, p.y, CELL * .445 * scl, 0, 7); ctx.stroke();
        ctx.strokeStyle = col + (lum * 0.34).toFixed(2) + ')';
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(p.x, p.y, CELL * .445 * scl, 0, 7); ctx.stroke();
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = 'rgba(255,242,208,' + lum.toFixed(2) + ')';
        ctx.shadowColor = 'rgba(255,220,150,.85)';
        ctx.shadowBlur = 6 + (br * 0.5 + 0.5) * 9;
        ctx.beginPath(); ctx.arc(p.x, p.y, CELL * .072 * scl, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,226,160,' + (lum * 0.5).toFixed(2) + ')';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(p.x, p.y, CELL * .145 * scl, 0, 7); ctx.stroke();
        ctx.shadowBlur = 0;
      }
      ctx.restore();
    });

    // 被将军的一方
    if (!G.over && E.inCheck(G.st, G.st.turn)) {
      const kk = E.findK(G.st, G.st.turn);
      if (kk >= 0) {
        const p = posOf(kk), t = now / 380;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,70,60,' + (.55 + Math.sin(t) * .35) + ')';
        ctx.lineWidth = 3;
        ctx.shadowColor = 'rgba(255,60,50,.9)'; ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.arc(p.x, p.y, CELL * .5, 0, 7); ctx.stroke();
        ctx.restore();
      }
    }

    // 黑将状态徽记：滞将 / 只可直行
    const bkk = E.findK(G.st, 'b');
    if (bkk >= 0 && !G.over && G.st.turn === 'b' && (G.st.kFrozen || G.st.kDiag)) {
      const p = posOf(bkk);
      const frozen = !!G.st.kFrozen;
      ctx.save();
      const col = frozen ? 'rgba(190,186,200,.95)' : 'rgba(255,216,140,.98)';
      ctx.font = '700 ' + (CELL * .2) + 'px "Noto Serif SC",serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const label = frozen ? '滞 将' : '只 可 直 行';
      const w = ctx.measureText(label).width + CELL * .18;
      const yy = p.y + CELL * .54;
      ctx.globalAlpha = .92;
      ctx.fillStyle = 'rgba(16,12,10,.82)';
      roundRect(ctx, p.x - w / 2, yy - CELL * .12, w, CELL * .24, CELL * .12);
      ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillText(label, p.x, yy + CELL * .005);
      ctx.restore();
    }

    // 黑将入红宫 —— 九宫肃杀
    const bk = E.findK(G.st, 'b');
    if (bk >= 0) {
      const bx = bk % 9, by = (bk / 9) | 0;
      if (bx >= 3 && bx <= 5 && by <= 2) {
        ctx.save();
        const t = now / 900;
        const g2 = ctx.createRadialGradient(gx(4), gy(1), 4, gx(4), gy(1), CELL * 2.3);
        g2.addColorStop(0, 'rgba(150,110,240,' + (.16 + Math.sin(t) * .05) + ')');
        g2.addColorStop(1, 'rgba(150,110,240,0)');
        ctx.fillStyle = g2;
        ctx.fillRect(gx(3) - CELL, gy(2) - CELL, CELL * 3, CELL * 3);
        ctx.restore();
      }
    }
  }

  function drawFx() {
    for (const f of fx) {
      if (f.delay > 0) continue;
      const k = 1 - f.t / f.life;
      if (f.kind === 'burst') {
        for (const p of f.parts) {
          const a = Math.max(0, 1 - p.t / p.life);
          if (a <= 0) continue;
          ctx.globalAlpha = a;
          ctx.fillStyle = f.color;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * a, 0, 7); ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (f.kind === 'ring') {
        const r = f.r0 + (f.r1 - f.r0) * (1 - k);
        ctx.globalAlpha = k * .9;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = f.w * k + .5;
        ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, 7); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.kind === 'trail') {
        ctx.globalAlpha = k * .9;
        const grd = ctx.createLinearGradient(f.x1, f.y1, f.x2, f.y2);
        grd.addColorStop(0, 'rgba(255,255,255,0)');
        grd.addColorStop(.5, f.color);
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = grd;
        ctx.lineWidth = 7 * k + 1;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.kind === 'ghost') {
        const pr = 1 - k;
        const ease = pr < .5 ? 2 * pr * pr : 1 - Math.pow(-2 * pr + 2, 2) / 2;
        const x = f.x1 + (f.x2 - f.x1) * ease;
        const y = f.y1 + (f.y2 - f.y1) * ease - Math.sin(ease * Math.PI) * CELL * .9;
        ctx.globalAlpha = Math.min(1, k * 2.2) * .95;
        ctx.font = '700 ' + (CELL * .62) + 'px "Noto Serif SC",serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = f.color; ctx.shadowBlur = 18;
        ctx.fillStyle = f.color;
        ctx.fillText(f.ch, x, y);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      } else if (f.kind === 'petal') {
        for (const q of f.parts) {
          const a = Math.max(0, 1 - q.t / q.life);
          if (a <= 0) continue;
          ctx.globalAlpha = a * .85;
          ctx.fillStyle = 'rgba(240,206,140,' + (a * .9) + ')';
          ctx.shadowColor = 'rgba(255,210,150,.8)'; ctx.shadowBlur = 6;
          ctx.beginPath(); ctx.arc(q.x, q.y, q.r * a, 0, 7); ctx.fill();
          ctx.shadowBlur = 0;
        }
        ctx.globalAlpha = 1;
      } else if (f.kind === 'text') {
        ctx.globalAlpha = k;
        ctx.font = '600 ' + ((f.fs && f.fs > 0) ? f.fs : (CELL * .34)) + 'px "Noto Serif SC",serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = f.color;
        ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 8;
        ctx.fillText(f.str, f.x, f.y - (1 - k) * CELL * .8);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      }
    }
  }

  // 落点呼吸：全场共用一个慢节拍（约 2.6 秒一轮），保证所有点完全同步
  // 落点光色：cap 红 / good 绿（正面不吃子）/ bad 蓝（有害不吃子）/ self 紫（自吃）
  // 提示色语义（全局唯一口径）：
  //   cap 红 = 该格会发生吃子；good 绿 = 非吃的正面效果；bad 蓝 = 非吃的削弱/压制效果；
  //   self 紫 = 点自身（再驰一步、互换等），仅作选取标记。
  function hintTone(m, own) {
    const k = m.kind;
    if (own && m.cap) return 'self';                // 吃的是己方子（如项羽自吃开路）→ 紫光，不能混成红光
    if (m.cap) return 'cap';                        // 吃敌方子，一律红光，技能色不得覆盖
    if (k === 'vlock' || k === 'raid' || k === 'bull' || k === 'flood' ||
        k === 'zhuhou' || k === 'storm' || k === 'assassin') return 'bad';
    if (k === 'ally' || k === 'vshield' || k === 'jixin' || k === 'teleport' ||
        k === 'flying' || k === 'yunti' || k === 'spawn' || k === 'feixin' ||
        k === 'mass' || k === 'push' || k === 'push2' || k === 'swap') return 'good';
    if (own) return 'self';
    return 'cap';
  }

  function hintBreath() {
    const ph = (performance.now() / 1700) * Math.PI * 2;   // 约 1.7 秒一轮
    const s = Math.sin(ph);
    return { s, scl: 1 + s * 0.045, lum: 0.70 + (s * 0.5 + 0.5) * 0.24 };
  }

  function draw() {
    if (!W) return;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    updateAnims();
    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
    }

    drawTable();
    drawGrid();
    drawHighlights();

    // 棋子（含平移动画）
    const nowT = performance.now();
    const moving = new Set();
    for (const a of G.anims) moving.add(a.id);

    if (sim.on) ctx.globalAlpha = .64;      // 演策中：棋子整体半透明
    for (let i = 0; i < 90; i++) {
      const p = G.st.b[i];
      if (!p || moving.has(p.id)) continue;
      const pos = posOf(i);
      if (fogHide(i)) { drawFogAt(pos.x, pos.y, { scale: G.sel === i ? 1.05 : 1 }); continue; }
      const hov = G.hover === i && !G.over && !G.busy && p.c === G.st.turn;
      const lkS = G.st.v && G.st.v.lock;
      drawPieceAt(pos.x, pos.y, p, {
        scale: (G.sel === i ? 1.09 : 1) * (hov ? 1.035 : 1),
        hover: hov,
        locked: !!(lkS && lkS.at === i && G.st.ply < lkS.until)
      });
    }

    // 淮南：伏点标记
    if (G.st.rules && G.st.rules.amb) {
      for (const kk in G.st.rules.amb) {
        const o = posOf(+kk);
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(232,196,110,.95)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(o.x, o.y, CELL * .3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(o.x - CELL * .12, o.y); ctx.lineTo(o.x + CELL * .12, o.y);
        ctx.moveTo(o.x, o.y - CELL * .12); ctx.lineTo(o.x, o.y + CELL * .12);
        ctx.stroke();
        ctx.restore();
      }
    }

    for (const a of G.anims) {
      const i = locById(a.id);
      if (i < 0) continue;
      const p = G.st.b[i];
      const k = (nowT - a.start) / a.dur;
      if (k < 0) continue;
      if (fogHide(i)) {                       // 迷雾中的敌子：只留一团移动的雾影
        const e0 = easeOutC(Math.max(0, Math.min(1, k)));
        const q1 = posOf(a.from >= 0 ? a.from : a.to), q2 = posOf(a.to);
        drawFogAt(q1.x + (q2.x - q1.x) * e0, q1.y + (q2.y - q1.y) * e0, { alpha: .92 });
        continue;
      }
      if (a.pop) {
        if (k >= 1) { const pos = posOf(i); drawPieceAt(pos.x, pos.y, p, {}); continue; }
        const e = easeOutC(k);
        const pos = posOf(i);
        ctx.save();
        ctx.globalAlpha = Math.min(1, e * 1.6);
        drawPieceAt(pos.x, pos.y, p, { scale: .35 + .65 * e });
        ctx.restore();
      } else if (k >= 1) {
        const pos = posOf(i);
        const lk = G.st.v && G.st.v.lock;
        const locked = lk && lk.at === i && G.st.ply < lk.until;
        drawPieceAt(pos.x, pos.y, p, { scale: G.sel === i ? 1.09 : 1, locked: !!locked });
      } else {
        const e = easeOutC(k);
        const p1 = posOf(a.from), p2 = posOf(a.to);
        const x = p1.x + (p2.x - p1.x) * e;
        const y = p1.y + (p2.y - p1.y) * e;
        if (a.tele) {
          trail(p1.x, p1.y, p2.x, p2.y, 'rgba(170,140,255,.5)', .28);
        }
        // 拖影（霸王更重：更长更浓）
        const isBk2 = p.c === 'b' && p.t === 'K';
        if (isBk2) trail(p1.x, p1.y, p2.x, p2.y, 'rgba(168,138,255,.42)', .3);
        for (let q = (isBk2 ? 6 : 3); q >= 1; q--) {
          const kq = k - q * (isBk2 ? .085 : .06);
          if (kq <= 0) continue;
          const eq = easeOutC(kq);
          drawPieceAt(
            p1.x + (p2.x - p1.x) * eq,
            p1.y + (p2.y - p1.y) * eq - Math.sin(kq * Math.PI) * CELL * .05,
            p, { scale: 1 - q * (isBk2 ? .018 : .025), alpha: isBk2 ? .17 : .13 });
        }
        drawPieceAt(x, y, p, { scale: 1 + Math.sin(k * Math.PI) * .05, lift: Math.sin(k * Math.PI) * CELL * .06 });
      }
    }

    ctx.globalAlpha = 1;
    if (fogRevealActive()) fogRevealPaint();
    if (sim.on) simPaint();
    drawFx();
    ctx.restore();

    // 国士陨落：暗红压境
    if (mournT > 0) {
      ctx.save();
      const a = Math.min(1, mournT * 1.15);
      const g = ctx.createRadialGradient(W * .5, H * .5, H * .1, W * .5, H * .5, H * .82);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(.5, 'rgba(72,8,12,' + (.26 * a) + ')');
      g.addColorStop(1, 'rgba(14,2,4,' + (.76 * a) + ')');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 将军闪屏
    if (flagT > 0) {
      ctx.save();
      const grd = ctx.createRadialGradient(W / 2, H / 2, H * .2, W / 2, H / 2, H * .78);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(1, flagColor.replace('1)', (flagT * .5) + ')'));
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  /* ============================ 尺寸 ============================ */
  function relayout(n) {
    layout();
    if (n > 0) setTimeout(() => relayout(n - 1), 140);
  }

  let layoutBusy = false;
  function layout() {
    if (layoutBusy) return;
    layoutBusy = true;
    try { doLayout(); } finally { layoutBusy = false; }
  }
  function offsetTopOf(el) {
    let t = 0, n = el;
    while (n) { t += n.offsetTop || 0; n = n.offsetParent; }
    return t;
  }
  let lastApplyT = 0;
  function doLayout() {
    const col = document.querySelector('.board-col');
    if (!col) return;
    // 宽度取列容器（列宽由栅格决定，与画布尺寸无关）
    const availW = Math.max(240, col.clientWidth - 22);
    // 高度只取「画布在文档中的固定上沿」，用 offsetTop 链，不受滚动与自身尺寸影响
    const docTop = offsetTopOf(cv);
    const availH = Math.max(300, window.innerHeight - docTop - 96 - (G.p3d ? 62 : 0));
    DPR = Math.min(2, window.devicePixelRatio || 1);
    // 取整数像素，杜绝亚像素级来回重排
    let cell = Math.floor(Math.max(22, Math.min(availW / 9.24, availH / 10.24, 72)));
    if (cell < 22) cell = 22;
    const diff = Math.abs(cell - CELL);
    const now = performance.now();
    const recent = now - lastApplyT < 520;
    // 迟滞：刚变过尺寸时只接受大变化，平时也忽略 4px 以内的抖动
    if (cv.width && diff < (recent ? 14 : 4) && Math.abs(DPR - cv.width / W) < 0.02) return;
    lastApplyT = now;
    CELL = cell; PAD = cell * .62;
    W = cell * 8 + PAD * 2; H = cell * 9 + PAD * 2;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    document.documentElement.style.setProperty('--bw', W + 'px');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    draw();
  }

  /* ============================ 棋迷雾变体 ============================ */
  const FOG_KEY = 'cq_fog_v1';
  let fogRevUntil = 0, fogRevSide = null;

  function fogLoad() {
    G.fog = false;   // 迷雾设置不落盘：刷新网页即回默认（关）
  }
  function fogOn() { return !!G.fog && !!G.st && G.mode !== 'stage'; }   // 剧本要看清敌军，不套迷雾

  /* ---- 执色与出手权（剧本同屏 / 剧本联机 / 常规对局统一） ---- */
  function stagePvp() { return G.mode === 'stage' && (G.pvp === 'net' || G.pvp === 'local'); }
  function mySide() {
    if (G.spectator) return 'none';                  // 旁观者不执子
    if (G.mode === 'net') return G.netColor;
    if (stagePvp()) return G.pvp === 'net' ? G.netColor : null;   // 同屏：双方都可动手
    if (G.mode === 'ai' || G.mode === 'stage') return G.side;
    return null;
  }
  function canSide(c) { const m = mySide(); return m ? m === c : true; }
  function canActNow() { const m = mySide(); return m ? G.st.turn === m : true; }
  // 当前观者：联机看自己执子，人机/剧情看自己一方，本地双人看轮到谁
  function fogSide() {
    if (!G.st) return null;
    if (G.mode === 'net' && G.netColor) return G.netColor;
    if ((G.mode === 'ai' || G.mode === 'stage') && G.side) return G.side;
    return G.st.turn;
  }
  function fogRevLeft() {
    if (!(fogRevUntil > 0) || !G.st) return 0;
    return Math.max(0, Math.ceil((fogRevUntil - G.st.ply) / 2));
  }
  function fogRevealActive() {
    if (!fogOn() || !(fogRevUntil > 0) || !G.st) return false;
    if (G.st.ply >= fogRevUntil) return false;
    if (sim.on) return false;
    if (rv && rv.on) return false;
    if (fogRevSide && G.mode === 'net' && fogSide() !== fogRevSide) return false;
    return true;
  }
  // 该格棋子的身份是否对观者隐匿
  function fogHide(i) {
    if (!fogOn() || fogRevealActive()) return false;
    const p = G.st.b[i];
    if (!p) return false;
    if (p.c === 'n') return false;
    const me = fogSide();
    if (!me) return false;
    if (p.t === 'V') {                       // 诸侯：哪怕已附盟，也看不出归属
      const own = G.st.v ? G.st.v.owner : null;
      return own !== me;
    }
    return p.c !== me;
  }

  function drawFogAt(cx, cy, opt) {
    opt = opt || {};
    const r = CELL * .425 * (opt.scale || 1);
    const tt = performance.now();
    ctx.save();
    ctx.globalAlpha = opt.alpha == null ? 1 : opt.alpha;
    ctx.translate(cx, cy - (opt.lift || 0));

    // 迷雾外晕（缓缓流动）
    const t0 = tt / 1500;
    const g0 = ctx.createRadialGradient(0, 0, r * .45, 0, 0, r * (1.5 + Math.sin(t0) * .07));
    g0.addColorStop(0, 'rgba(158,176,196,.26)');
    g0.addColorStop(.55, 'rgba(132,152,176,.12)');
    g0.addColorStop(1, 'rgba(110,130,155,0)');
    ctx.beginPath(); ctx.arc(0, 0, r * 1.65, 0, 7); ctx.fillStyle = g0; ctx.fill();

    // 底片：石青雾气
    const grd = ctx.createRadialGradient(-r * .3, -r * .38, r * .1, 0, 0, r * 1.05);
    grd.addColorStop(0, '#4a5567');
    grd.addColorStop(.58, '#2a3240');
    grd.addColorStop(1, '#151b25');
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = r * .4; ctx.shadowOffsetY = r * .14;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = grd; ctx.fill();
    ctx.restore();

    // 雾纹：三层旋转弧
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, r * .97, 0, 7); ctx.clip();
    for (let k = 0; k < 3; k++) {
      const a0 = tt / (2600 + k * 700) + k * 2.1;
      ctx.beginPath();
      ctx.arc(0, 0, r * (.28 + k * .24), a0, a0 + 1.9);
      ctx.strokeStyle = 'rgba(206,222,238,' + (.16 - k * .035) + ')';
      ctx.lineWidth = Math.max(1.6, r * .1);
      ctx.stroke();
    }
    ctx.restore();

    // 虚边
    ctx.save();
    ctx.setLineDash([r * .22, r * .17]);
    ctx.lineDashOffset = -(tt / 80) % 60;
    ctx.beginPath(); ctx.arc(0, 0, r * .995, 0, 7);
    ctx.strokeStyle = 'rgba(186,204,222,.6)';
    ctx.lineWidth = Math.max(1.2, r * .06);
    ctx.stroke();
    ctx.restore();

    // 问号
    ctx.font = '700 ' + (r * .92) + 'px "Noto Serif SC","Songti SC",serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(180,205,230,.6)'; ctx.shadowBlur = r * .3;
    ctx.fillStyle = 'rgba(214,228,242,.9)';
    ctx.fillText('？', 0, r * .04);
    ctx.restore();
  }

  // 洞察生效时的边缘金辉
  function fogRevealPaint() {
    const t = performance.now() / 900;
    const a = .3 + Math.sin(t) * .1;
    ctx.save();
    const g = ctx.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, H * .78);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(226,190,110,' + a + ')');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(240,214,150,' + (.5 + Math.sin(t) * .18) + ')';
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, W - 12, H - 12);
    ctx.restore();
  }

  function fogRevealFx() {
    for (let k = 0; k < 3; k++) setTimeout(() => ring(W / 2, H / 2, CELL * .3, CELL * (2.6 + k), 'rgba(240,220,160,.55)', 1.4, 1.5), k * 110);
    burst(W / 2, H / 2, 'rgba(232,214,164,1)', 22);
    floatText(W / 2, H * .4, '迷雾尽散', 'rgba(246,232,190,.98)', 1.8);
    banner((G.mode === 'stage' && G.stage && G.stage.fr && G.stage.fr.r.s !== '汉') ? '演策 · 洞察' : '汉营演策 · 洞察', '敌方棋面俱现 · 诸侯归属分明', '', 2100);
    Sfx.skill(); Sfx.gong();
    shake = Math.max(shake, CELL * .1);
  }

  function fogRevealOpen() {
    if (!(G.simLeft > 0)) { toast('汉营演策 · 本局三次已尽'); return; }
    if (G.st.turn !== 'r') { toast('演策须在汉方行棋时发起'); return; }
    G.simLeft--;
    fogRevUntil = G.st.ply + 4;      // 两个完整回合（汉、楚各两手）
    fogRevSide = fogSide();
    G.sel = -1; G.hints = [];
    fogRevealFx();
    toast('洞察已开 · 迷雾散尽两个回合（本局余 ' + G.simLeft + ' 次）');
    syncSkillbar(); syncUI(); draw();
  }

  /* ============================ 汉营演策 · 视觉 ============================ */
  function simArrow(x1, y1, x2, y2, col) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const head = CELL * .30, pad = CELL * .34;
    const sx = x1 + Math.cos(a) * pad, sy = y1 + Math.sin(a) * pad;
    const ex = x2 - Math.cos(a) * pad, ey = y2 - Math.sin(a) * pad;
    ctx.save();
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(3, CELL * .085);
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(180,140,255,.95)'; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - Math.cos(a - .42) * head, ey - Math.sin(a - .42) * head);
    ctx.lineTo(ex - Math.cos(a + .42) * head, ey - Math.sin(a + .42) * head);
    ctx.closePath();
    ctx.fillStyle = col; ctx.fill();
    ctx.restore();
  }

  function simPaint() {
    const t = performance.now() / 1000;
    ctx.save();
    // 紫气：整体压一层冷紫，边缘更浓
    const g = ctx.createRadialGradient(W * .5, H * .48, H * .18, W * .5, H * .5, H * .78);
    g.addColorStop(0, 'rgba(120,90,200,.05)');
    g.addColorStop(.62, 'rgba(96,64,170,.13)');
    g.addColorStop(1, 'rgba(52,28,96,.34)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 呼吸边框
    const pu = .45 + Math.sin(t * 2.1) * .2;
    ctx.strokeStyle = 'rgba(186,150,255,' + pu.toFixed(2) + ')';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(CELL * .1, CELL * .1, W - CELL * .2, H - CELL * .2);
    // 旋转符文环
    ctx.translate(W * .5, H * .5);
    ctx.rotate(t * .35);
    ctx.strokeStyle = 'rgba(178,150,255,.16)';
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.arc(0, 0, CELL * (2.6 + k * .55), k * 1.1 + t * .2, k * 1.1 + t * .2 + 2.1);
      ctx.stroke();
    }
    ctx.restore();

    // 荐招：只在自己（汉）走棋时给建议
    if (sim.reco && G.st.turn === 'r') {
      const a = posOf(sim.reco.from), b = posOf(sim.reco.to);
      const pulse = .55 + Math.sin(t * 3.4) * .25;
      simArrow(a.x, a.y, b.x, b.y, 'rgba(255,214,130,' + pulse.toFixed(2) + ')');
      ctx.save();
      ctx.strokeStyle = 'rgba(255,226,158,' + (.55 + Math.sin(t * 3.4) * .25).toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.x, b.y, CELL * (.42 + Math.sin(t * 3.4) * .05), 0, 7); ctx.stroke();
      ctx.restore();
    }

    // 可落点：棋子半透明后重新提亮一遍，保证一眼看清
    if (G.hints && G.hints.length) {
      const hb = hintBreath();
      const pulse = hb.lum;
      const capSq2 = {};
      for (const m of G.hints) {
        const tq2 = G.st.b[m.to];
        if (m.cap && !(tq2 && tq2.c === G.st.turn)) capSq2[m.to] = 1;
      }
      for (const m of G.hints) {
        if (m.to == null) continue;
        if (!m.cap && capSq2[m.to]) continue;
        const p = posOf(m.to);
        const cap = G.st.b[m.to];
        const scl = hb.scl;
        ctx.save();
        ctx.shadowColor = cap ? 'rgba(255,140,120,.9)' : 'rgba(255,226,160,.9)';
        ctx.shadowBlur = 12;
        if (cap) {
          const tn = hintTone(m, cap.c === G.st.turn);
          const rgb2 = tn === 'good' ? '124,232,158' : tn === 'bad' ? '118,186,255'
            : tn === 'self' ? '168,140,250' : '255,138,116';
          ctx.strokeStyle = 'rgba(' + rgb2 + ',' + pulse.toFixed(2) + ')';
          ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.arc(p.x, p.y, CELL * .46 * scl, 0, 7); ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(255,244,214,' + pulse.toFixed(2) + ')';
          ctx.beginPath(); ctx.arc(p.x, p.y, CELL * .09 * scl, 0, 7); ctx.fill();
          ctx.strokeStyle = 'rgba(255,226,160,' + (pulse * .55).toFixed(2) + ')';
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(p.x, p.y, CELL * .175 * scl, 0, 7); ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  function simIntroFx() {
    // 开场：紫气炸开 + 三重法阵 + 轻微震荡
    const cx = W * .5, cy = H * .48;
    burst(cx, cy, 'rgba(186,150,255,1)', 46, 1.5);
    ring(cx, cy, CELL * .2, CELL * 4.4, 'rgba(186,150,255,.55)', 1.0, 3);
    ring(cx, cy, CELL * .2, CELL * 3.2, 'rgba(255,226,160,.45)', 1.25, 2);
    ring(cx, cy, CELL * .2, CELL * 2.2, 'rgba(214,196,255,.5)', 1.5, 1.5);
    floatText(cx, cy - CELL * 1.1, '纸上谈兵', 'rgba(216,196,255,.98)', 1.6);
    banner((G.mode === 'stage' && G.stage && G.stage.fr && G.stage.fr.r.s !== '汉') ? '演策 · 推演' : '汉营演策', '沙盘推演 · 不落一子', '', 1700);
    Sfx.skill(); Sfx.gong();
    shake = Math.max(shake, CELL * .12);
  }

  /* ============================ 汉营演策 · 推演 ============================ */
  const sim = { on: false, st: null, real: null, realLegal: null, realLast: null, stack: [], mate: '', reco: null };

  // 荐招：只在轮到汉方（红）时给建议；轮到楚方则不推荐
  function simReco() {
    if (!sim.on || G.st.turn !== 'r') { sim.reco = null; return; }
    let mv = null;
    try {
      const deep = (G.st.ply || 0) % 2 === 0;          // 开局第一荐给足时间，之后随推演步数用中档
      const opt = deep ? AI.LEVELS.think : { depth: 4, timeMs: 750, margin: 0, temp: 1, vas: 0, q: true, persona: false };
      mv = AI.pickMove(G.st, opt);
    } catch (e) { mv = null; }
    if (!mv || mv.from == null || mv.to == null || mv.from < 0) { sim.reco = null; return; }
    sim.reco = { from: mv.from, to: mv.to, note: E.notation(G.st, mv) };
  }

  function simShow(on) {
    const b = $('simBar');
    if (b) b.classList.toggle('show', !!on);
    $('simTip').textContent = sim.mate
      || (sim.reco && G.st.turn === 'r' ? '演策荐招 · ' + sim.reco.note : '推演中 · 不改变真实棋局');
    const u = $('btnSimUndo');
    if (u) u.disabled = !sim.stack.length;
  }
  // 推演只走「棋子走法」，不发动技能；先把霸王（将）的 teleport / flying 也算进来
  const SIM_KINDS = { move: 1, teleport: 1, flying: 1 };
  function simLegal(st) { return E.legalMoves(st).filter(m => SIM_KINDS[m.kind]); }

  function netPlay() { return G.mode === 'net' || (G.mode === 'stage' && G.pvp === 'net'); }
  function stageSimOff() {
    return G.mode === 'stage' && G.stage && G.stage.sim === false;
  }
  function simOpen() {
    if (sim.on || G.over || G.busy) return;
    if (stageSimOff()) { toast('本关不设推演 · 凭真本事破局'); return; }
    if (!(G.simLeft > 0)) { toast('汉营演策 · 本局三次已尽'); return; }
    const hsR = gsSide();
    if (!canSide(hsR)) { toast('演策只能由汉方执子者发动'); return; }
    if (G.st.turn !== hsR) { toast('演策须在汉方行棋时发起'); return; }
    if (G.fog) { fogRevealOpen(); return; }   // 迷雾局：演策改为「洞察」
    G.simLeft--;
    sim.on = true; sim.stack = []; sim.mate = '';
    sim.real = G.st; sim.realLegal = G.legal; sim.realLast = G.last;
    sim.st = E.clone(G.st);
    G.sel = -1; G.hints = []; G.spawnMode = false; G.dblPick = false; G.lockMode = false;
    G.legal = simLegal(sim.st);
    G.last = null;
    sim.reco = null;
    simShow(true); syncSkillbar(); draw();
    simIntroFx();
    setTimeout(() => { if (sim.on) { simReco(); simShow(true); draw(); } }, 1000);
    toast('汉营演策 · 推演开始（本局余 ' + G.simLeft + ' 次）');
  }

  function simMove(mv) {
    if (!mv || mv.to == null) return;
    const before = sim.st;
    const res = E.apply(before, mv);
    sim.stack.push({ st: before, last: G.last, mate: sim.mate });
    sim.st = res.state; G.st = sim.st;
    G.last = { from: mv.from, to: mv.to, kind: mv.kind };
    G.sel = -1; G.hints = [];
    G.legal = simLegal(G.st);
    // 动画 + 音效（沿用真实走子的表现，但不落谱、不触发典故）
    startAnims(mv, res, performance.now());
    Sfx.click();
    if (res.events && res.events.some(e => e.type === 'capture')) Sfx.capture();

    const stt = E.status(G.st);
    const mover = before.turn;
    if (stt !== 'playing') {
      const winR = stt === 'red_win';
      sim.mate = (winR ? '红方' : '黑方') + (E.inCheck(G.st, G.st.turn) ? '绝杀成局' : '困毙成局')
        + ' · 第 ' + Math.ceil(G.st.ply / 2) + ' 步';
      banner(winR ? '推演 · 汉可绝杀' : '推演 · 楚可绝杀', E.inCheck(G.st, G.st.turn) ? '将死之局' : '困毙之局', winR ? 'red' : 'black', 2200);
      Sfx.skill();
    } else if (E.inCheck(G.st, G.st.turn)) {
      sim.mate = (stt === 'playing' && G.st.turn === 'r' ? '红帅被将' : '楚将被将') + ' · 可续推演';
      Sfx.check();
    } else {
      sim.mate = '';
    }
    simReco();
    simShow(true); draw();
  }

  function simUndo() {
    if (!sim.on || !sim.stack.length) return;
    const rec = sim.stack.pop();
    sim.st = rec.st; G.st = sim.st; G.last = rec.last; sim.mate = rec.mate || '';
    G.sel = -1; G.hints = [];
    G.legal = simLegal(G.st);
    simReco();
    simShow(true); draw();
  }
  function simReset() {
    if (!sim.on) return;
    sim.stack = []; sim.mate = '';
    sim.st = E.clone(sim.real); G.st = sim.st; G.last = null;
    G.sel = -1; G.hints = [];
    G.legal = simLegal(G.st);
    simReco();
    simShow(true); draw();
  }
  function simExit() {
    if (!sim.on) return;
    sim.on = false; sim.mate = ''; sim.reco = null;
    G.st = sim.real; G.legal = sim.realLegal; G.last = sim.realLast;
    sim.real = null; sim.st = null; sim.stack = [];
    G.sel = -1; G.hints = [];
    simShow(false); syncSkillbar(); draw();
    toast('已退出推演 · 真实棋局未变');
  }
  function simClick(idx) {
    if (G.sel >= 0) {
      const mv = G.legal.find(m => m.from === G.sel && m.to === idx && SIM_KINDS[m.kind]);
      if (mv) { simMove(mv); return; }
    }
    const p = G.st.b[idx];
    if (p && p.c === G.st.turn) {
      G.sel = idx;
      G.hints = G.legal.filter(m => m.from === idx && SIM_KINDS[m.kind]);
      Sfx.click(); draw(); return;
    }
    G.sel = -1; G.hints = []; draw();
  }

  /* ============================ 横幅 ============================ */
  function banner(name, sub, tone, dur) {
    if ((dur || 0) >= 1700 || dur == null) {
      burst(W * .5, H * .5, 'rgba(255,226,160,1)', 34, 1.4);
      ring(W * .5, H * .5, CELL * .3, CELL * 3.4, 'rgba(255,226,160,.5)', .8, 3);
    }
    const el = $('banner');
    el.className = 'banner';
    void el.offsetWidth;
    $('bannerName').textContent = name;
    $('bannerSub').textContent = sub || '';
    el.style.setProperty('--dur', (dur || 1900) + 'ms');
    let facTone = false;
    if (G.mode === 'stage' && (tone === 'red' || tone === 'black')) {
      const c = facColor(tone === 'red' ? 'r' : 'b');
      if (c) {
        facTone = true;
        const ft = contrastOf(c.i, '#141010') >= 3 ? c.i : shade(c.m, .66);
        el.style.setProperty('--bc1', shade(ft, .55));
        el.style.setProperty('--bc2', ft);
        el.style.setProperty('--bc3', mix(ft, c.m, .55));
        el.style.setProperty('--bcg', rgbaHex(ft, .8));
      }
    }
    el.className = 'banner show ' + (tone || '') + (facTone ? ' fac' : '');
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
  }

  /* ============================ 招式命名 ============================ */
  // 从将/帅所在点向四方扫描，记录"最近的两枚棋子"
  function rayPair(st, ksq) {
    const kx = ksq % 9, ky = (ksq / 9) | 0;
    const out = [];
    for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let x = kx + d[0], y = ky + d[1], first = null, second = null;
      while (x >= 0 && x <= 8 && y >= 0 && y <= 9) {
        const p = st.b[y * 9 + x];
        if (p) {
          if (!first) first = p;
          else { second = p; break; }
        }
        x += d[0]; y += d[1];
      }
      out.push({ first, second });
    }
    return out;
  }

  function findChecker(st, sq, by) {
    for (let i = 0; i < 90; i++) {
      const p = st.b[i];
      if (!p || p.c !== by || i === sq) continue;
      if (pieceAttacks(st, i, sq)) return { idx: i, p };
    }
    return null;
  }

  // 按真实棋理判定将军形态
  function checkPattern(after, ksq, color, mv, before) {
    const n = countAttackers(after, ksq, color);
    if (n >= 3) return { name: '十面埋伏', sub: '三子围宫' };

    // 同一条直线上的"前后叠子"形态（先判，避免被"双将"盖掉）
    let ray = null;
    for (const r of rayPair(after, ksq)) {
      const f = r.first, sec = r.second;
      if (!f || !sec || f.c !== color || sec.c !== color) continue;
      if (f.t === 'N' && sec.t === 'C') ray = { name: '马后炮', sub: '马作炮架', need: 1 };
      else if (f.t === 'C' && sec.t === 'C') ray = { name: '重炮', sub: '双炮叠线', need: 1 };
      else if (f.t === 'R' && (sec.t === 'C' || sec.t === 'R')) ray = { name: '铁门栓', sub: '车锁宫门', need: 2 };
      if (ray) break;
    }
    if (ray && n <= ray.need) return { name: ray.name, sub: ray.sub };

    if (n >= 2) return { name: '双将', sub: '两路夹击' };

    const ck = findChecker(after, ksq, color);
    if (!ck) return { name: '将军', sub: '' };
    const p = ck.p;

    if (p.t === 'N') {
      const hx = ck.idx % 9;
      return Math.abs(hx - 4) >= 2
        ? { name: '卧槽马', sub: '马踏槽心' }
        : { name: '挂角马', sub: '斜挂宫角' };
    }
    if (p.t === 'R') {
      // 大刀剜心：车吃掉九宫中心（士位）后将军
      const cap = mv.to === 13 || mv.to === 76;
      if (cap && before && before.b[mv.to]) return { name: '大刀剜心', sub: '车剜中宫' };
      return { name: '车将', sub: '长驱直入' };
    }
    if (p.t === 'C') return { name: '炮将', sub: '隔子取将' };
    if (p.t === 'P') return { name: '兵临城下', sub: '小卒逼宫' };
    return { name: '将军', sub: '' };
  }

  // 闷宫：将的活动点全被自己的子占住
  function isSmothered(st, ksq, color) {
    const kx = ksq % 9, ky = (ksq / 9) | 0;
    let own = 0, tot = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const x = kx + dx, y = ky + dy;
      if (x < 0 || x > 8 || y < 0 || y > 9) continue;
      tot++;
      const p = st.b[y * 9 + x];
      if (p && p.c === color) own++;
    }
    return tot > 0 && own === tot;
  }

  /* ============================ 绝杀台词（按势力各一句） ============================ */
  const MATE_CALL = {
    '汉':   ['大风起兮', '威加海内兮归故乡'],
    '楚':   ['力拔山兮', '气盖世 · 乌江不渡'],
    '张楚': ['王侯将相', '宁有种乎 · 揭竿而起'],
    '秦':   ['横扫六合', '虎狼东出 · 车同轨书同文'],
    '三秦': ['三秦锁关', '秦地三分 · 关门不开'],
    '赵':   ['太行坚壁', '北地石青 · 坚壁清野'],
    '齐楚': ['合纵破敌', '齐纨楚甲 · 联军踏营'],
    '匈奴': ['控弦鸣镝', '白登雪原 · 十万控弦'],
    '淮南': ['反覆之刃', '三附三叛 · 反覆无常'],
    '诸侯': ['群雄逐鹿', '列国并起 · 天下共击']
  };
  function mateCall(color) {
    const f = facOf(color);
    return MATE_CALL[f] || MATE_CALL[color === 'r' ? '汉' : '楚'];
  }

  function describe(st, mv, res) {
    if (mv.kind === 'ally' || mv.kind === 'vlock' || mv.kind === 'vshield') return null;
    const after = res.state;
    const mover = st.b[mv.from];
    if (mover && mover.c === 'n') return { name: '诸侯出兵', sub: '奉盟而战 · 列国从之', tone: 'gold', dur: 1200 };
    const color = mover ? mover.c : 'b';
    const enemyK = E.findK(after, color === 'r' ? 'b' : 'r');
    const stt = (enemyK < 0) ? (color + '_win') : E.status(after);
    const isMate = stt !== 'playing';
    const inChk = enemyK >= 0 ? E.attacked(after, enemyK, color) : false;

    const evs = res.events || [];
    const has = t => evs.some(e => e.type === t);

    // 终局
    if (isMate) {
      const red = color === 'r';
      const callM = mateCall(color);
      let sub = callM[1];
      const pat = enemyK >= 0 && inChk ? checkPattern(after, enemyK, color, mv, st) : null;
      if (has('copy')) sub = (skNameOf('copy', color) || '韩信点兵') + ' · 亡子归位';
      else if (has('mass')) sub = (skNameOf('mass', color) || '破釜沉舟') + ' · ' + facOf(color) + '卒如潮';
      else if (has('flying')) sub = '照面直取 · 白脸将';
      else if (has('spawn')) sub = (skNameOf('spawn', color) || '乌江渡') + ' · 卒落成局';
      else if (pat && pat.name === '闷宫') sub = '闷宫 · 自塞其门';
      else if (pat && pat.name !== '将军' && pat.name !== '车将' && pat.name !== '炮将') sub = pat.name + ' · 绝杀';
      let kill = null;
      if (enemyK >= 0 && inChk) {
        kill = pat ? pat.name : null;
        if (kill === '将军' && isSmothered(after, enemyK, E.opp(color))) kill = '闷宫';
      } else if (enemyK >= 0 && isSmothered(after, enemyK, E.opp(color))) kill = '闷宫';
      return { name: callM[0], sub, tone: red ? 'red' : 'black', dur: 2400, kill };
    }

    // 国士陨落
    const gsB2 = gsSide();
    const advisorFell = !!gsB2 && (res.events || []).some(e => e.type === 'capture' && e.piece && e.piece.t === 'A' && e.piece.c === gsB2);
    if (advisorFell) return { name: '国士陨落', sub: '韩信死 · 汉不复生', tone: 'red', dur: 2800 };

    // 技能
    if (has('flying')) return { name: '白脸将', sub: '照面直取', tone: 'black' };
    if (has('copy')) return { name: skNameOf('copy', color) || '韩信点兵', sub: (G.mode === 'stage' ? '只点汉兵 · 册空补卒' : '亡子归位 · 国士无双'), tone: 'red' };
    if (has('mass')) return { name: skNameOf('mass', color) || '破釜沉舟', sub: facOf(color) + '卒齐进', tone: 'black' };
    if (has('spawn')) return { name: skNameOf('spawn', color) || '乌江渡', sub: facOf(color) + ' · 底线落一卒', tone: 'black' };
    if (has('teleport')) return { name: '霸王举鼎', sub: '九宫之内，任意腾挪', tone: 'black' };
    if (evs.some(e => e.type === 'capture' && e.own)) return { name: skNameOf('own', color) || '拔山盖世', sub: '自断其臂', tone: 'black' };

    // 将军
    if (inChk) {
      const pat = checkPattern(after, enemyK, color, mv, st);
      if (pat.name === '将军' && enemyK >= 0 && isSmothered(after, enemyK, E.opp(color))) {
        return { name: '闷宫', sub: '自塞其门', tone: color };
      }
      return { name: pat.name, sub: pat.sub, tone: color, dur: pat.name === '将军' ? 1050 : 1700 };
    }

    // 开局
    if (st.ply === 0 && color === 'r' && G.mode !== 'stage') {
      if (mover && mover.t === 'C') return { name: '明修栈道', sub: '暗度陈仓', tone: 'red' };
      if (mover && mover.t === 'N') return { name: '暗度陈仓', sub: '出其不意', tone: 'red' };
    }
    const gsMv = gsSide();
    if (gsMv && mover && mover.c === gsMv && mover.t === 'A' && !mover.jx) return { name: '国士无双', sub: '韩信出阵', tone: 'red' };
    return null;
  }

  function countAttackers(st, sq, by) {
    let n = 0;
    for (let i = 0; i < 90; i++) {
      const p = st.b[i];
      if (!p || p.c !== by || i === sq) continue;
      if (pieceAttacks(st, i, sq)) n++;
    }
    return n;
  }
  function pieceAttacks(st, from, to) {
    // 借用：把目标暂时清空后判断
    const save = st.b[to];
    st.b[to] = null;
    const ok = attackedFrom(st, from, to);
    st.b[to] = save;
    return ok;
  }
  function attackedFrom(st, from, to) {
    // 简化：用引擎的通用判断（构造只含该子的临时态代价高，这里用几何判断）
    const p = st.b[from];
    if (!p) return false;
    const fx0 = from % 9, fy0 = (from / 9) | 0;
    const tx = to % 9, ty = (to / 9) | 0;
    const dx = tx - fx0, dy = ty - fy0;
    const adx = Math.abs(dx), ady = Math.abs(dy);
    const clear = () => E.clearBetween(st, from, to);
    switch (p.t) {
      case 'R': return (dx === 0 || dy === 0) && clear();
      case 'C': {
        if (!(dx === 0 || dy === 0)) return false;
        let screens = 0;
        const sx = Math.sign(dx), sy = Math.sign(dy);
        let x = fx0 + sx, y = fy0 + sy;
        while (x !== tx || y !== ty) {
          if (st.b[y * 9 + x]) screens++;
          x += sx; y += sy;
        }
        return screens === 1;
      }
      case 'N': {
        if (!((adx === 1 && ady === 2) || (adx === 2 && ady === 1))) return false;
        const lx = fx0 + (adx === 2 ? dx / 2 : 0);
        const ly = fy0 + (ady === 2 ? dy / 2 : 0);
        return !st.b[ly * 9 + lx];
      }
      case 'B': {
        if (adx !== 2 || ady !== 2) return false;
        if (p.c === 'r' ? ty > 4 : ty < 5) return false;
        return !st.b[(fy0 + dy / 2) * 9 + (fx0 + dx / 2)];
      }
      case 'A': {
        if (adx !== 1 || ady !== 1) return false;
        return E.inPal(tx, ty, p.c);
      }
      case 'K': {
        if (p.c === 'r') return adx + ady === 1;
        if (adx === 0 && dy === 0) return false;
        const pal = E.inPal(fx0, fy0, 'r') ? 'r' : E.inPal(fx0, fy0, 'b') ? 'b' : null;
        if (pal) return E.inPal(tx, ty, pal) || adx + ady === 1;
        return Math.max(adx, ady) === 1 || (dx === 0 && clear());
      }
      case 'P': {
        const fwd = p.c === 'r' ? 1 : -1;
        if (dx === 0 && dy === fwd) return true;
        const crossed = p.c === 'r' ? fy0 >= 5 : fy0 <= 4;
        return crossed && ady === 0 && adx === 1;
      }
    }
    return false;
  }

  /* ============================ 事件 → 特效 ============================ */
  function handleEvents(before, mv, res, dl) {
    dl = dl || 0;
    const mover = before.b[mv.from];
    const color = mover ? mover.c : 'b';
    const facC = facColor(color);
    const fMain = facC ? facC.m : '#ffc478';
    const fGlow = facC ? rgbaHex(facC.m, .9) : 'rgba(255,200,130,.9)';
    let capPos = null;

    for (const e of res.events) {
      if (e.type === 'capture') {
        const p = posOf(e.at);
        const gsFx = gsSide();
        const isAdvisor = !!(e.piece && e.piece.t === 'A' && gsFx && e.piece.c === gsFx);
        const d = dl + (isAdvisor ? 300 : 0);
        if (isAdvisor) {
          mournT = 1;
          petals(p.x, p.y, 46);
          ring(p.x, p.y, CELL * .2, CELL * 3.2, 'rgba(255,208,140,.75)', 1.2, 2, dl);
          floatText(p.x, p.y - CELL * .5, '韩信陨落', 'rgba(255,214,150,1)', 2.2, dl);
          setTimeout(() => { shake = Math.max(shake, 11); Sfx.fall(); }, dl + 40);
        }
        capPos = p;
        burst(p.x, p.y, e.own ? 'rgba(165,140,255,1)' : rgbaHex(fMain, 1), 20, 1, d);
        ring(p.x, p.y, CELL * .2, CELL * .95, e.own ? 'rgba(165,140,255,.9)' : fGlow, .5, 3, d);
        setTimeout(() => { shake = Math.max(shake, e.own ? 4 : 6); Sfx.capture(); }, d);
      }
      if (e.type === 'copy') {
        const to = posOf(e.at);
        const ch = E.CN[e.t].r;
        if (capPos) ghost(capPos.x, capPos.y, to.x, to.y, ch, 'rgba(255,224,150,1)', .62, dl + 40);
        ring(to.x, to.y, CELL * .1, CELL * 1.15, 'rgba(255,224,150,.95)', .7, 3, dl + 230);
        burst(to.x, to.y, 'rgba(255,230,160,1)', 26, 1.1, dl + 230);
        floatText(to.x, to.y - CELL * .3, '复生', 'rgba(255,232,170,1)', 1.2, dl + 230);
        setTimeout(() => Sfx.skill(), dl + 230);
      }
      if (e.type === 'gsdry') {
        const p = posOf(e.at);
        floatText(p.x, p.y - CELL * .35, '点兵 · 无子可点', 'rgba(230,205,150,.85)', .95, dl + 200);
      }
      if (e.type === 'spawn') {
        const p = posOf(e.at);
        const spc = facColor(e.c || color);
        const spm = spc ? spc.m : '#a082ff';
        ring(p.x, p.y, CELL * .05, CELL * 1.3, rgbaHex(spm, .9), .6, 3);
        burst(p.x, p.y, rgbaHex(spm, 1), 20, .8);
        floatText(p.x, p.y - CELL * .35, '落卒', shade(spm, .45), 1);
        shake = Math.max(shake, 3);
      }
      if (e.type === 'convert') {
        const p = posOf(e.at);
        ring(p.x, p.y, CELL * .08, CELL * 1.2, 'rgba(240,200,120,.95)', .6, 3, dl);
        floatText(p.x, p.y - CELL * .3, '乡勇归汉', 'rgba(255,228,160,1)', 1.2, dl);
      }
      if (e.type === 'replen') {
        const p = posOf(e.at);
        ring(p.x, p.y, CELL * .05, CELL * 1.15, 'rgba(200,200,210,.9)', .5, 2.5, dl);
        floatText(p.x, p.y - CELL * .3, '刑徒补伍', 'rgba(225,225,235,1)', 1.1, dl);
      }
      if (e.type === 'water') {
        banner('水 涨', '濮水决堤 · 又没一行', '', 1900);
      }
      if (e.type === 'siege') {
        if (e.stage === 1) banner('粮 尽', '守军饥疲 · 只余一步', 'gold', 2100);
        else banner('城 崩', '守军自溃 · 开门在即', 'gold', 2300);
      }
      if (e.type === 'diplo') {
        if (e.done) banner('英 布 归 汉', '九江之兵 · 倒戈相向', 'gold', 2400);
        else toast('随何进言 · 说服进度 ' + (e.p || 0) + '/3');
      }
      if (e.type === 'grainFull') {
        banner('粮 足', '仓廪已实 · 全军多行一格', 'gold', 2200);
      }
      if (e.type === 'yunti') {
        const p = posOf(e.at);
        ring(p.x, p.y, CELL * .05, CELL * 1.3, 'rgba(220,190,120,.95)', .55, 3, dl);
        floatText(p.x, p.y - CELL * .32, '云梯登城', 'rgba(240,220,170,1)', 1.2, dl);
      }
      if (e.type === 'feixin') {
        const lands = e.lands || [];
        for (let n = 0; n < lands.length; n++) {
          const p = posOf(lands[n]);
          ring(p.x, p.y, CELL * .06, CELL * 1.35, 'rgba(255,214,140,.9)', .55, 3, dl + n * 70);
          burst(p.x, p.y, 'rgba(255,226,160,1)', 14, .7, dl + n * 70);
        }
        floatText(W * .5, H * .4, '汉王亲军 · 诸子入宫', 'rgba(255,232,178,1)', 1.7, dl);
        shake = Math.max(shake, 5);
        setTimeout(() => Sfx.skill(), dl + 120);
      }
      if (e.type === 'zhangliang' && e.swaps) {
        for (const [a, c] of e.swaps) {
          const pa = posOf(a), pc = posOf(c);
          ring(pc.x, pc.y, CELL * .12, CELL * 1.25, 'rgba(255,224,150,.9)', .7, 2.5, dl);
          ring(pa.x, pa.y, CELL * .12, CELL * 1.25, 'rgba(255,224,150,.55)', .7, 2.5, dl + 120);
          trail(pa.x, pa.y, pc.x, pc.y, 'rgba(255,226,160,.8)', .62, dl);
          trail(pc.x, pc.y, pa.x, pa.y, 'rgba(255,226,160,.5)', .62, dl + 90);
          burst(pc.x, pc.y, 'rgba(255,226,160,1)', 10, .6, dl + 120);
        }
        floatText(W * .5, H * .42, '暗易楚军之位', 'rgba(255,232,178,1)', 1.6, dl);
        setTimeout(() => Sfx.skill(), dl + 150);
      }
      if (e.type === 'mass' && e.steps) {
        for (const s of e.steps) {
          const p = posOf(s.to);
          burst(p.x, p.y, rgbaHex(fMain, 1), 8, .5, 200);
          ring(p.x, p.y, CELL * .08, CELL * .62, rgbaHex(fMain, .75), .45, 2, 200);
        }
        setTimeout(() => { shake = Math.max(shake, 7); Sfx.gong(); }, 200);
      }
      if (e.type === 'teleport' || e.type === 'flying') {
        if (mv.from >= 0) {
          const a = posOf(mv.from), b = posOf(mv.to);
          trail(a.x, a.y, b.x, b.y, rgbaHex(fMain, .9), .45);
          ring(a.x, a.y, CELL * .1, CELL * .8, 'rgba(150,120,240,.8)', .5, 2);
          ring(b.x, b.y, CELL * .1, CELL * 1.1, 'rgba(170,140,255,.9)', .55, 3, dl);
          burst(b.x, b.y, rgbaHex(fMain, 1), 16, .8, dl);
          setTimeout(() => { shake = Math.max(shake, 4); Sfx.skill(); }, dl);
        }
      }
    }

    // 普通落子的一点余韵
    if (mv.from >= 0 && mv.to >= 0 && !res.events.some(e => e.type === 'capture')) {
      const p = posOf(mv.to);
      ring(p.x, p.y, CELL * .05, CELL * .66, 'rgba(246,220,164,.7)', .42, 2, dl);
    }
  }


  /* ============================ 诸侯王 ============================ */
  function vassalBeat(before, mv, res) {
    const v0 = before.v, v1 = res.state.v;
    if (!v0 || !v0.on) return;
    const vs = G.vs || (G.vs = { ally: 0, used: 0, killed: false, defected: false, flipped: 0 });
    const evs = res.events || [];
    const has = t => evs.some(e => e.type === t);
    const at = E.vIdx(res.state);
    const p = at >= 0 ? posOf(at) : null;

    if (has('ally')) {
      const e = evs.find(x => x.type === 'ally');
      vs.ally++;
      const q = posOf(e.at);
      const warm = e.c === 'r';
      ring(q.x, q.y, CELL * .1, CELL * 1.55, warm ? 'rgba(236,124,104,.9)' : 'rgba(150,140,246,.9)', .8, 3);
      burst(q.x, q.y, warm ? 'rgba(244,146,116,1)' : 'rgba(164,152,255,1)', 22, 1);
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * Math.PI * 2;
        ring(q.x + Math.cos(a) * CELL * .5, q.y + Math.sin(a) * CELL * .5, CELL * .04, CELL * .3,
          warm ? 'rgba(240,150,120,.8)' : 'rgba(160,150,250,.8)', .4, 2, k * 70);
      }
      floatText(q.x, q.y - CELL * .55, e.free ? '列国择主 · 诸侯来投' : '合纵连横', 'rgba(214,242,238,1)', 1.7);
      banner('合纵连横', e.free ? '列国择主 · 不费代价' : (warm ? '汉得诸侯 · 一回合不点兵' : '楚得诸侯 · 一回合不冲锋'), 'gold', 2300);
      Sfx.skill();
    }
    if (has('vlock')) {
      const e = evs.find(x => x.type === 'vlock');
      vs.used++;
      const q = posOf(e.at);
      ring(q.x, q.y, CELL * .12, CELL * 1.2, 'rgba(120,214,204,.95)', .7, 3);
      burst(q.x, q.y, 'rgba(130,220,210,1)', 18, .9);

      banner('藩旗锁路', '一子受缚 · 一回合不能动', 'gold', 1900);
      Sfx.skill();
    }
    if (has('vshield')) {
      vs.used++;
      if (p) {
        ring(p.x, p.y, CELL * .2, CELL * 1.8, 'rgba(150,220,255,.85)', .9, 2.6);
        floatText(p.x, p.y - CELL * .5, '诸侯缓兵 · 待敌谋', 'rgba(200,236,255,1)', 1.5);
      }
      banner('诸侯缓兵', '敌之奇谋，一次可解', 'gold', 1900);
      Sfx.skill();
    }
    if (has('vcancel')) {
      if (p) {
        ring(p.x, p.y, CELL * .3, CELL * 2.1, 'rgba(180,236,255,.9)', .9, 3);
        burst(p.x, p.y, 'rgba(190,240,255,1)', 20, 1);
        floatText(p.x, p.y - CELL * .5, '缓兵奏效 · 敌谋已解', 'rgba(206,240,255,1)', 1.8);
      }
      banner('诸侯缓兵', '敌谋已解', 'gold', 2200);
      Sfx.gong();
    }
    if (has('defect')) {
      vs.defected = true;
      if (p) {
        floatText(p.x, p.y - CELL * .5, '诸侯离心', 'rgba(232,206,150,1)', 1.8);
        burst(p.x, p.y, 'rgba(220,204,160,1)', 16, .8);
      }
      banner('诸侯离心', '久不照拂 · 复归中立', 'gold', 2300);
      Sfx.fall();
    }
    if (has('flip')) {
      const e = evs.find(x => x.type === 'flip');
      vs.flipped++;
      if (p) {
        floatText(p.x, p.y - CELL * .5, '英布倒戈 · 转附' + (e.to === 'r' ? '汉' : '楚'), 'rgba(226,210,160,1)', 2);
        ring(p.x, p.y, CELL * .2, CELL * 1.9, 'rgba(230,210,160,.9)', .8, 3);
      }
      banner('英布倒戈', '反复无常 · 转附' + (e.to === 'r' ? '汉' : '楚'), 'gold', 2400);
      Sfx.event();
    }
    if (has('shiji')) {
      if (p) {
        ring(p.x, p.y, CELL * .2, CELL * 2.2, 'rgba(240,220,160,.9)', 1, 3);
        floatText(p.x, p.y - CELL * .62, '列国择主', 'rgba(246,226,168,1)', 2);
      }
      banner('列国择主', '诸侯在世已久 · 下次约盟不费代价', 'gold', 2600);
      Sfx.event();
    }
    if (has('vkill')) {
      const e = evs.find(x => x.type === 'vkill');
      vs.killed = true;
      const q = posOf(e.at);
      ring(q.x, q.y, CELL * .15, CELL * 2.5, 'rgba(230,120,96,.9)', 1.1, 3.2);
      burst(q.x, q.y, 'rgba(230,140,110,1)', 28, 1.3);
      floatText(q.x, q.y - CELL * .5, '翦除藩邦', 'rgba(240,180,140,1)', 2);
      banner('翦除藩邦', '诸侯王移出棋盘 · 敌技一回合封印', 'gold', 2600);
      Sfx.fall();
    }
    void v1;
  }

  /* ============================ 对局流程 ============================ */
  function isMyTurn() {
    if (G.spectator) return false;
    if (G.mode === 'net') return G.st.turn === G.netColor;
    if (G.mode === 'ai' || G.mode === 'stage') return G.st.turn === G.side;
    return true;
  }

  function newState() {
    const ru0 = (G.mode === 'stage' && G.stage && G.stage.ru) || null;
    const useV = G.mode === 'stage' ? !!(ru0 && ru0.vas && ru0.vas !== 'none') : (G.vassal === 'on');
    // 地形棋盘：每局现定（客机沿用房主发来的那张）
    let tmap = null;
    if (G.mode !== 'stage') {
      if (!G.terrOn) G.terrBoard = '';
      else if (G.mode === 'net' && G.netRole === 'guest' && G.netBoard) { G.terrBoard = G.netBoard; G.lastBoard = G.netBoard; }
      else if (G.mode === 'net' && G.netRole === 'host') {   // 房主：本局棋盘已定就沿用，未定才现抽
        if (G.netBoard) G.terrBoard = G.netBoard;
        else { G.terrBoard = resolveBoard(); G.netBoard = G.terrBoard; }
      }
      else resolveBoard();
      if (G.terrOn && G.terrBoard) tmap = terrMapFor(G.terrBoard);
    } else {
      G.terrBoard = '';
      // 白登之围：雪原为剧本自带地形（表：雪地格进入后本回合只能走一格）
      if (G.stage && G.stage.zones && G.stage.zones.length) tmap = terrMapFromZones(G.stage.zones);
      else if (G.stage && G.stage.id === 'stage_baideng') tmap = terrMapFor('stage_baideng');
    }
    G.st = E.newGame({ vassal: useV, variant: G.vVariant || 'pengyue', evMax: G.events ? G.evMax : 0, terr: tmap });
    G.vs = { ally: 0, used: 0, killed: false, defected: false, flipped: 0 };
    G.lockMode = false; G.dblPick = false;
    if (G.mode === 'stage' && G.stage) {
      G.st.b = new Array(90).fill(null);
      for (const a of G.stage.pieces) {
        G.st.b[a[1] * 9 + a[0]] = { t: a[2], c: a[3], id: G.st.uid++, u: a[4] || null };
      }
      // 韩信只此一枚：汉方多出来的士一律裁去，并把它摆到帅前（其余势力照旧成对居九宫）
      const hanS = (G.stage.fr && G.stage.fr.r && G.stage.fr.r.s === '汉') ? 'r'
        : ((G.stage.fr && G.stage.fr.b && G.stage.fr.b.s === '汉') ? 'b' : '');
      if (hanS) {
        const kAt = G.st.b.findIndex(pp => pp && pp.t === 'K' && pp.c === hanS);
        const front = kAt >= 0 ? (hanS === 'r' ? kAt + 9 : kAt - 9) : -1;
        const mine = [];
        for (let i = 0; i < 90; i++) {
          const pp = G.st.b[i];
          if (pp && pp.t === 'A' && pp.c === hanS && !pp.jx) mine.push(i);   // 纪信不算韩信
        }
        if (mine.length > 1) {
          mine.sort((a2, b2) => Math.abs(a2 - front) - Math.abs(b2 - front));
          mine.slice(1).forEach(i => { G.st.b[i] = null; });
        }
        const keep = mine.length ? mine[0] : -1;
        if (keep >= 0 && front >= 0 && front < 90 && front !== keep && !G.st.b[front]) {
          const pa = G.st.b[keep]; G.st.b[keep] = null; G.st.b[front] = pa;
        }
      }
      G.st.turn = 'r';
      G.st.sk = G.stage.sk ? JSON.parse(JSON.stringify(G.stage.sk)) : null;

      /* —— 剧本独有规则 —— */
      const ru = G.stage.ru || {};
      const fl = ru.flags || {};
      G.inst = {}; G.instUsed = {};
      (ru.inst || []).forEach(it => { G.inst[it.k] = it.uses == null ? 1 : it.uses; });
      ['r', 'b'].forEach(c => ((G.stage.skn && G.stage.skn[c]) || []).forEach(it => {
        if (it.k.indexOf('inst:') === 0) { const kk = it.k.slice(5); G.inst[kk] = (G.st.sk && G.st.sk[c] && G.st.sk[c][it.k]) || 1; }
      }));
      G.stageAdj = false; G.stageShot = false; G.stageFriendly = false;
      G.amb = 0;
      G.st.rules = {
        marker: fl.marker || 0,
        snow: !!fl.snow,
        banMass: fl.banMassB ? 1 : 0,
        escape: fl.escape ? 1 : 0,
        backwater: fl.backwater || 0,
        sq: {}, amb: {}
      };
      // 各方底线行：取开局帅位所在行（背水／北上攻坚的剧本，汉的底线可能在第一行）
      G.st.rules.base = (() => {
        const o = {};
        for (const c of ['r', 'b']) {
          const kp = (G.stage.pieces || []).find(a => a[2] === 'K' && a[3] === c);
          o[c] = kp ? kp[1] : (c === 'r' ? 9 : 0);
        }
        return o;
      })();
      const alR = (G.stage.allow && G.stage.allow.r) || [];
      const alB = (G.stage.allow && G.stage.allow.b) || [];
      // 技能归属按 allow 表落到具体一方，不再假定「黑方专属」
      const sideOf = k => (alR.indexOf(k) >= 0 ? 'r' : (alB.indexOf(k) >= 0 ? 'b' : ''));
      const zc = sideOf('lianzuo'); if (zc) G.st.rules.lianzuo = { side: zc, left: 3 };
      const jx = sideOf('juxian'); if (jx) G.st.rules.juxian = { side: jx };
      const bd = sideOf('bandu'); if (bd) G.st.rules.bandu = { side: bd };
      const jg = sideOf('jiangzu'); if (jg) G.st.rules.jiangzu = { side: jg };
      const lm = sideOf('liumin'); if (lm) G.st.rules.liumin = { side: lm, left: 3, lost: 0 };
      const xy = sideOf('xueyuan'); if (xy) G.st.rules.xueyuan = xy;   // 雪原游骑：雪地不减速
      // —— 第二批势力技（韩／齐／魏／燕／代／流寇）——
      const qn2 = sideOf('qiangnu'); if (qn2) G.st.rules.qiangnu = { side: qn2 };
      const sw2 = sideOf('saiwang'); if (sw2) G.st.rules.saiwang = { side: sw2 };
      const hy2 = sideOf('huyuan');  if (hy2) G.st.rules.huyuan = { side: hy2, ply: -1 };
      const fs2 = sideOf('fushi');   if (fs2) G.st.rules.fushi = { side: fs2 };
      const wz2 = sideOf('wuzu');    if (wz2) G.st.rules.wuzu = { side: wz2 };
      const sw3 = sideOf('shuiwang');if (sw3) G.st.rules.shuiwang = { side: sw3 };
      const dq2 = sideOf('daqi');    if (dq2) G.st.rules.daqi = { side: dq2 };
      const ys2 = sideOf('yishan');   if (ys2) G.st.rules.yishan = { side: ys2 };
      const bm2 = sideOf('bimen');    if (bm2) G.st.rules.bimen = { side: bm2 };
      const lj2 = sideOf('lianjun');  if (lj2) G.st.rules.lianjun = { side: lj2, ply: -1 };
      const lg2 = sideOf('longju');   if (lg2) G.st.rules.longju = { side: lg2 };
      const kh2 = sideOf('kuhan');    if (kh2) G.st.rules.kuhan = { side: kh2, left: 4 };
      const jx2 = sideOf('juxiao');   if (jx2) G.st.rules.juxiao = { side: jx2, left: 3, lost: 0 };
      const fg2 = sideOf('fuguo');    if (fg2) G.st.rules.fuguo = { side: fg2, left: 2 };
      const qy2 = sideOf('quyang');   if (qy2) G.st.rules.quyang = { side: qy2, ply: -1 };
      G.st.rules.mass = sideOf('chongfeng');                    // 楚兵冲锋：归楚（或张楚）所在一方
      G.st.rules.zichi = sideOf('zichi');                       // 自吃开路
      // 国士无双只归「汉」：汉在哪一方，点兵就归哪一方（无人拥有则为空串）
      G.st.rules.guoshi = alR.indexOf('guoshi') >= 0 ? 'r' : (alB.indexOf('guoshi') >= 0 ? 'b' : '');
      // —— 韩信是否在刘邦军中（依史实）：汉为一方而韩信未至，则国士无双关闭，改授一次性「汉王亲军 · 飞入九宫」 ——
      {
        const hanC = ['r', 'b'].find(c => G.stage.fr && G.stage.fr[c] && G.stage.fr[c].s === '汉');
        if (hanC && !HAS_HANXIN[G.stage.id]) {
          G.st.rules.guoshi = '';
          G.st.rules.feixin = hanC;
          G.stage.sk = G.stage.sk || { r: {}, b: {} };
          G.stage.skn = G.stage.skn || { r: [], b: [] };
          const sk0 = G.stage.sk[hanC] = G.stage.sk[hanC] || {};
          const sn0 = G.stage.skn[hanC] = G.stage.skn[hanC] || [];
          sk0.feixin = 1; delete sk0.guoshi;
          const gi = sn0.findIndex(it => it.k === 'guoshi');
          if (gi >= 0) sn0.splice(gi, 1);
          if (!sn0.some(it => it.k === 'feixin')) sn0.unshift({ k: 'feixin', n: '汉王亲军', t: '一次性：汉军诸子随机飞入己方九宫，宫中敌子被踏杀；九宫已满或无可飞之子则不发' });
          if (G.st.sk) { G.st.sk[hanC] = G.st.sk[hanC] || {}; G.st.sk[hanC].feixin = 1; delete G.st.sk[hanC].guoshi; }
        }
      }
      G.st.rules.jixinSide = alR.indexOf('jixin') >= 0 ? 'r' : (alB.indexOf('jixin') >= 0 ? 'b' : '');
      G.st.rules.bawang = sideOf('bawang');                     // 霸王走法：无人拥有则秦将只走常步
      // 蒲坂疑兵：唯四处渡口可过河，第 12 手后放开
      if (G.stage.id === 'stage2_b35' && G.stage.zones && G.stage.zones.length) {
        const z = G.stage.zones.find(zz => /渡口/.test(zz.n || '')) || G.stage.zones[0];
        if (z && z.c) G.st.rules.portCells = z.c.map(a => a[1] * 9 + a[0]);
        G.st.rules.portOpen = 12;
      }
      /* —— 十关特色机制（v1.12.1） —— */
      const SID = G.stage.id;
      if (SID === 'stage2_b04') {                 // 曹阳：张楚疲敝 + 秦补刑徒
        G.st.rules.fatigue = { c: 'b', n: 0, ban: 0 };
        G.st.rules.replen = { c: 'r', left: 5 };
      }
      if (SID === 'stage2_b06') G.st.rules.zhaoxiang = { c: 'r', left: 5 };     // 沛县：乡勇招降
      if (SID === 'stage2_b07') G.st.rules.muyong = { c: 'r', n: 0 };           // 吴中：募勇
      if (SID === 'stage2_b10') G.st.rules.water = { y: 5, n: 0, stop: 3 };     // 濮阳：决水
      if (SID === 'stage2_b16') {                 // 陈留：粮仓
        const z = (G.stage.zones || []).find(zz => /粮仓/.test(zz.n || ''));
        G.st.rules.grain = { c: 'r', n: 0 };
        G.st.rules.grainCells = z && z.c ? z.c.map(a => a[1] * 9 + a[0]) : [];
      }
      if (SID === 'stage2_b17') {                 // 开封：云梯（一次性）
        const z = (G.stage.zones || []).find(zz => /城墙/.test(zz.n || ''));
        const cells = [];
        if (z && z.c) z.c.forEach(a => { const j = a[1] * 9 + a[0]; if (!G.st.b[j]) cells.push(j); });
        G.st.rules.yunti = { c: 'r', left: 1, cells: cells };
        G.stage.sk = G.stage.sk || { r: {}, b: {} };
        G.stage.skn = G.stage.skn || { r: [], b: [] };
        G.stage.sk.r = G.stage.sk.r || {}; G.stage.skn.r = G.stage.skn.r || [];
        G.stage.sk.r.yunti = 1;
        if (!G.stage.skn.r.some(it => it.k === 'yunti')) G.stage.skn.r.unshift({ k: 'yunti', n: '云梯', t: '一次性：任一子直落城墙行空位，越墙而入' });
        if (G.st.sk) { G.st.sk.r = G.st.sk.r || {}; G.st.sk.r.yunti = 1; }
      }
      if (SID === 'stage2_b30') G.st.rules.siege = { c: 'b', n: 0 };            // 废丘：围城
      if (SID === 'stage2_b40') G.st.rules.diplo = { c: 'b', n: 0, p: 0 };      // 随何：外交
      // 鸿沟议和：前八回合（16 手）禁越河、禁攻技；第 16 手弹守约/背约
      if (G.stage.id === 'stage2_b45') {
        G.st.rules.attackBan = 16; G.st.rules.riverBan = 16; G.st.rules.skillBan = 16;
        G.st.rules.mohu = 1; G.st.rules.mohuChosen = '';
      }
      G.st.rules.spawn = '';                                    // 剧本内不走「乌江渡」落卒
      G.st.rules.allowSpawn = false;
      // 但本关若为某方备了落卒之策（关中发卒／甬道增援／齐地征卒／控弦增援），则开放，且限本方底线
      ['b', 'r'].forEach(c => {
        const sk = G.stage.sk && G.stage.sk[c];
        if (sk && sk.spawn > 0) { G.st.rules.allowSpawn = true; G.st.rules.spawnBack = c; }
      });
      // 国士不登场（鸿门）
      if (fl.noAdvisor) for (let i = 0; i < 90; i++) {
        const q = G.st.b[i];
        if (q && q.c === 'r' && q.t === 'A') G.st.b[i] = null;
      }
      // 纪信（荥阳）：专属一枚，被吃则楚军僵直
      if (fl.jixin) {
        const spots = [38, 29, 40, 31, 49];
        for (const sp of spots) if (!G.st.b[sp]) { G.st.b[sp] = { t: 'A', c: 'r', id: G.st.uid++, jx: 1 }; break; }
      }
      // 诸侯登场
      if (useV) {
        const mid = [40, 39, 41, 31, 49];
        for (const sp of mid) if (!G.st.b[sp]) { G.st.b[sp] = { t: 'V', c: 'n', id: G.st.uid++ }; break; }
      }
    } else if (G.st) { G.st.sk = null; G.st.rules = null; }
    G.quiet = 0;
    fogRevUntil = 0; fogRevSide = null;
    G.lastKill = null;
    // 执黑一律翻转：己方棋子在下半盘
    // 同屏双人：红永远在下（热座对弈，不随回合翻面）；其余模式执黑即翻转
    FLIP = mySide() === 'b';   // 只有单人执黑（人机/联机/剧情）才翻转；本地双人固定红下黑上
    if (window.Sfx) Sfx.chugeStop();
    G.sel = -1; G.hints = []; G.last = null;
    G.hist = []; G.log = []; G.posCount = {};
    G.simLeft = 3;
    if (typeof sim !== 'undefined' && sim.on) { sim.on = false; sim.st = null; sim.real = null; sim.stack = []; }
    if (typeof simShow === 'function') simShow(false);
    G.over = false; G.busy = false; G.spawnMode = false;
    G.clockLeft = (netPlay() && G.netClock && G.netClock.on) ? G.netClock.sec : 0;
    G.aiToken++;
    G.result = null;
    G.pendingEv = null;
    G.quick = null;
    if (G.mode === 'stage') { G.stageEvDone = false; G.stageEvStep = 0; }
    G.legal = E.legalMoves(G.st);
    fx = []; shake = 0; flagT = 0;
    $('endScreen').classList.remove('show');
    syncUI();
    introAnims();
    draw();
    stageStartChoice();
  }

  /* 开局仪式关：霸上受降（受降／斩之） */
  function stageStartChoice() {
    if (G.mode !== 'stage' || !G.stage || G.over) return;
    const R0 = G.st && G.st.rules;
    if (G.stage.id === 'stage2_b23' && R0 && !R0.bashangDone) {
      R0.bashangDone = 1;
      setTimeout(() => {
        if (G.over || !G.st || G.stage.id !== 'stage2_b23') return;
        askChoice('霸 上 受 降', '前207·十月，秦王子婴素车白马，系颈以组，降于轵道之旁。诸将请诛之，沛公曰：始怀王遣我，固以能宽容。', [
          { label: '受 降', desc: '秦军尽降，本关即告功成；得「仁德」之名', cb: () => {
              R0.rende = 1;
              for (let i = 0; i < 90; i++) {
                const q = G.st.b[i];
                if (q && q.c === 'b' && q.t !== 'V') G.st.b[i] = null;
              }
              banner('受 降', '秦军尽降 · 约法三章', '', 2600);
              toast('仁德在身 · 秦人不战而下');
              G.legal = E.legalMoves(G.st); syncUI(); draw();
              setTimeout(() => { if (!G.over) endGame('red_win', '霸上受降 · 秦军尽降，仁德著于关中'); }, 1600);
            } },
          { label: '斩 之', desc: '尽诛降卒，汉军全军多走一格，然失「仁德」', cb: () => {
              R0.rende = 0; R0.attack2 = 'r';
              banner('斩 之', '降卒尽诛 · 汉军死战', 'red', 2400);
              toast('全军多走一格 · 已失仁德之名');
              G.legal = E.legalMoves(G.st); syncUI(); draw();
            } }
        ]);
      }, 900);
    }
    // 受降／屠城（城阳、棘原、宛城、峣关）：开局一决，影响全局
    const SUR = {
      stage2_b09: ['城 阳 降 卒', '城阳既破，秦卒弃甲。降之，还是屠之？', '受降', '屠城'],
      stage2_b15: ['棘 原 受 降', '章邯率二十万秦军降于棘原。降之，还是斩之？', '受降', '斩之'],
      stage2_b19: ['宛 城 招 降', '南阳守将困守孤城。允其降，还是尽诛？', '受降', '死战'],
      stage2_b21: ['峣 关 降 卒', '峣关已下，守卒请降。降之，还是屠之？', '受降', '屠城']
    };
    const sur = (!G.over && R0 && !R0.surDone && SUR[G.stage.id]) ? SUR[G.stage.id] : null;
    if (sur) {
      R0.surDone = 1;
      const me = G.stage.side, foe = me === 'r' ? 'b' : 'r', sid0 = G.stage.id;
      setTimeout(() => {
        if (G.over || !G.st || !G.stage || G.stage.id !== sid0) return;
        askChoice(sur[0], sur[1], [
          { label: '受 降', desc: '半数秦军解甲归降、离场；得「仁德」之名', cb: () => {
              let n = 0;
              for (let i = 0; i < 90; i++) {
                const q = G.st.b[i];
                if (q && q.c === foe && q.t !== 'K' && q.t !== 'V') { if (n % 2 === 0) G.st.b[i] = null; n++; }
              }
              R0.rende = 1;
              banner('受 降', '降卒解甲 · 半数离场', '', 2400);
              toast('仁德在身 · 秦军半数解甲');
              G.legal = E.legalMoves(G.st); syncUI(); draw();
            } },
          { label: sur[3], desc: '秦军死战不退；我军全军多走一格，然失仁德', cb: () => {
              R0.rende = 0; R0.attack2 = me;
              banner('不 受 降', '降者尽诛 · 我军死战', 'red', 2400);
              toast('全军多走一格 · 已失仁德之名');
              G.legal = E.legalMoves(G.st); syncUI(); draw();
            } }
        ]);
      }, 900);
    }
    /* 薛城会盟、分封诸侯：开局一诺，换实利 */
    const VOTE = {
      stage2_b08: { t: '薛 城 会 盟', s: '诸侯齐聚薛城，共推盟主。你许下何诺，换他们出兵？',
        opts: [
          { label: '割 地 结 盟', desc: '许以地，二路诸侯解甲归我；敌两子离场', cb: () => { graceFoe(2); banner('结 盟', '割地既定 · 二路来归', 'gold', 2400); } },
          { label: '会 盟 共 击', desc: '共击暴秦；得一次「诸侯援兵」', cb: () => { grantZhuhou('r'); banner('会 盟', '诸侯援兵 · 听我号令', 'gold', 2400); } },
          { label: '暂 且 观 望', desc: '不动声色；本关无额外之利', cb: () => { toast('诸侯各怀观望'); } }
        ] },
      stage2_b25: { t: '分 封 诸 侯', s: '天下初定，裂土分封。封与不封，各有利害。',
        opts: [
          { label: '分 封 列 国', desc: '以地封诸侯；敌两子离场', cb: () => { graceFoe(2); banner('分 封', '裂土既毕 · 二军解甲', 'gold', 2400); } },
          { label: '不 封 · 专 意 东 向', desc: '不分寸土；我军全军多走一格', cb: () => { G.st.rules.attack2 = 'r'; banner('不 封', '寸土不与人 · 全军疾进', 'red', 2400); toast('全军多走一格'); G.legal = E.legalMoves(G.st); syncUI(); draw(); } }
        ] }
    };
    const vt = (!G.over && R0 && !R0.voteDone && VOTE[G.stage.id]) ? VOTE[G.stage.id] : null;
    if (vt) {
      R0.voteDone = 1;
      const sid1 = G.stage.id;
      setTimeout(() => {
        if (G.over || !G.st || !G.stage || G.stage.id !== sid1) return;
        askChoice(vt.t, vt.s, vt.opts);
      }, 900);
    }
    if (G.stage.id === 'stage2_b45' && R0) {
      toast('鸿沟之约 · 前八回合禁攻、禁技、禁越河');
    }
  }

  /* 敌方 n 子解甲离场（不动帅、诸侯） */
  function graceFoe(n) {
    const foe = G.stage.side === 'r' ? 'b' : 'r';
    const order = ['P', 'N', 'C', 'B', 'A', 'R'];
    let left = n;
    for (const t of order) {
      for (let i = 0; i < 90 && left > 0; i++) {
        const q = G.st.b[i];
        if (q && q.c === foe && q.t === t) { G.st.b[i] = null; left--; }
      }
      if (!left) break;
    }
    G.legal = E.legalMoves(G.st); syncUI(); draw();
  }

  /* 授一次诸侯援兵 */
  function grantZhuhou(c) {
    G.stage.sk = G.stage.sk || { r: {}, b: {} };
    G.stage.skn = G.stage.skn || { r: [], b: [] };
    G.stage.sk[c] = G.stage.sk[c] || {}; G.stage.skn[c] = G.stage.skn[c] || [];
    G.stage.sk[c].zhuhou = 1;
    if (!G.stage.skn[c].some(it => it.k === 'zhuhou')) G.stage.skn[c].unshift({ k: 'zhuhou', n: '诸侯援兵', t: '落一支援兵于己方半场，并埋伏应敌' });
    if (G.st.sk) { G.st.sk[c] = G.st.sk[c] || {}; G.st.sk[c].zhuhou = 1; }
    syncUI(); draw();
  }

  function startGame(opts) {

    // 非联机局不吃"房间规则"带来的地形与迷雾（防止上一局玩法跟进来）
    if (opts && opts.mode !== 'net') {
      if (G.terrFromRoom) { G.terrFromRoom = 0; G.terrOn = false; G.terrBoard = ''; G.netBoard = ''; }
      if (G.fogFromRoom) { G.fogFromRoom = 0; G.fog = false; try { localStorage.setItem(FOG_KEY, '0'); } catch (e) {} if (window.__fogPaint) window.__fogPaint(); }
    }
    Object.assign(G, opts || {});
    G.started = true;
    document.body.classList.add('playing');
    const isNetGame = G.mode === 'net' || (G.mode === 'stage' && G.pvp === 'net');
    const dock = $('chatDock'); if (dock) dock.classList.toggle('show', isNetGame);
    if (isNetGame) { chatSys('对局已接通 · 有话直说'); chatShow(false); syncSpecs(); startNetWatch(); }
    Bgm.play();
    newState();
    applyFacVars();
    try { syncSpecs(); } catch (e) {}
    $('startScreen').classList.remove('show');
    const nsEl = $('netScreen'); if (nsEl) nsEl.classList.remove('show');
    // 开场浮层收起后版式要过渡几百毫秒才稳定，期间反复校准，保证底行不被折到屏幕外
    relayout(8);
    Sfx.init();
    Sfx.gong();
    // 开局提醒：国士可正常走子
    setTimeout(() => {
      if (G.over || G.st.ply !== 0 || G.st.turn !== 'r') return;
      const gsR = gsSide();
      for (let i = 0; i < 90; i++) {
        const p = G.st.b[i];
        if (p && p.c === gsR && p.t === 'A' && !p.jx) {
          const q = posOf(i);
          floatText(q.x, q.y - CELL * .55, '国士可走 · 斜行九宫', 'rgba(255,232,170,.95)', 1.6);
          ring(q.x, q.y, CELL * .2, CELL * 1.5, 'rgba(255,226,160,.8)', .9, 2.5);
          break;
        }
      }
    }, 2300);

    if (G.fog) {
      setTimeout(() => { if (!G.over) banner('棋 · 迷雾', '敌子只见其位，不知其名', '', 2000); }, 1500);
    }
    if (G.mode === 'stage' && G.stage) {
      const s = G.stage, me = s.fr[s.side];
      banner(s.name, me.n.indexOf(me.s + ' · ') === 0 ? me.n : (me.s + ' · ' + me.n),
        s.side === 'b' ? 'black' : 'red', 2100);
      // 开局告知本关目标与特色玩法
      setTimeout(() => {
        if (G.over || G.st.ply > 2) return;
        banner('本关目标 · ' + objText(s), '执 ' + me.n + ' · ' + (s.obj && s.obj.t === 'hold' ? '守住不失将' : (s.obj && s.obj.t === 'occupy' ? '抢先占点' : '吃掉对方主帅')) + (s.limit && !(s.obj && s.obj.t === 'kill') ? ' · 限 ' + Math.ceil(s.limit / 2) + ' 手' : ''), s.side === 'b' ? 'black' : 'red', 2600);
      }, 2250);
      setTimeout(() => {
        if (G.over || G.st.ply > 6) return;
        banner('特色玩法', s.mech || ((s.fr && s.fr[s.side] ? s.fr[s.side].s : '本关') + '势力独有军令，按钮在棋盘上方'), '', 3000);
      }, 5100);
      if (!stagePvp() && G.st.turn !== G.side) setTimeout(maybeAI, 700);
    } else if (G.mode === 'ai' && G.side === 'b') {
      banner('楚歌起', '霸王先行', 'black');
      setTimeout(maybeAI, 700);
    } else {
      banner('楚汉争锋', '刘邦 · 项羽', '');
    }
  }

  function play(mv, remote) {
    if (!mv || (mv.kind !== 'mass' && mv.kind !== 'zhangliang' && mv.kind !== 'zhuhou' && mv.kind !== 'feixin' && (mv.to == null || mv.to < 0))) return;
    G.skArm = null;
    const before = G.st;
    let note = E.notation(before, mv);
    if (G.mode === 'stage' && mv.kind === 'spawn') {
      const nm = skNameOf('spawn', before.turn);
      if (nm) note = nm + ' · ' + note.replace(/^乌江渡 · /, '');
    }
    const res = E.apply(before, mv);

    G.hist.push({ st: before, log: G.log.slice(), last: G.last, posCount: Object.assign({}, G.posCount) });
    G.st = res.state;
    if (netPlay() && G.netClock && G.netClock.on) G.clockLeft = G.netClock.sec;
    if (mv.from >= 0 && mv.to >= 0) G.last = { from: mv.from, to: mv.to, kind: mv.kind };
    G.sel = -1; G.hints = []; G.spawnMode = false;
    if (G.mode === 'stage' && res.events.some(e => e.type === 'capture' && e.own)) G.stageFriendly = true;

    // 典故事件：一局最多两次，随机降临
    const tmpBefore = countTemp(before);
    const evNew = rollHere();
    if (tmpBefore > 0 && countTemp(G.st) === 0) {
      setTimeout(() => {
        if (!G.over) floatText(W * .5, H * .44, '约和期满 · 归子退场', 'rgba(196,220,238,.92)', 1.25);
      }, 520);
    }
    G.legal = E.legalMoves(G.st);

    const isSkill = ['mass', 'spawn', 'teleport', 'flying', 'ally', 'vlock', 'vshield', 'zhangliang', 'dblpick', 'jixin'].indexOf(mv.kind) >= 0 ||
      res.events.some(e => e.type === 'copy' || (e.type === 'capture' && e.own));
    G.log.push({ c: before.turn, t: note, skill: isSkill });

    // —— 彩蛋：霸王自食最后一卒 ——
    const ateOwnPawn = res.events.some(e => e.type === 'capture' && e.own && e.piece && e.piece.t === 'P' && e.piece.c === 'b')
      && E.count(G.st, 'b', 'P') === 0;
    if (ateOwnPawn) {
      const an = achUnlock('egg_soldier');
      setTimeout(() => {
        if (G.over) return;
        banner('士卒皆散', '孤独前行', 'black', 2600);
        Sfx.fall();
        floatText(W * .5, H * .42, '士卒皆散，孤独前行。', 'rgba(206,190,238,.95)', 2.2);
        if (an) setTimeout(() => toast('成就达成 · 孤家寡人'), 1500);
      }, 620);
    }

    // —— 楚歌：久战不下 ——
    const hadCap = res.events.some(e => e.type === 'capture');
    G.quiet = hadCap ? 0 : (G.quiet || 0) + 1;
    if (G.quiet >= 24) {
      if (!Sfx.chugeOn && Sfx.on) {
        Sfx.chugeStart();
        toast('久战不决 · 四面楚歌渐起');
        if (achUnlock('egg_chuge')) setTimeout(() => toast('成就达成 · 四面楚歌'), 2600);
      }
    } else Sfx.chugeStop();

    const nowT0 = performance.now();
    startAnims(mv, res, nowT0);
    const mainAnim = G.anims.find(a => !a.pop && a.to === mv.to);
    handleEvents(before, mv, res, mainAnim ? Math.max(0, mainAnim.dur * .8) : (mv.kind === 'mass' ? 200 : 0));

    // 渡河蓄势提示
    if (!before.charge && G.st.charge) {
      const bk = E.findK(G.st, 'b');
      if (bk >= 0) {
        const p = posOf(bk);
        floatText(p.x, p.y - CELL * .5, '乌江渡 · 蓄势已成', 'rgba(190,170,255,1)', 1.5);
        ring(p.x, p.y, CELL * .2, CELL * 1.7, 'rgba(160,130,255,.85)', .8, 2.5);
      }
    }

    if (res.events.some(e => e.type === 'dblstep')) setTimeout(() => { if (!G.over) toast('狂飙未歇 · 此子再走一步'); }, 420);

    // 技能卡高亮
    if (res.events.some(e => e.type === 'copy')) { flashCard('skCopy'); flashCard('skAdvisor'); }
    if (res.events.some(e => e.type === 'spawn')) flashCard('skSpawn');
    const gsC2 = gsSide();
    if (gsC2 && res.events.some(e => e.type === 'capture' && e.piece && e.piece.t === 'A' && e.piece.c === gsC2)) flashCard('skAdvisor');

    const info = describe(before, mv, res);
    if (info && info.kill) { G.lastKill = info.kill; G.lastKillBy = before.turn; }
    if (info) {
      banner(info.name, info.sub, info.tone, info.dur || 1800);
    }

    vassalBeat(before, mv, res);

    if (evNew) {
      const go = () => { if (!G.over) showEvent(evNew); };
      if (info) setTimeout(go, 1450); else go();
    }

    // 将军闪屏
    const oppK = E.findK(G.st, E.opp(before.turn));
    if (oppK >= 0 && E.attacked(G.st, oppK, before.turn)) {
      flagT = 1; flagColor = 'rgba(192,36,44,1)'; Sfx.check();
    }

    const h = E.hash(G.st);
    G.posCount[h] = (G.posCount[h] || 0) + 1;
    // 记录该局面形成时「谁被将」，用于分辨长将（犯规方负）与单纯重复（和）
    const chkR = E.findK(G.st, 'r'), chkB = E.findK(G.st, 'b');
    const inChk = (chkR >= 0 && E.attacked(G.st, chkR, 'b')) ? 'r'
      : (chkB >= 0 && E.attacked(G.st, chkB, 'r')) ? 'b' : null;
    (G.repLog[h] = G.repLog[h] || []).push(inChk);

    if ((G.mode === 'net' || (G.mode === 'stage' && G.pvp === 'net')) && G.net) {
      // 房主要把「对手走的那一手」再转给旁观者；客机只发自己走的
      if (!G.spectator && (G.netRole === 'host' || !remote)) {
        const wire = { from: mv.from, to: mv.to, kind: mv.kind, ply: before.ply };
        if (mv.swaps) wire.swaps = mv.swaps;
        netSend({ type: 'move', mv: wire });
      }
      // 事件只由主机掷，无论这一手是谁走的都要同步给客机
      if (G.pendingEv && G.netRole === 'host') {
        netSend({ type: 'event', id: G.pendingEv.id });
        G.pendingEv = null;
      }
    }

    if (G.mode === 'stage') stageAfterMove(mv, res);
    syncUI();
    draw();
    stageEvBeat();

    const stt = E.status(G.st);
    if (stt !== 'playing') { endGame(stt); return; }
    if (checkStageObjective()) return;
    if (G.stage && G.stage.limit && G.st.ply >= G.stage.limit) {
      banner('师老兵疲', '速攻未成 · 后援不继', 'gold', 2200);
      const lose = G.stage ? G.stage.side : (mySide() || G.side);
      endGame(lose === 'b' ? 'red_win' : 'black_win', '限手已尽 · 师老兵疲');
      return;
    }
    if (G.posCount[h] >= 3) {
      const rec = G.repLog[h] || [];
      const first = rec[0];
      if (first && rec.every(x => x === first)) {
        // 同一方屡屡被将 → 对方长将不变，判长将者负
        const offender = first === 'r' ? 'b' : 'r';
        banner('长将判负', '一将再将 · 变招为贵', 'gold', 2400);
        endGame(offender === 'r' ? 'black_win' : 'red_win', '长将不变 · 判负');
        return;
      }
      endGame('draw', '三次重复局面');
      return;
    }
    if (G.st.ply >= 200) { endGame('draw'); return; }
    maybeAI();
  }

  function countTemp(st) {
    let n = 0;
    for (let i = 0; i < 90; i++) if (st.b[i] && st.b[i].temp && st.b[i].exp) n++;
    return n;
  }

  // 掷出典故（联机仅房主掷，结果广播给对手）
  function rollHere() {
    if (!G.events) return null;
    const roller = G.mode !== 'net' || G.netRole === 'host';
    if (!roller) return null;
    const ev = E.rollEvent(G.st);
    if (ev) G.pendingEv = ev;
    return ev;
  }

  // 同一典故，三种场合三套说法：剧情 / 本地多人 / 联机
  function evMeta(id) {
    const base = E.EVENTS[id] || { name: '典故', tone: 'gold', desc: '' };
    const t = E.EV_TXT && E.EV_TXT[id];
    const k = (G.mode === 'stage' || G.stage) ? 'story' : (G.mode === 'net' ? 'net' : 'multi');
    const p = t && t[k];
    return { name: (p && p[0]) || base.name, desc: (p && p[1]) || base.desc, tone: base.tone };
  }

  function showEvent(ev) {
    const m = stageEvMeta(ev) || evMeta(ev.id);
    Sfx.event();
    banner(m.name, m.desc, 'event', 2400);
    const q = $('eventbar');
    if (q) { q.classList.remove('flash'); void q.offsetWidth; q.classList.add('flash'); }
    // 事件即时改局：敖仓进兵 / 大风错位 等
    const notes = (G.st.event && G.st.event.notes) || [];
    for (const nt of notes) {
      const o = posOf(nt.at);
      ring(o.x, o.y, CELL * .15, CELL * 1.4, 'rgba(240,214,150,.9)', .9, 2.4);
      burst(o.x, o.y, 'rgba(244,220,160,1)', 12, .8);
      floatText(o.x, o.y - CELL * .45, nt.txt, 'rgba(248,228,178,.98)', 1.5, 0, CELL * .16);
    }

    // 临阵归队之子的落位光效
    for (let i = 0; i < 90; i++) {
      const pc = G.st.b[i];
      if (pc && pc.temp) {
        const o = posOf(i);
        ring(o.x, o.y, CELL * .18, CELL * 1.45, 'rgba(140,215,255,.9)', .9, 2.4);
        burst(o.x, o.y, 'rgba(150,222,255,1)', 12, .8);
      }
    }
    // 张良借箸：把楚军下一步意图点出来
    if (ev.id === 'jiezhu' && G.st.turn === 'r') {
      try {
        const hint = AI.pickMove(G.st, AI.LEVELS.normal);
        if (hint) {
          const o = posOf(hint.to);
          ring(o.x, o.y, CELL * .16, CELL * 1.45, 'rgba(150,220,255,.95)', 1.2, 2.6);
          floatText(o.x, o.y - CELL * .5, '敌意在此', 'rgba(190,232,255,.98)', 2.0, 0, CELL * .16);
        }
      } catch (e) { /* 提示失败不影响对局 */ }
    }
    // 典故到手后立刻刷新两侧按钮（否则张良筹谋／纪信等按钮会停在灰色不可用）
    syncSkillbar();
  }

  function maybeAI() {
    if (sim.on) return;
    if ((G.mode !== 'ai' && G.mode !== 'stage') || G.over) return;
    if (stagePvp()) return;
    if (G.st.turn === G.side) return;
    G.busy = true; G.thinking = true;
    const token = ++G.aiToken;
    syncUI();
    setTimeout(() => {
      if (token !== G.aiToken) return;
      let mv = null;
      try {
        const lv = AI.LEVELS[G.level] || AI.LEVELS.normal;
        const aib = (G.mode === 'stage' && G.stage) ? ((G.stage.ru && G.stage.ru.ai) || G.stage.aib || '') : '';
        const opt = Object.assign({}, lv);
        if (aib === 'flank') opt.flank = 1; else if (aib) opt.style = aib;
        mv = AI.pickMove(G.st, opt);
      } catch (e) { console.warn(e); }
      G.busy = false; G.thinking = false;
      if (mv) play(mv, true);
      else syncUI();
    }, 240);
  }

  function endGame(res, note) {
    G.over = true;
    // 联机：房主按开关轮换执色，下一局自动换边
    if (G.mode === 'net' && G.netRole === 'host' && typeof netRotate !== 'undefined' && netRotate) {
      netSide = oppSide(netSide); saveNetPref(); paintNetSide();
    }
    G.busy = false;
    Sfx.chugeStop();

    /* —— 成就结算 —— */
    const got = [];
    const win = res === 'red_win' ? 'r' : res === 'black_win' ? 'b' : null;
    if (win) {
      if (G.lastKill && G.lastKillBy === win) { const a = achUnlock(G.lastKill); if (a) got.push(a.n); }
      if (G.mode === 'stage' && G.stage && win === G.stage.side) {
        const sdef = G.stage;
        const a = achUnlock(sdef.id); if (a) got.push('通关 ' + a.n);
        // 特典：不用军令
        let usedSk = false;
        if (sdef.sk) {
          for (const c of ['r', 'b']) {
            const g0 = sdef.sk[c] || {};
            for (const k in g0) {
              const now = (G.st.sk && G.st.sk[c] && G.st.sk[c][k]) || 0;
              if (now < g0[k]) usedSk = true;
            }
          }
        }
        if (!usedSk) { const b2 = achUnlock('sp_noskill'); if (b2) got.push(b2.n); }
        if (sdef.id === 'stage_julu' && G.st.ply <= 24) { const b3 = achUnlock('sp_julu'); if (b3) got.push(b3.n); }
        if (sdef.id === 'stage_wujiang') { const b4 = achUnlock('sp_wujiang'); if (b4) got.push(b4.n); }
        if (sdef.id === 'stage_chenggao' && E.count(G.st, 'r', 'R') === 2) {
          const b5 = achUnlock('sp_chenggao'); if (b5) got.push(b5.n);
        }
        if (sdef.id === 'stage_baideng' && E.count(G.st, 'r', 'R') === 2) {
          const b6 = achUnlock('sp_baideng'); if (b6) got.push(b6.n);
        }
        if (pfMet(sdef)) {
          const bp = achUnlock('pf_' + sdef.id);
          if (bp) got.push('完美 · ' + sdef.name);
          setTimeout(() => { if (!G.over) return; }, 0);
        }
      }
      if (G.mode === 'ai' && G.level === 'hard') {
        const a = achUnlock(G.side === 'r' ? 'hard_red' : 'hard_black');
        if (a) got.push(a.n);
      }
    }
    const vs = G.vs || {};
    if (G.st.v && G.st.v.on) {
      if ((vs.ally || 0) >= 2 && (vs.used || 0) >= 2) { const a = achUnlock('vas_ally2'); if (a) got.push(a.n); }
      if (win && vs.killed && !vs.ally) { const a = achUnlock('vas_kill'); if (a) got.push(a.n); }
      if (win && vs.ally && vs.defected) { const a = achUnlock('vas_defect'); if (a) got.push(a.n); }
    }
    const achBox = $('endAch');
    if (achBox) achBox.innerHTML = got.length ? '<span>成就达成</span>' + got.join(' · ') : '';

    const big = $('endBig'), sm = $('endSm');
    const FR2 = G.stage ? G.stage.fr : null;
    const winName = c => (FR2 ? FR2[c].s : (c === 'r' ? '汉' : '楚')) + ' 胜';
    if (res === 'red_win') {
      big.textContent = winName('r'); big.className = 'big red';
      sm.textContent = FR2 ? FR2.r.n + ' · ' + mateCall('r')[1] : '国士无双 · 大风起兮';
    } else if (res === 'black_win') {
      big.textContent = winName('b'); big.className = 'big black';
      sm.textContent = FR2 ? FR2.b.n + ' · ' + mateCall('b')[1] : '力拔山兮 · 气盖世';
    }
    else { big.textContent = '和 局'; big.className = 'big'; sm.textContent = '三复其局 · 胜负未分'; }
    if (note) sm.textContent = note;
    Sfx.win();
    syncUI();
    const endTok = G.aiToken;
    setTimeout(() => {
      // 若这中间玩家已点「退出对局」，就不要再把结算面板弹回来
      if (G.aiToken === endTok && !$('startScreen').classList.contains('show')) $('endScreen').classList.add('show');
    }, 620);
  }

  /* ============================ 楚汉大势 ============================ */
  const MVAL = { K: 0, R: 9, C: 4.5, N: 4, B: 2, A: 2, P: 1, Y: 2.6, L: 3.6 };

  function posture() {
    const st = G.st;
    let s = 0;
    for (let i = 0; i < 90; i++) {
      const p = st.b[i];
      if (!p || p.c === 'n') continue;
      s += (p.c === 'r' ? 1 : -1) * (MVAL[p.t] || 0);
      if (p.t === 'P') {
        const y = (i / 9) | 0;
        if (p.c === 'r' && y >= 5) s += .35;
        if (p.c === 'b' && y <= 4) s -= .35;
      }
    }
    // 国士在阵（仅汉方有此谋主）
    const gsE = gsSide();
    if (gsE) s += (E.count(st, gsE, 'A') > 0 ? 1.4 : -1.3) * (gsE === 'r' ? 1 : -1);
    // 霸王所向（仅楚方霸王）
    const bk = E.findK(st, 'b');
    if (bk >= 0 && facOf('b') === '楚') {
      const y = (bk / 9) | 0;
      if (y <= 4) s -= 1.5;
      if (y <= 2) s -= 2.2;
    }
    // 将军
    const rk = E.findK(st, 'r');
    if (rk >= 0 && E.attacked(st, rk, 'b')) s -= 1.4;
    const bk2 = E.findK(st, 'b');
    if (bk2 >= 0 && E.attacked(st, bk2, 'r')) s += 1.2;
    // 典故偏向
    const ev = E.evActive(st);
    if (ev) s += ({
      xiaohe: 1.0, chuge: .9, fanzeng: -1.0, duandao: 0, yuehe: 0,
      fanjian: .8, zhangliang: .7, jixin: .5, shimian: .7, pengyue2: .4, yingbu2: .5,
      pengcheng2: -.9, guling: -.7, bashou: -.8, aocang: 0, dafeng: 0
    }[ev.id] || 0);
    return s;
  }

  function moodText(p) {
    const L = facOf('r'), R = facOf('b');
    if (p >= .655) return [L + ' · 优势', 'r'];
    if (p >= .545) return [L + ' · 略占上风', 'r'];
    if (p > .455) return ['势均力敌', ''];
    if (p > .345) return [R + ' · 略占上风', 'b'];
    return [R + ' · 优势', 'b'];
  }

  let moodPrev = .5;

  function syncMood() {
    const card = $('moodCard');
    if (!card) return;
    card.style.display = (G.mood && !fogOn()) ? '' : 'none';
    if (!G.mood || fogOn()) return;
    const st = posture();
    const p = 1 / (1 + Math.exp(-st / 7.5));
    const left = Math.max(4, Math.min(96, p * 100));
    const [txt, lead] = moodText(p);
    const ttl = $('moodTitle'), mL = $('moodL'), mR = $('moodR');
    const fL = facOf('r'), fR = facOf('b');
    if (ttl) ttl.textContent = (fL + ' · ' + fR + ' 大 势');
    if (mL) mL.textContent = fL;
    if (mR) mR.textContent = fR;
    const fill = $('moodFill'), knob = $('moodKnob'), bar = $('moodBar');
    fill.style.width = left + '%';
    knob.style.left = left + '%';
    $('moodTx').textContent = txt;
    bar.className = 'mood ' + (lead ? 'lead-' + lead : '');
    if (Math.abs(p - moodPrev) > .07) {
      bar.classList.remove('swing');
      void bar.offsetWidth;
      bar.classList.add('swing');
    }
    moodPrev = p;
  }

  /* ============================ UI 同步 ============================ */
  function syncUI() {
    const t = G.st.turn;
    const tb = $('turnbar');
    tb.classList.toggle('black', t === 'b');
    const bf = document.querySelector('.board-frame');
    if (bf) {
      bf.classList.toggle('turn-red', t === 'r' && !G.over);
      bf.classList.toggle('turn-black', t === 'b' && !G.over);
    }
    const FR = G.stage ? G.stage.fr : null;
    const strip = (n) => String(n || '').replace(/^\s*[^·]{1,4}·\s*/, '');
    const nameR = FR ? strip(FR.r.n) : '刘邦', nameB = FR ? strip(FR.b.n) : '项羽';
    const nR = $('turnWhoR'), nB = $('turnWhoB');
    if (nR) nR.textContent = nameR;
    if (nB) nB.textContent = nameB;
    const avR = $('avR'), avB = $('avB');
    if (avR) avR.textContent = (FR && FR.r.s) ? FR.r.s.charAt(0) : '汉';
    if (avB) avB.textContent = (FR && FR.b.s) ? FR.b.s.charAt(0) : '楚';
    const cr = $('pchipR'), cb = $('pchipB');
    if (cr) cr.classList.toggle('act', !G.over && t === 'r');
    if (cb) cb.classList.toggle('act', !G.over && t === 'b');
    const tw0 = $('turnWho');
    if (tw0) tw0.textContent = G.spectator
      ? ((t === 'r' ? '红方行棋' : '黑方行棋') + ' · 旁观')
      : (t === 'r' ? '红方 · ' + nameR : '黑方 · ' + nameB);
    const tw1 = $('turnMode'); if (tw1 && G.spectator) tw1.textContent = '联机 · 旁观';
    const pRT = $('pRTitle'), pBT = $('pBTitle');
    const shortN = function (c) {
      const f = FR && FR[c]; if (!f) return '';
      const pre = f.s + ' · ';
      return f.n.indexOf(pre) === 0 ? f.n.slice(pre.length) : f.n;
    };
    if (pRT) pRT.textContent = FR ? shortN('r') : '刘邦（汉）';
    if (pBT) pBT.textContent = FR ? shortN('b') : '项羽（楚）';
    renderSideSkills();
    let hint = '行棋中';
    const bking = E.findK(G.st, 'b');
    const bky = bking >= 0 ? ((bking / 9) | 0) : 9;
    const bkInRed = bky <= 2;
    if (!G.over && t === 'r' && bky <= 4) {
      const bf2 = (G.mode === 'stage') ? facOf('b') : '霸王';
      hint = bkInRed ? (bf2 + '入宫 · 护驾！') : (bf2 + '渡河 · 护驾！');
    }
    if (G.over) hint = '对局结束';
    else if (sim.on) hint = '演策推演中 · 未落子';
    else if (G.thinking) hint = (G.mode === 'stage')
      ? (facOf(G.st.turn) + '思量中…')
      : (((G.mode === 'ai') && G.side === 'b') ? '汉军思量中…' : '霸王思量中…');
    else if (G.mode === 'net' && t !== G.netColor) hint = '等待对手落子';
    else if (!G.over && t === 'b' && G.st.kFrozen) hint = '食己子滞将 · 此手只可动他子';
    else if (!G.over && t === 'b' && G.st.kDiag) hint = '斜出须歇 · 此手只可直走一格';
    else if (G.spawnMode) hint = '择本方底线空格落卒';
    else if (G.mode === 'ai' || G.mode === 'stage') hint = t === G.side ? '轮到你走' : '对手应招';
    $('turnHint').textContent = hint;
    $('turnMode').textContent = modeLabel();
    const sLeft = (G.stage && G.stage.limit) ? Math.max(0, Math.ceil((G.stage.limit - G.st.ply) / 2)) : null;
    $('turnMode').style.color = (sLeft !== null && sLeft <= 5) ? '#e0713f' : '';

    // 诸侯王卡片
    const vc = $('vCard');
    if (vc) {
      const vst = G.st.v;
      const showV = !!(vst && vst.on) && G.mode !== 'stage';
      vc.style.display = showV ? '' : 'none';
      if (showV) {
        const alive = E.vIdx(G.st) >= 0;
        const own = vst.owner;
        const fogV = fogOn() && !fogRevealActive() && (!own || own !== fogSide());
        const tag = $('vTag');
        let cls = 'vtag', txt = '中立';
        if (!alive) { txt = '已亡'; }
        else if (own === 'r') { cls = 'vtag r'; txt = '附汉'; }
        else if (own === 'b') { cls = 'vtag b'; txt = '附楚'; }
        if (fogV && alive) { txt = '归属未明'; cls = 'vtag'; }
        tag.textContent = txt;
        tag.className = cls;
        $('vName').textContent = (fogV && alive) ? '诸侯 · 迷雾' : (E.VNAME[vst.variant] || '诸侯');
        const mine = own && (G.mode === 'net' ? own === G.netColor
          : (G.mode === 'ai' || G.mode === 'stage' ? own === G.side : true));
        const left = own ? (2 - (vst.used[own] || 0)) : 2;
        $('vUses').textContent = !alive ? '—' : fogV ? '奇谋 ？ / 2' : (own ? ('奇谋 ' + left + ' / 2') : '奇谋 2 / 2（待盟）');
        const bits = [];
        if (!alive) bits.push('诸侯已移出棋盘');
        else if (!own) bits.push('可约盟，可袭杀');
        else if (mine) bits.push('轮到我方，可号令');
        else bits.push('对方掌控中');
        if (alive && vst.shield) bits.push('缓兵待发（等敌一谋）');
        if (alive && vst.lock) bits.push('锁路 ' + Math.max(1, Math.ceil((vst.lock.until - G.st.ply) / 2)) + ' 回合');
        if (alive && vst.cdT > G.st.ply) bits.push('奇谋冷却');
        if (alive && vst.seal.r > G.st.ply) bits.push('红技受封');
        if (alive && vst.seal.b > G.st.ply) bits.push('黑技受封');
        if (alive && vst.shiji && !vst.free) bits.push('择主已过');
        if (alive && vst.free) bits.push('择主在身 · 约盟免价');
        if (alive && own && vst.idle[own] >= 1) bits.push('将离心');
        $('vState').textContent = (fogV && alive) ? '迷雾之下 · 或观望，或已暗通一方' : bits.join(' · ');
        $('vNote').textContent = (fogV && alive) ? '敌子只见其位，诸侯之心难测'
          : (alive ? (own ? (mine ? '诸侯听令：藩旗锁路 / 诸侯缓兵' : '诸侯在敌手，慎防其谋')
            : '诸侯观望，可拉拢或剪除') : '翦除藩邦 · 列国无主');
        vc.classList.toggle('hot', !!own && !!mine && !G.over);
      }
    }

    const evn = E.evActive(G.st);
    const bar = $('eventbar');
    if (bar) {
      if (!G.events) {
        bar.className = 'eventbar off';
      } else if (evn && !G.over) {
        const m = stageEvMeta(evn) || evMeta(evn.id);
        bar.className = 'eventbar show ' + (m.tone || '');
        $('evName').textContent = m.name;
        $('evDesc').textContent = m.desc;
        $('evCd').textContent = '余 ' + Math.max(1, Math.ceil((evn.until - G.st.ply) / 2)) + ' 回合';
      } else {
        bar.className = 'eventbar idle';
        $('evName').textContent = '楚汉相持';
        $('evDesc').textContent = G.over ? '' : '典故未起 · 静候天时';
        $('evCd').textContent = '';
      }
    }

    $('stPly').textContent = '第 ' + Math.floor(G.st.ply / 2 + 1) + ' 手';
    $('stMode').textContent = modeLabel();
    $('stState').textContent = G.over ? '已终局' : (G.thinking ? '思考中' : '对弈中');
    const bRow = $('stBoardRow'), tRow = $('stTerrRow');
    if (bRow) {
      const bd = G.mode === 'stage' ? (G.stage && G.stage.bd) : (terrActive() ? BOARD_BY_ID[G.terrBoard] : null);
      bRow.style.display = bd ? '' : 'none';
      if (bd) $('stBoard').textContent = bd.name;
    }
    if (tRow) {
      const zs = (G.mode === 'stage' && G.stage && G.stage.zones) ? G.stage.zones : null;
      const showT = !!(G.mode === 'stage' ? !!(zs && zs.length) : terrActive());
      tRow.style.display = showT ? '' : 'none';
      if (showT) {
        if (zs) $('stTerr').textContent = zs.map(z => z.n + ' ' + z.c.length + ' 格').join(' · ');
        else {
          const bt = BOARD_BY_ID[G.terrBoard];
          $('stTerr').textContent = boardRuleText(G.terrBoard) || '无地形';
        }
      }
    }

    // 剧本特色玩法
    const mRow = $('stMechRow'), mEl = $('stMech');
    if (mRow && mEl) {
      const mf = (G.mode === 'stage' && G.stage) ? (G.stage.mech || '') : '';
      mRow.style.display = mf ? '' : 'none';
      if (mf) { mEl.textContent = mf.replace(/｜/g, ' · '); mEl.title = mf; }
    }

    // 剧本目标
    const objRow = $('stObjRow'), objEl = $('stObj');
    const OB = stageObjNow();
    if (objRow && objEl) {
      objRow.style.display = OB ? '' : 'none';
      if (OB) {
        if (OB.t === 'hold') {
          const left = Math.max(0, Math.ceil(((OB.n || 0) - G.st.ply) / 2));
          objEl.textContent = '守满 ' + Math.ceil((OB.n || 0) / 2) + ' 手 · 余 ' + left;
        } else if (OB.t === 'occupy') {
          objEl.textContent = OB.only === 'K' ? ((G.stage && G.stage.esc) ? '帅抵左上出口' : '将抵江东渡口') : '占点取胜 · 敖仓';
        } else if (OB.t === 'wipe') objEl.textContent = '全歼敌军';
        else objEl.textContent = (G.stage.limit ? '限 ' + Math.ceil(G.stage.limit / 2) + ' 手内斩将' : '斩将取胜');
        // 鸿沟：禁攻/禁技阶段给出剩余手数，免得以为技能或攻击坏了
        const R0 = G.st.rules || {};
        if (R0.attackBan > (G.st.ply || 0)) {
          const leftHands = Math.ceil((R0.attackBan - G.st.ply) / 2);
          objEl.textContent += ' ｜ 约未破 · 禁攻禁技 余 ' + leftHands + ' 手';
        }
      }
    }
    syncStageBar();
    // 剧情局：演策按钮文案随势力（张楚／秦／楚……不叫汉营）
    if (G.mode === 'stage' && G.stage) {
      const sb = $('btnSim');
      if (sb) {
        const tag = (G.stage.fr && G.stage.fr.r.s !== '汉') ? '演策' : '汉营演策';
        sb.textContent = sim.on ? '演策中 · 点此退出'
          : (stageSimOff() ? tag + ' · 本关不设'
            : tag + ' · 推演' + (G.simLeft > 0 ? '（余 ' + G.simLeft + ' 次）' : ''));
        sb.classList.toggle('on', sim.on);
      }
    }

    // 阵亡
    renderGrave('graveRed', 'r');
    renderGrave('graveBlack', 'b');

    // 棋谱
    const rows = $('logRows');
    let html = '';
    for (let i = 0; i < G.log.length; i += 2) {
      const a = G.log[i], b = G.log[i + 1];
      const cls = (a && a.skill) || (b && b.skill) ? ' row skill-move' : ' row';
      html += '<div class="' + cls.trim() + '"><span class="n">' + (i / 2 + 1) + '</span>' +
        '<span class="r">' + esc(fogMask(a)) + '</span>' +
        '<span class="b">' + esc(fogMask(b)) + '</span></div>';
    }
    rows.innerHTML = html;
    rows.scrollTop = rows.scrollHeight;

    syncSkillbar();
    syncMood();
  }

  function esc(s) { return String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

  // 迷雾中的敌方着法：只报“迷雾”，不报棋子
  function fogMask(e) {
    if (!e) return '';
    if (G.mode === 'net' && fogOn() && !fogRevealActive() && e.c !== fogSide()) return '· 迷雾 ·';
    return e.t;
  }

  function renderGrave(id, c) {
    const el = $(id);
    let html = '';
    const order = ['R', 'N', 'C', 'B', 'A', 'P', 'K'];
    for (const t of order) {
      const n = G.st.dead[c][t] || 0;
      for (let i = 0; i < n; i++) html += '<span class="gp ' + c + '">' + E.CN[t][c] + '</span>';
    }
    el.innerHTML = html || '<span style="font-size:11px;color:rgba(156,143,121,.6)">尚无</span>';
  }

  function fogTag() {
    if (!fogOn()) return '';
    return ' · 迷雾' + (fogRevealActive() ? '（洞察余 ' + fogRevLeft() + ' 回合）' : '');
  }

  function modeLabel() {
    if (G.mode === 'stage' && G.stage) {
      let s = '剧情 · ' + G.stage.name;
      if (G.stage.limit) {
        const left = Math.max(0, Math.ceil((G.stage.limit - (G.st ? G.st.ply : 0)) / 2));
        s += ' · 余 ' + left + ' 手';
      }
      return s + fogTag();
    }
    if (G.mode === 'stage') return '剧情 ·' + fogTag();
    if (G.mode === 'ai') return '人机 · ' + ({ easy: '简单', normal: '普通', hard: '困难' }[G.level] || '普通') + fogTag();
    let base;
    if (G.mode === 'local') base = '本地双人';
    else base = '联机对战';
    return base + fogTag();
  }

  let sideSkillKey = '';
  function renderSideSkills() {
    const stg = (G.mode === 'stage' && G.stage) ? G.stage : null;
    const gsC = gsSide();
    const adv = !!(G.st && E.count(G.st, gsC, 'A') > 0);
    const deadRed = (G.st && gsC) ? ['R', 'N', 'C', 'B', 'P'].reduce((a, t2) => a + ((G.st.dead[gsC] || {})[t2] || 0), 0) : 0;
    const bk = G.st ? E.findK(G.st, 'b') : -1;
    const crossed = bk >= 0 && ((bk / 9) | 0) <= 4;
    const pcount = G.st ? E.count(G.st, 'b', 'P') : 0;
    const charged = !!(G.st && G.st.charge);
    const stgCopy = !!stg;
    const hanSkills = [
      { ic: '士', b: stgCopy ? '多多益善' : '国士无双',
        s: stgCopy ? (adv ? '帅前独士 · 吃子即点兵' : '士已阵亡 · 点兵仍继')
                   : (adv ? '帅前独士，韩信在阵' : '士已阵亡 · 谋断') },
      { ic: '兵', b: '韩信点兵',
        s: stgCopy ? (deadRed ? '只召汉兵 · 册空补兵（存 ' + deadRed + '）' : '吃子即补一兵')
                   : (adv ? (deadRed ? '可复生亡子 ' + deadRed + ' 枚' : '吃子可复生同类亡子') : '国士已亡，无法复生') }
    ];
    const chuSkills = [
      { ic: '楚', b: '破釜沉舟', s: '一步之内，诸卒齐进一格' },
      { ic: '霸', b: '霸王举鼎', s: '九宫之内任意腾挪，可入红宫' },
      { ic: '拔', b: '拔山盖世', s: '将可食己方之子' },
      { ic: '渡', b: '乌江渡', s: pcount >= 5 ? '黑卒已满五枚' : charged ? ('蓄势已成 · 楚地可落一卒（余 ' + (5 - pcount) + '）') : (crossed ? '势已用尽 · 须退回半场再渡' : '将须渡河方可蓄势') }
    ];
    const key = (stg ? stg.id : 'std') + '|' + (G.st ? JSON.stringify(G.st.sk || {}) : '') + '|' + (G.st && G.st.event ? G.st.event.id : '')
      + '|' + (adv ? 1 : 0) + deadRed + '|' + pcount + (charged ? 'c' : '') + (crossed ? 'x' : '');
    if (key === sideSkillKey) return;
    sideSkillKey = key;
    const build = (side, el) => {
      if (!el) return;
      const fr = stg && stg.fr ? stg.fr[side] : null;
      const fac = fr ? fr.s : (side === 'r' ? '汉' : '楚');
      const items = [];
      if (stg) {
        ((stg.allow && stg.allow[side]) || []).forEach(k => {
          const d = SKILL_DEF[k]; if (!d) return;
          let sub = d.pas || d.t || '';
          if (k === 'guoshi') sub = adv ? '帅前独士 · 吃子即点兵' : '士已阵亡 · 点兵仍继';
          if (k === 'hancy') sub = stg.sim === false ? '本关推演关闭' : '推演：查看推荐走法';
          if (k === 'bashou') sub = '每三回合，红帅暴露则锁一回合';
          items.push({ ic: d.ic, b: (k === 'guoshi' ? '多多益善' : d.n), s: sub });
        });
      } else if (fac === '汉') hanSkills.forEach(x => items.push(Object.assign({}, x)));
      else if (fac === '楚') chuSkills.forEach(x => items.push(Object.assign({}, x)));
      const list = stg ? stageSkillList(side) : [];
      const names = list.map(x => x.n);
      for (let i = items.length - 1; i >= 0; i--) if (names.indexOf(items[i].b) >= 0) items.splice(i, 1);
      list.forEach(x => items.push({ ic: (fr && fr.g) || '令', b: x.n, s: x.t, cnt: x.ev ? '典故' : ('余 ' + x.left) }));
      if (!items.length) items.push({ ic: '—', b: '本关无军令', s: '凭棋力破局', none: true });
      el.innerHTML = items.map(x =>
        '<div class="skill ' + side + (x.none ? ' none' : '') + '">' +
        '<div class="ic">' + esc(x.ic) + '</div>' +
        '<div class="tx"><b>' + esc(x.b) + '</b><span>' + esc(x.s) +
        (x.cnt ? ' <span class="cnt">' + esc(x.cnt) + '</span>' : '') + '</span></div></div>').join('');
    };
    build('r', $('redSkills'));
    build('b', $('blackSkills'));
  }

  function skNameOf(kind, color) {
    const s = G.stage;
    if (!s || !s.allow) return null;
    const al = s.allow[color] || [];
    if (kind === 'copy') {
      if (al.indexOf('guoshi') < 0) return null;
      return (G.mode === 'stage') ? '多多益善' : '国士无双';
    }
    if (kind === 'mass') return al.indexOf('chongfeng') >= 0 ? '楚兵冲锋' : null;
    if (kind === 'own') return al.indexOf('zichi') >= 0 ? '自吃开路' : null;
    if (kind === 'spawn') {
      // 优先用本关 skn 里的正式技能名（关中发卒 / 甬道增援 / 齐地征卒 / 控弦增援）
      const lst = (s.skn && s.skn[color]) || [];
      const hit = lst.find(it => it.k === 'spawn');
      if (hit && hit.n) return hit.n;
      const f = facOf(color);
      return f === '秦' ? '徭役增卒' : f === '匈奴' ? '控弦增援' : f === '淮南' ? '蜂起聚众'
        : f === '张楚' ? '流民从军' : f === '楚' ? '乌江渡' : '增卒';
    }
    return null;
  }

  // 国士（韩信）只属汉：剧本里没有汉时返回空串，绝不再回落到红方
  function gsSide() {
    const r = (G.st && G.st.rules) ? G.st.rules.guoshi : undefined;
    if (typeof r === 'string') return r;
    return G.mode === 'stage' ? '' : 'r';
  }
  function facOf(c) {
    if (G.mode === 'stage' && G.stage && G.stage.fr && G.stage.fr[c]) return G.stage.fr[c].s;
    return c === 'r' ? '汉' : '楚';
  }
  // 典故到手的临时本事：剧情模式（技能条隐藏）也要把「谋／纪／狂」按钮刷对，
  // 否则张良筹谋、纪信诳楚这类典故在剧情里点了没反应
  function syncEvButtons() {
    if (!G.st || G.over) {
      ['btnMou', 'btnJx', 'btnDbl'].forEach(id => { const e = $(id); if (e) e.style.display = 'none'; });
      return;
    }
    const myTurn = canActNow();
    const fNow = facOf(G.st.turn);
    const evId = G.st.event && G.st.event.id;
    const inBar = k => !!(G.stage && G.stage.skn && (G.stage.skn[G.st.turn] || []).some(x => x.k === k));
    const has = k => G.legal.some(m => m.kind === k);
    const canMou = myTurn && fNow === '汉' && !inBar('zhangliang') && (has('zhangliang') || evId === 'zhangliang');
    const canJx = myTurn && fNow === '汉' && !inBar('jixin') && (has('jixin') || evId === 'jixin');
    const canDbl = myTurn && fNow === '楚' && !inBar('dblpick') && has('dblpick');
    const eb = $('ebar');
    if (eb) eb.classList.toggle('show', canMou || canJx || canDbl);
    const bm = $('btnMou'), bj = $('btnJx'), bd = $('btnDbl');
    const nar = (typeof innerWidth === 'number' && innerWidth <= 560);
    if (bm) {
      bm.style.display = canMou ? '' : 'none'; bm.disabled = !canMou;
      bm.textContent = canMou ? (nar ? '张良筹谋' : '张良筹谋 · 暗易楚阵') : '张良筹谋';
      bm.classList.toggle('on', !!(G.skArm && G.skArm.key === 'mou'));
    }
    if (bj) {
      bj.style.display = canJx ? '' : 'none'; bj.disabled = !canJx;
      bj.textContent = canJx ? (nar ? '纪信诳楚' : '纪信诳楚 · 一念入宫') : '纪信诳楚';
      bj.classList.toggle('on', !!(G.skArm && G.skArm.key === 'jx'));
    }
    if (bd) {
      bd.style.display = canDbl ? '' : 'none'; bd.disabled = !canDbl;
      bd.classList.toggle('on', G.dblPick || !!(G.skArm && G.skArm.key === 'dbl'));
    }
  }

  function syncSkillbar() {
    const bar = $('skillbar');
    const isStage = G.mode === 'stage' && !!G.stage;
    if (isStage) { if (bar) bar.style.display = 'none'; syncEvButtons(); return; }
    const chuMove = facOf('b') === '楚';
    // chuTurnShow：只看「是不是楚方回合」，用于整条显示（对手思考/远程回合也要看得见）
    // chuTurn：再叠加 busy，用于能否点击
    const chuTurnShow = !G.over && G.st.turn === 'b' && chuMove;
    const chuTurn = chuTurnShow && !G.busy;
    const mine = chuTurn && canSide('b');
    const myChu = canSide('b');
    const canMass = mine && G.legal.some(m => m.kind === 'mass');
    const canSpawn = mine && G.legal.some(m => m.kind === 'spawn');
    // 楚之军令常驻显示：不可用时灰显并写明缘由，绝不再整条消失
    // 手机窄屏：标签收紧，避免按钮被折成三行后溢出槽位
    const nar = (typeof innerWidth === 'number' && innerWidth <= 560);
    const massB = $('btnMass');
    massB.style.display = '';
    massB.disabled = !canMass;
    massB.textContent = canMass ? (nar ? '破釜沉舟' : '破釜沉舟 · 诸卒齐进')
      : '破釜沉舟 · ' + (!chuMove ? '无此技' : (G.spectator || !myChu) ? '楚方之策' : !chuTurn ? '待楚方回合'
        : (nar ? '无卒可进' : '暂无可进之卒'));
    massB.classList.toggle('on', !!(G.skArm && G.skArm.key === 'mass') || G.quick === 'mass');
    // 乌江渡：黑方回合常驻显示，未达条件时灰显并写明原因，别让人以为按钮消失了
    let spWhy = '';
    if (!canSpawn) {
      const ev2 = G.st.event;
      const noSkill = !!(ev2 && ev2.id === 'duandao' && G.st.ply < ev2.until);
      let nP = 0;
      for (const q of G.st.b) if (q && q.c === 'b' && q.t === 'P') nP++;
      spWhy = (G.spectator || !myChu) ? (nar ? '楚方' : '楚方之策') : !chuTurn ? '待楚方回合'
        : noSkill ? (nar ? '断甬' : '断甬道封印') : !G.st.charge ? (nar ? '未渡河' : '未渡河蓄势')
          : nP >= E.MAXCNT.b.P ? (nar ? '卒已满' : '楚卒已满五') : (nar ? '无落点' : '暂无可落之处');
    }
    const spB = $('btnSpawn');
    spB.style.display = '';
    spB.disabled = !canSpawn;
    spB.textContent = canSpawn ? (nar ? '乌江渡' : '乌江渡 · 落卒') : '乌江渡 · ' + spWhy;
    spB.classList.toggle('on', G.spawnMode);
    // 楚方两式被动常驻可见，免得以为「技能没了」
    const bwOn = (G.st.rules ? (G.st.rules.bawang || (G.st.rules.bawang === '' ? '' : 'b')) : 'b') === 'b';
    const ziOn = (G.st.rules ? (G.st.rules.zichi || (G.st.rules.zichi === '' ? '' : 'b')) : 'b') === 'b';
    const cb = $('chipBa'), cz = $('chipZi');
    if (cb) { cb.classList.toggle('off', !bwOn); cb.textContent = '霸 · 霸王举鼎'; }
    if (cz) { cz.classList.toggle('off', !ziOn); cz.textContent = '拔 · 拔山盖世'; }
    // 普通模式：谁的回合就只显示谁的技能条（剧情模式仍按关卡势力走）
    const chuRowOn = G.mode === 'stage' ? (!!G.started || canMass || canSpawn) : chuTurnShow;
    bar.classList.toggle('show', chuRowOn);

    // 汉方 · 汉营演策（推演）
    const simB = $('btnSim');
    if (simB) {
      const hsS = gsSide();
      const rTurn = !G.over && !G.busy && G.st.turn === hsS;
      const mineRed = canSide(hsS) && hsS !== '';
      const rev = fogOn() && fogRevealActive();
      const canSim = sim.on || rev || (rTurn && mineRed && G.simLeft > 0);
      simB.style.display = canSim ? '' : 'none';
      simB.disabled = rev ? true : (!sim.on && G.simLeft <= 0);
      const simTag = (G.mode === 'stage' && G.stage && G.stage.fr && hsS && G.stage.fr[hsS] && G.stage.fr[hsS].s !== '汉') ? '演策' : '汉营演策';
      const nar2 = (typeof innerWidth === 'number' && innerWidth <= 560);
      simB.textContent = sim.on ? (nar2 ? '演策中' : '演策中 · 点此退出')
        : rev ? ('洞察 · ' + fogRevLeft() + (nar2 ? '' : ' 回合'))
        : (stageSimOff() ? (nar2 ? '演策 · 不设' : simTag + ' · 本关不设')
          : (nar2 ? '演策' : (G.fog ? simTag + ' · 洞察' : simTag + ' · 推演'))
            + (G.simLeft > 0 ? (nar2 ? '(' + G.simLeft + ')' : '（余 ' + G.simLeft + ' 次）') : ''));
      simB.classList.toggle('on', sim.on);
    }

    // 诸侯王操作条
    const vst = G.st.v;
    const vAlive = !!(vst && vst.on) && E.vIdx(G.st) >= 0;
    const myTurn = !G.over && !G.busy && canActNow();
    const canAlly = vAlive && myTurn && G.legal.some(m => m.kind === 'ally');
    const canLock = vAlive && myTurn && G.legal.some(m => m.kind === 'vlock');
    const canShield = vAlive && myTurn && G.legal.some(m => m.kind === 'vshield');
    const eb = $('ebar');
    if (eb) {
      const fNow = facOf(G.st.turn);
      const inBar = k => !!(isStage && G.stage.skn && (G.stage.skn[G.st.turn] || []).some(x => x.k === k));
      const evNow = G.st.event && G.st.event.id;
      const canMou = myTurn && fNow === '汉' && !inBar('zhangliang') &&
        (G.legal.some(m => m.kind === 'zhangliang') || evNow === 'zhangliang');
      const canDbl = myTurn && fNow === '楚' && !inBar('dblpick') && G.legal.some(m => m.kind === 'dblpick');
      const canJx = myTurn && fNow === '汉' && !inBar('jixin') && G.legal.some(m => m.kind === 'jixin');
      const canSimB = !!$('btnSim') && $('btnSim').style.display !== 'none';
      const ebTurnOn = G.mode === 'stage' ? true : (!G.over && (G.st.turn === 'r' || sim.on));
      // 汉方剩余技能：轮到汉方（含对手回合）就把按钮摆出来，不可用时灰显，免得「对手技能看不见」
      const skuR = (G.st && G.st.sk && G.st.sk.r) || {};
      const rTurnNow = G.st.turn === 'r';
      // 对手（红方）回合：按其当下可用的技能把按钮摆出来（灰显），别让对方技能「隐身」
      const oppRed = !isStage && !G.over && rTurnNow && !canSide('r');
      let rLegal = [];
      if (oppRed) {
        try { rLegal = E.legalMoves(Object.assign({}, G.st, { b: G.st.b.slice(), turn: 'r' })) || []; } catch (e) { rLegal = []; }
      }
      const rHas = k => rLegal.some(m => m.kind === k);
      const showMou = canMou || (oppRed && (rHas('zhangliang') || (skuR.zhangliang || 0) > 0));
      const showJx = canJx || (oppRed && (rHas('jixin') || (skuR.jixin || 0) > 0));
      const showDbl = canDbl || (oppRed && rHas('dblpick'));
      // 对手回合把「演策」也摆出来（灰显），让人看得见汉方还有这一手
      if (oppRed && $('btnSim')) {
        $('btnSim').style.display = '';
        $('btnSim').disabled = true;
        $('btnSim').textContent = (typeof innerWidth === 'number' && innerWidth <= 560) ? '对手演策' : '汉营演策 · 对手';
      }
      eb.classList.toggle('show', ebTurnOn && (showMou || showDbl || showJx || canSimB || oppRed));
      $('btnMou').style.display = showMou ? '' : 'none';
      $('btnDbl').style.display = showDbl ? '' : 'none';
      $('btnJx').style.display = showJx ? '' : 'none';
      $('btnMou').disabled = !canMou;
      $('btnDbl').disabled = !canDbl;
      $('btnJx').disabled = !canJx;
      if (!canMou && showMou) $('btnMou').textContent = (typeof innerWidth === 'number' && innerWidth <= 560) ? '张良筹谋' : '张良筹谋 · 待汉方';
      else $('btnMou').textContent = (typeof innerWidth === 'number' && innerWidth <= 560) ? '张良筹谋' : '张良筹谋 · 暗易楚阵';
      if (!canJx && showJx) $('btnJx').textContent = (typeof innerWidth === 'number' && innerWidth <= 560) ? '纪信诳楚' : '纪信诳楚 · 待汉方';
      else $('btnJx').textContent = (typeof innerWidth === 'number' && innerWidth <= 560) ? '纪信诳楚' : '纪信诳楚 · 一念入宫';
      $('btnDbl').classList.toggle('on', G.dblPick || !!(G.skArm && G.skArm.key === 'dbl'));
      $('btnMou').classList.toggle('on', !!(G.skArm && G.skArm.key === 'mou'));
      $('btnJx').classList.toggle('on', !!(G.skArm && G.skArm.key === 'jx'));
    }

    const vb = $('vbar');
    if (vb) {
      vb.classList.toggle('show', canAlly || canLock || canShield);
      $('btnAlly').style.display = canAlly ? '' : 'none';
      $('btnLock').style.display = canLock ? '' : 'none';
      $('btnShield').style.display = canShield ? '' : 'none';
      $('btnLock').classList.toggle('on', G.lockMode);
    }
  }

  function flashCard(id) {
    const el = $(id);
    if (!el) return;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1100);
  }

  /* ============================ 交互 ============================ */
  // 霸王这一着为何走不通（仅用于点击后的提示）
  function kingWhy(st, from, to) {
    const fx = from % 9, fy = (from / 9) | 0, tx = to % 9, ty = (to / 9) | 0;
    const dx = Math.abs(tx - fx), dy = Math.abs(ty - fy);
    const inP = (x, y) => x >= 3 && x <= 5 && y >= 7 && y <= 9;
    const near = (dx + dy <= 2) || (inP(fx, fy) && inP(tx, ty));
    if (!near) return '';
    if (st.kFrozen) return '食子滞将 · 本回合霸王不可动';
    if (st.kDiag && dx + dy !== 1) return '斜出必歇 · 本回合只可直走一格';
    if ((st.bm || 0) < 5 && !(inP(tx, ty))) return '九宫未开 · 前五回合霸王不出宫';
    return '';
  }

  function onPoint(idx) {
    if (G.spectator) { toast('旁观中 · 不可落子'); return; }
    if (rv && rv.on) return;
    if (G.quick === 'feixin') {                 // 汉王亲军：点棋盘任意处发起
      const mv = G.legal.find(m => m.kind === 'feixin');
      G.quick = null; G.hints = []; G.skArm = null;
      if (mv) { play(mv); syncUI(); return; }
      toast('此令当前不可用'); draw(); return;
    }
    if (G.quick === 'zhuhou') {                 // 诸侯援兵：任一落点即下令
      const mv = G.legal.find(m => m.kind === 'zhuhou');
      G.quick = null;
      if (mv) { play(mv); syncUI(); }
      return;
    }
    if (G.stgLock) {                            // 锁锋
      const q = G.st.b[idx];
      if (!q || q.c === G.st.turn || q.t === 'K' || q.t === 'V') { toast('只能锁敌方非将帅棋子'); return; }
      G.st.rules.sq = G.st.rules.sq || {};
      G.st.rules.sq[idx] = G.st.ply + 2;
      if (G.st.sk && G.st.sk[G.st.turn]) G.st.sk[G.st.turn].lock2 = Math.max(0, (G.st.sk[G.st.turn].lock2 || 0) - 1);
      G.stgLock = false;
      stageFx(idx, 'rgba(200,170,255,1)');
      toast('锁锋 · 敌子一回合不得动');
      syncUI(); draw(); return;
    }
    if (G.ambMode > 0) {                       // 淮南：布伏点
      const q = G.st.b[idx];
      if (q) { toast('伏点须布在空处'); return; }
      G.st.rules.amb[idx] = 1;
      G.ambMode = 0; G.inst.ambush = Math.max(0, (G.inst.ambush || 0) - 1);
      stageFx(idx, 'rgba(236,206,140,1)');
      toast(G.inst.ambush > 0 ? ('伏点已布 · 余 ' + G.inst.ambush + ' 处') : '伏兵已布 · 静待敌至');
      syncUI(); draw(); return;
    }
    if (sim.on) { simClick(idx); return; }
    if (G.quick) {                       // 剧本军令：点选
      const k = G.quick;
      if (k === 'mass') {                              // 诸卒齐进：点高亮落点或任一将进之卒即发动
        const mv = G.legal.find(m => m.kind === 'mass');
        const hitIt = mv && mv.steps.some(st2 => st2.to === idx || st2.from === idx);
        G.quick = null; G.hints = [];
        if (hitIt) { G.skArm = null; play(mv); return; }
        G.skArm = null;
        toast('此令当前不可用'); draw(); return;
      }
      if (k === 'bull' || k === 'flood') {
        const row = Math.floor(idx / 9);
        const mv = G.legal.find(m => m.kind === k && m.to === row);
        G.quick = null; G.hints = []; G.skArm = null;
        if (mv) { play(mv); return; }
        toast('此处不能发动此令'); draw(); return;
      }
      if (k === 'raid') {
        const mv = G.legal.find(m => m.kind === 'raid');
        G.quick = null; G.hints = []; G.skArm = null;
        if (mv) { play(mv); return; }
        toast('此令当前不可用'); draw(); return;
      }
      if (k === 'swap' || k === 'dash') {
        if (G.jixFrom == null) {
          if (G.legal.some(m => m.kind === k && m.from === idx)) {
            G.jixFrom = idx;
            G.hints = G.legal.filter(m => m.kind === k && m.from === idx);
            draw(); return;
          }
          toast(k === 'swap' ? '先点一枚己方棋子' : '先点一枚己方士'); return;
        }
        const mv = G.legal.find(m => m.kind === k && m.from === G.jixFrom && m.to === idx);
        G.quick = null; G.jixFrom = null; G.hints = []; G.skArm = null;
        if (mv) { play(mv); return; }
        toast('此处不能落子 · 已取消'); draw(); return;
      }
      if (k === 'zhangliang' || k === 'ally' || k === 'slay' || k === 'shield') {
        const mk = k === 'shield' ? 'vshield' : k;      // 按钮叫 shield，着法叫 vshield
        const mv = G.legal.find(m => m.kind === mk && (m.from === idx || m.to === idx || k === 'zhangliang'));
        G.quick = null; G.hints = []; G.skArm = null;
        if (mv) { play(mv); return; }
        toast('此处不能发动此令 · 已取消');
        draw(); return;
      }
      if (k === 'jixin' && G.jixFrom == null) {          // 纪信类：先点己子，再点九宫落点
        if (G.legal.some(m => m.kind === 'jixin' && m.from === idx)) {
          G.jixFrom = idx;
          G.hints = G.legal.filter(m => m.kind === 'jixin' && m.from === idx);
          draw(); return;
        }
        toast('先点一枚己方棋子'); return;
      }
      const mv = (k === 'jixin')
        ? G.legal.find(m => m.kind === 'jixin' && m.from === G.jixFrom && m.to === idx)
        : (k === 'dblpick'
          ? G.legal.find(m => m.kind === k && m.from === idx)
          : G.legal.find(m => m.kind === k && m.to === idx));
      if (mv) { G.quick = null; G.jixFrom = null; G.hints = []; play(mv); return; }
      if (k === 'jixin') { toast('该子进不了此处，重选落点'); G.hints = G.legal.filter(m => m.kind === 'jixin' && m.from === G.jixFrom); draw(); return; }
      G.quick = null; G.hints = []; G.skArm = null;
      toast('已取消军令');
      syncUI(); draw(); return;
    }
    if (G.over || G.busy) return;
    if (!canActNow()) return;
    Sfx.init();

    if (G.dblPick) {
      const mv = G.legal.find(m => m.kind === 'dblpick' && m.from === idx);
      if (mv) { G.dblPick = false; G.hints = []; play(mv); return; }
      G.dblPick = false; G.hints = []; syncSkillbar(); draw();
      return;
    }

    if (G.lockMode) {
      const mv = G.legal.find(m => m.kind === 'vlock' && m.to === idx);
      if (mv) { G.lockMode = false; G.skArm = null; play(mv); return; }
      G.lockMode = false;
      G.hints = [];
      syncSkillbar();
      draw();
      return;
    }

    if (G.spawnMode) {
      const mv = G.legal.find(m => m.kind === 'spawn' && m.to === idx);
      if (mv) { play(mv); return; }
      G.spawnMode = false;
      G.hints = [];
      syncSkillbar();
      draw();
      return;
    }

    if (G.sel >= 0) {
      // 约盟只由「约盟」令发起；平时点棋子吃诸侯就是翦除藩邦，不再误结盟
      const mv = G.legal.find(m => m.from === G.sel && m.to === idx && m.kind !== 'ally')
        || null;
      if (mv) { play(mv); return; }
      const tv = G.st.b[idx];
      if (tv && tv.t === 'V' && G.legal.some(m => m.from === G.sel && m.to === idx && m.kind === 'ally')) {
        toast('欲结盟须先按「约盟 · 合纵连横」，再点诸侯');
        return;
      }
    }

    // 迷雾：敌子只知位置，不许点开查看身份（可吃子在上面已处理）
    if (G.fog && G.st.b[idx]) {
      const pz = G.st.b[idx];
      if (fogHide(idx) && pz.c !== G.st.turn) {
        G.sel = -1; G.hints = [];
        toast(pz.t === 'V' ? '迷雾之中 · 诸侯归属未明' : '迷雾之中 · 只见其位，不知其名');
        draw(); return;
      }
    }

    // 霸王点了却没动：给一句人话解释，别让人以为是 bug
    if (G.sel >= 0 && G.st.b[G.sel] && G.st.b[G.sel].t === 'K' && G.st.b[G.sel].c === 'b'
        && !(G.st.b[idx] && G.st.b[idx].c === G.st.turn)) {
      const why = kingWhy(G.st, G.sel, idx);
      if (why) { toast(why); return; }
    }

    const p = G.st.b[idx];
    const mine = p && (p.c === G.st.turn || (p.t === 'V' && G.st.v && G.st.v.owner === G.st.turn));
    if (mine) {
      G.sel = idx;
      G.hints = G.legal.filter(m => m.from === idx && m.kind !== 'mass' && m.kind !== 'spawn' && m.kind !== 'ally');
      Sfx.click();
    } else {
      G.sel = -1; G.hints = [];
    }
    draw();
  }

  cv.addEventListener('click', e => {
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) * (W / r.width);
    const y = (e.clientY - r.top) * (H / r.height);
    const bx = Math.round((x - PAD) / CELL);
    const by = Math.round((y - PAD) / CELL);
    if (bx < 0 || bx > 8 || by < 0 || by > 9) return;
    const cx = PAD + bx * CELL, cy = PAD + by * CELL;
    if (Math.hypot(x - cx, y - cy) > CELL * .68) return;
    const gxx = FLIP ? 8 - bx : bx, gyy = FLIP ? by : 9 - by;
    onPoint(gyy * 9 + gxx);
  });

  cv.addEventListener('mousemove', e => {
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) * (W / r.width);
    const y = (e.clientY - r.top) * (H / r.height);
    const bx = Math.round((x - PAD) / CELL);
    const by = Math.round((y - PAD) / CELL);
    let hit = -1;
    if (bx >= 0 && bx <= 8 && by >= 0 && by <= 9) hit = (FLIP ? by : 9 - by) * 9 + (FLIP ? 8 - bx : bx);
    if (hit !== G.hover) {
      G.hover = hit;
      const p = hit >= 0 ? G.st.b[hit] : null;
      const pv = p && !fogHide(hit) && (p.c === G.st.turn || (p.t === 'V' && G.st.v && G.st.v.owner === G.st.turn));
      cv.style.cursor = pv && !G.over ? 'pointer' : 'default';
    }
  });

  $('btnMass').addEventListener('click', () => {
    if (G.skArm && G.skArm.key === 'mass') { skCancelArm(); return; }
    const mv = G.legal.find(m => m.kind === 'mass');
    if (!mv) return;
    skArmNow('mass', 'mode');
    G.quick = 'mass'; G.sel = -1; G.hints = [];
    mv.steps.forEach(st2 => G.hints.push({ from: st2.from, to: st2.to, kind: 'mass', cap: !!st2.cap }));
    syncSkillbar(); draw();
    toast('点任一高亮卒位发动 · 再点此按钮取消');
  });
  $('btnSpawn').addEventListener('click', () => {
    if ($('btnSpawn').disabled) return;
    if (G.spawnMode) {
      G.spawnMode = false; G.hints = [];
    } else {
      G.spawnMode = true;
      G.hints = G.legal.filter(m => m.kind === 'spawn');
      G.sel = -1;
      toast('点击任意空格落一卒');
    }
    syncSkillbar(); draw();
  });

  $('btnMou').addEventListener('click', () => {
    if (G.skArm && G.skArm.key === 'mou') { skCancelArm(); return; }
    if (!G.legal.some(m => m.kind === 'zhangliang')) G.legal = E.legalMoves(G.st);   // 典故刚落时着法可能还没重算
    const mv = G.legal.find(m => m.kind === 'zhangliang');
    if (!mv) { toast('楚阵无子可易'); return; }
    skArmNow('mou', 'mode');
    G.quick = 'zhangliang'; G.sel = -1; G.hints = [];
    syncSkillbar(); draw();
    toast('点棋盘任意处发动 · 再点此按钮取消');
  });
  $('btnDbl').addEventListener('click', () => {
    if (G.skArm && G.skArm.key === 'dbl') { skCancelArm(); return; }
    const any = G.legal.find(m => m.kind === 'dblpick');
    if (!any) { toast('狂飙已择或不可用'); return; }
    if (!G.dblPick) skArmNow('dbl', 'mode');
    G.dblPick = !G.dblPick;
    G.sel = -1;
    G.hints = G.dblPick ? G.legal.filter(m => m.kind === 'dblpick') : [];
    if (G.dblPick) toast('点选一子，令其连驰两步');
    syncSkillbar(); draw();
  });
  $('btnJx').addEventListener('click', () => {
    if (G.skArm && G.skArm.key === 'jx') { skCancelArm(); return; }
    skArmNow('jx', 'mode');
    toast('纪信诳楚：选中红子，点汉宫任意点即入宫 · 再点此按钮取消');
    G.hints = G.legal.filter(m => m.kind === 'jixin').slice(0, 14);
    G.sel = -1;
    syncSkillbar(); draw();
  });

  $('btnAlly').addEventListener('click', () => {
    if (G.skArm && G.skArm.key === 'ally') { skCancelArm(); return; }
    const cand = G.legal.filter(m => m.kind === 'ally');
    if (!cand.length) { toast('须先把己方棋子走到诸侯王旁边'); return; }
    skArmNow('ally', 'mode');
    G.quick = 'ally'; G.sel = -1; G.hints = cand;
    syncSkillbar(); draw();
    toast('点高亮之卒约盟 · 再点此按钮取消');
  });
  $('btnLock').addEventListener('click', () => {
    if (G.lockMode) { G.lockMode = false; G.hints = []; G.skArm = null; }
    else {
      skArmNow('lock', 'mode');
      G.lockMode = true; G.sel = -1;
      G.hints = G.legal.filter(m => m.kind === 'vlock');
      toast('点选要锁住的敌子');
    }
    syncSkillbar(); draw();
  });

  $('btnShield').addEventListener('click', () => {
    if (G.skArm && G.skArm.key === 'shield') { skCancelArm(); return; }
    const mv = G.legal.find(m => m.kind === 'vshield');
    if (!mv) return;
    skArmNow('shield', 'mode');
    G.quick = 'shield'; G.sel = -1; G.hints = [mv];
    syncSkillbar(); draw();
    toast('点诸侯王许以护卫 · 再点此按钮取消');
  });

  // 汉营演策 · 推演
  (function bindSim() {
    const b = $('btnSim');
    if (b) b.addEventListener('click', () => { sim.on ? simExit() : simOpen(); });
    const u = $('btnSimUndo'), rs = $('btnSimReset'), ex = $('btnSimExit');
    if (u) u.addEventListener('click', simUndo);
    if (rs) rs.addEventListener('click', simReset);
    if (ex) ex.addEventListener('click', simExit);
  })();

  $('btnUndo').addEventListener('click', () => {
    if (G.spectator) { toast('旁观中 · 不可悔棋'); return; }
    if (rv.on) { toast('复盘时不可悔棋'); return; }
    if (sim.on) { simUndo(); return; }
    if (!G.hist.length) return;
    if (G.mode === 'net' || (G.mode === 'stage' && G.pvp === 'net')) { toast('联机对战不可悔棋'); return; }
    G.skArm = null;
    if (G.over) { $('endScreen').classList.remove('show'); G.over = false; }
    let n = 1;
    if (G.mode === 'ai' || G.mode === 'stage') n = (G.st.turn === G.side) ? 2 : 1;
    for (let i = 0; i < n && G.hist.length; i++) {
      const h = G.hist.pop();
      G.st = h.st; G.log = h.log; G.last = h.last; G.posCount = h.posCount;
    }
    G.sel = -1; G.hints = []; G.spawnMode = false; G.lockMode = false; G.dblPick = false;
    G.legal = E.legalMoves(G.st);
    G.busy = false; G.thinking = false; G.aiToken++;
    syncUI(); draw();
  });

  $('btnRestart').addEventListener('click', () => {
    if (rv.on) closeReview();
    if (!G.started) { $('startScreen').classList.add('show'); return; }
    if (G.spectator) { toast('旁观中 · 不可干预棋局'); return; }
    if (G.mode === 'net' || (G.mode === 'stage' && G.pvp === 'net')) { toast('联机对战请重新建房'); return; }
    G.skArm = null;
    newState(); resumePlaying();
    if ((G.mode === 'ai' || G.mode === 'stage') && G.side === 'b') setTimeout(maybeAI, 500);
  });

  /* ---------- 退出对局：回到选模式 ---------- */
  function quitGame() {
    if (rv.on) closeReview();
    if (sim.on) simExit();
    G.over = true; G.busy = false; G.thinking = false; G.aiToken++;
    G.started = false;
    document.body.classList.remove('playing');
    try { if (window.Net && Net.pc) Net.close(); } catch (e) {}
    try { roomReset(); } catch (e) {}
    G.net = false; G.netRole = null; G.spectator = false; G.stage = null;
    clearMatchLeftovers();
    chatShow(false);
    const cdk = $('chatDock'); if (cdk) cdk.classList.remove('show');
    applyFacVars();
    if (window.Sfx) Sfx.chugeStop();
    $('endScreen').classList.remove('show');
    $('netScreen').classList.remove('show');
    $('stageScreen').classList.remove('show');
    $('reviewBar').classList.remove('show');
    $('startScreen').classList.add('show');
    if (G.st) draw();
    toast('已退出对局 · 可另择模式');
  }
  $('btnQuit').addEventListener('click', quitGame);
  $('btnEndQuit').addEventListener('click', quitGame);

  /* ---------- 复盘：逐步回放 ---------- */
  const rv = { on: false, list: [], logs: [], i: 0, live: null, wasOver: false };
  function openReview() {
    if (!G.hist || !G.hist.length) { toast('本局尚无可复盘着法'); return; }
    rv.list = G.hist.map(h => h.st).concat([G.st]);
    rv.logs = G.log.slice();
    rv.i = rv.list.length - 1;
    rv.live = G.st;
    rv.wasOver = G.over;
    rv.on = true;
    $('endScreen').classList.remove('show');
    $('reviewBar').classList.add('show');
    rvShow(rv.i);
  }
  function rvLastOf(i) {
    if (i <= 0) return null;
    const a = rv.list[i - 1], b2 = rv.list[i];
    const where = new Map();
    for (let k = 0; k < 90; k++) { const p = b2.b[k]; if (p) where.set(p.id, k); }
    for (let k = 0; k < 90; k++) {
      const p = a.b[k];
      if (!p) continue;
      const to = where.get(p.id);
      if (to != null && to !== k) return { from: k, to, kind: 'move' };
    }
    return null;
  }
  function rvShow(i) {
    if (!rv.on) return;
    rv.i = Math.max(0, Math.min(rv.list.length - 1, i));
    G.st = rv.list[rv.i];
    G.over = true;                      // 复盘期间锁住走子
    G.sel = -1; G.hints = []; G.spawnMode = false; G.dblPick = false;
    G.legal = rv.i === rv.list.length - 1 ? E.legalMoves(rv.live) : [];
    const total = rv.list.length - 1;
    $('rvLabel').textContent = '第 ' + rv.i + ' / ' + total + ' 手';
    const lg = rv.i > 0 ? rv.logs[rv.i - 1] : null;
    $('rvMove').textContent = lg
      ? ((lg.c === 'r' ? '汉 ' : '楚 ') + fogMask(lg) + (lg.skill && fogMask(lg) === lg.t ? ' · 奇谋' : ''))
      : '开局布阵';
    G.last = rvLastOf(rv.i);
    syncUI(); draw();
  }
  function closeReview() {
    if (!rv.on) return;
    rv.on = false;
    G.st = rv.live;
    G.over = rv.wasOver;
    G.legal = E.legalMoves(G.st);
    G.sel = -1; G.hints = [];
    $('reviewBar').classList.remove('show');
    if (G.over) $('endScreen').classList.add('show');
    syncUI(); draw();
  }
  $('btnEndView').addEventListener('click', openReview);
  $('rvFirst').addEventListener('click', () => rvShow(0));
  $('rvPrev').addEventListener('click', () => rvShow(rv.i - 1));
  $('rvNext').addEventListener('click', () => rvShow(rv.i + 1));
  $('rvLast').addEventListener('click', () => rvShow(rv.list.length - 1));
  $('rvClose').addEventListener('click', closeReview);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !rv.on) {
      if (G.skArm || G.quick || G.stgLock || G.ambMode || G.spawnMode || G.lockMode || G.dblPick) {
        const had = !!G.skArm;
        skCancelArm(true);
        toast(had ? '已取消 · 此令未发' : '已取消');
      }
      return;
    }
    if (!rv.on) return;
    if (e.key === 'ArrowLeft') rvShow(rv.i - 1);
    else if (e.key === 'ArrowRight') rvShow(rv.i + 1);
    else if (e.key === 'Escape') closeReview();
  });

  /* ============================ 开场 / 规则 / 弹窗 ============================ */
  let pickMode = 'local', pickSide = 'r', pickLevel = 'normal', pickEv = 'on', pickVas = 'on', pickEvm = 2;

  document.querySelectorAll('.mode').forEach(el => {
    el.addEventListener('click', () => {
      document.querySelectorAll('.mode').forEach(m => m.classList.remove('on'));
      pickMode = el.dataset.mode;
      el.classList.add('on');
      paintStartOpts();
      if (window.Sfx) Sfx.click();
    });
  });
  // 联机模式的典故／上限／诸侯／地形／迷雾一律进房由房主设定，主页不再显示这些开关
  function paintStartOpts() {
    const isNet = pickMode === 'net';
    const show = (id, on) => { const el = $(id); if (el) el.style.display = on ? '' : 'none'; };
    show('aiOpts', pickMode === 'ai');
    show('evOpts', !isNet);
    show('evMaxOpts', !isNet);
    show('vasOpts', !isNet);
    show('terrOpts', !isNet);
    show('fogOpts', !isNet);
    show('netRuleTip', isNet);
    const bd = $('boardOpts'); if (bd) bd.style.display = (!isNet && G.terrOn) ? '' : 'none';
  }
  paintStartOpts();
  document.querySelectorAll('[data-side]').forEach(el => {
    el.addEventListener('click', () => {
      document.querySelectorAll('[data-side]').forEach(m => m.classList.remove('on'));
      el.classList.add('on'); pickSide = el.dataset.side;
    });
  });
  document.querySelectorAll('[data-level]').forEach(el => {
    el.addEventListener('click', () => {
      document.querySelectorAll('[data-level]').forEach(m => m.classList.remove('on'));
      el.classList.add('on'); pickLevel = el.dataset.level;
    });
  });
  document.querySelectorAll('[data-ev]').forEach(el => {
    el.addEventListener('click', () => {
      document.querySelectorAll('[data-ev]').forEach(m => m.classList.remove('on'));
      el.classList.add('on'); pickEv = el.dataset.ev;
    });
  });
  document.querySelectorAll('[data-evm]').forEach(el => {
    el.addEventListener('click', () => {
      document.querySelectorAll('[data-evm]').forEach(m => m.classList.remove('on'));
      el.classList.add('on'); pickEvm = parseInt(el.dataset.evm, 10);
    });
  });
  document.querySelectorAll('[data-vas]').forEach(el => {
    el.addEventListener('click', () => {
      document.querySelectorAll('[data-vas]').forEach(m => m.classList.remove('on'));
      el.classList.add('on'); pickVas = el.dataset.vas;
    });
  });
  // 外观：棋盘皮肤 / 大势条
  const SKIN_KEY = 'cq_skin_v1';
  function skinLocked(id) {
    if (id === 'gaixia') return achHas('stage_gaixia') ? null : '通关「垓下合围」解锁';
    if (id === 'guangwu') return achHas('stage_hongmen') ? null : '通关「鸿门赴宴」解锁';
    if (id.indexOf('st_') === 0) {
      const sid = id.slice(3), sd = STAGE_BY_ID[sid];
      if (sid.indexOf('stage2_') === 0) return null;   // 全战役棋盘直接可选
      return achHas(sid) ? null : ('通关「' + ((sd && sd.name) || '该剧本') + '」解锁');
    }
    return null;
  }
  function paintSkinUI() {
    document.querySelectorAll('[data-skin]').forEach(el => {
      const id = el.dataset.skin, lk = skinLocked(id), meta = SKINS[id] || STAGE_SKINS[id];
      el.classList.toggle('on', id === G.skin);
      el.classList.toggle('lock', !!lk);
      const st = el.querySelector('.st'), sd = el.querySelector('.sd');
      if (st && meta) st.textContent = meta.name;
      if (sd && meta) sd.textContent = lk || meta.sub;
    });
    paint3DUI();
  }
  function applySkin(v, fade) {
    if (v && (SKINS[v] || STAGE_SKINS[v])) G.skin = v;
    try { localStorage.setItem(SKIN_KEY, G.skin); } catch (e) {}
    const bf = document.querySelector('.board-frame');
    if (bf && fade) { bf.classList.remove('skinfade'); void bf.offsetWidth; bf.classList.add('skinfade'); }
    tableCache = null; tableKey = '';
    paintSkinUI();
    draw();
  }

  /* —— 棋盘样式：平面 / 立体（3D） —— 纯观感，不动规则与判点 —— */
  const D3_KEY = 'cq_3d_v1';
  function paint3DUI() {
    document.querySelectorAll('[data-d3opt]').forEach(el => {
      const on = (el.dataset.d3opt === '3d') === !!G.p3d;
      el.classList.toggle('on', on);
    });
  }
  function apply3D(v, silent) {
    G.p3d = !!v;
    try { localStorage.setItem(D3_KEY, G.p3d ? '1' : '0'); } catch (e) {}
    document.body.setAttribute('data-d3', G.p3d ? '1' : '0');
    tableCache = null; tableKey = '';
    paint3DUI();
    draw();
    if (!silent) toast(G.p3d ? '棋盘样式 · 立体' : '棋盘样式 · 平面');
  }
  (function buildStageSkins() {
    const grid = $('stageSkinGrid'); if (!grid) return;
    Object.keys(STAGE_SKINS).forEach(k => {
      const m = STAGE_SKINS[k];
      const el = document.createElement('div');
      el.className = 'skin-opt';
      el.dataset.skin = k;
      el.innerHTML = '<div class="prev" style="background:radial-gradient(circle at 40% 30%,' + m.c0 + ',' + m.c1 + ' 55%,' + m.c2 + ')"><i></i></div>' +
        '<div class="st">' + esc(m.name) + '</div><div class="sd">' + esc(m.sub) + '</div>';
      grid.appendChild(el);
    });
  })();
  document.querySelectorAll('[data-skin]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.skin, lk = skinLocked(id);
      if (lk) { toast(lk); return; }
      applySkin(id, true); Sfx.click();
    });
  });
  document.querySelectorAll('[data-d3opt]').forEach(el => {
    el.addEventListener('click', () => {
      apply3D(el.dataset.d3opt === '3d'); Sfx.click();
    });
  });
  document.querySelectorAll('[data-mood]').forEach(el => {
    el.addEventListener('click', () => {
      document.querySelectorAll('[data-mood]').forEach(m => m.classList.remove('on'));
      el.classList.add('on');
      G.mood = el.dataset.mood === 'on';
      syncMood();
      toast(G.mood ? '楚汉大势 · 已开启' : '楚汉大势 · 已关闭');
    });
  });
  // 音量滑杆
  (function bindVol() {
    const r = $('volRange'), lab = $('volVal');
    if (!r) return;
    const paint = () => {
      r.value = Sfx.vol;
      if (lab) lab.textContent = Math.round(Sfx.vol) + '%';
    };
    paint();
    r.addEventListener('input', () => { Sfx.init(); Sfx.setVol(parseInt(r.value, 10)); paint(); Bgm.applyVol(); });
    r.addEventListener('change', () => { Sfx.click(); });
    const full = $('btnVolFull');
    if (full) full.addEventListener('click', () => { Sfx.init(); Sfx.setVol(500); paint(); toast('音效 · 最大 500%'); });
  })();

  // 背景乐开关
  (function bindBgm() {
    Bgm.init();
    const paint = () => document.querySelectorAll('[data-bgm]').forEach(m => m.classList.toggle('on', (m.dataset.bgm === 'on') === Bgm.on));
    paint();
    document.querySelectorAll('[data-bgm]').forEach(el => {
      el.addEventListener('click', () => {
        Bgm.toggle(el.dataset.bgm === 'on');
        paint();
        toast(Bgm.on ? '背景乐 · 已开启' : '背景乐 · 已关闭');
      });
    });
    // 浏览器要求先有用户手势才能出声：首次点击/触摸时补一次播放
    const kick = () => {
      Bgm.applyVol();
      if (Bgm.on && (G.started || Bgm.wanted)) Bgm.play();
      document.removeEventListener('pointerdown', kick);
      document.removeEventListener('keydown', kick);
    };
    document.addEventListener('pointerdown', kick, { once: true });
    document.addEventListener('keydown', kick, { once: true });
  })();

  // 背景乐独立音量（0–200%）
  (function bindMus() {
    const r = $('musRange'), lab = $('musVal');
    if (!r) return;
    const paint = () => { r.value = Bgm.musVol; if (lab) lab.textContent = Math.round(Bgm.musVol) + '%'; };
    paint();
    r.addEventListener('input', () => { Bgm.setMus(parseInt(r.value, 10)); paint(); });
    const full = $('btnMusFull');
    if (full) full.addEventListener('click', () => { Bgm.setMus(200); paint(); toast('背景乐 · 最大 200%'); });
  })();

  document.querySelectorAll('[data-sfx]').forEach(el => {
    el.addEventListener('click', () => {
      document.querySelectorAll('[data-sfx]').forEach(m => m.classList.remove('on'));
      el.classList.add('on');
      Sfx.on = el.dataset.sfx === 'on';
      if (!Sfx.on) Sfx.chugeStop(); else Sfx.init();
      toast(Sfx.on ? '音效 · 已开启' : '音效 · 已关闭');
    });
  });

  // 地形棋盘（默认关闭，选择会记住；联机由房主设定）
  (function bindTerr() {
    const sel = $('boardPick');
    if (!sel) return;
    // 选项：随机 + 16 张专属棋盘
    let html = '<option value="rand">随机棋盘</option>';
    const allB = (typeof BOARDS2 !== 'undefined') ? BOARDS.concat(BOARDS2) : BOARDS;
    allB.forEach(function (b) {
      const zs = (b.zones || (b.t ? [{ k: b.t }] : []));
      const tn = zs.length ? zs.map(z => ((typeof ZONE2 !== 'undefined' && ZONE2[z.k]) || TERR[z.k] || {}).n).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join('/') : '无地形';
      html += '<option value="' + b.id + '">' + b.name + '（' + tn + '）</option>';
    });
    sel.innerHTML = html;

    // 地形设置不落盘：每次刷新网页都回到默认（关、随机棋盘）
    G.terrOn = false; G.boardSel = 'rand';

    const tip = $('boardTip');
    const paint = () => {
      document.querySelectorAll('[data-terr]').forEach(m => m.classList.toggle('on', (m.dataset.terr === 'on') === !!G.terrOn));
      const row = $('boardOpts'); if (row) row.style.display = (G.terrOn && pickMode !== 'net') ? '' : 'none';
      sel.value = G.boardSel;
      if (tip) {
        if (!G.terrOn) tip.textContent = '开启后由棋盘决定地形效果 · 联机由房主设定';
        else if (G.boardSel === 'rand') tip.textContent = '随机棋盘 · 每局重抽，不连出同一张';
        else tip.textContent = BOARD_BY_ID[G.boardSel] ? (BOARD_BY_ID[G.boardSel].name + ' · ' + boardRuleText(G.boardSel)) : '';
      }
    };
    const save = () => {};   // 不再持久化，刷新即重置
    paint();

    document.querySelectorAll('[data-terr]').forEach(el => {
      el.addEventListener('click', () => {
        const on = el.dataset.terr === 'on';
        if (on === !!G.terrOn) { paint(); return; }
        G.terrOn = on;
        if (!on) { G.terrBoard = ''; G.netBoard = ''; }
        else if (!G.started) G.terrBoard = (G.boardSel === 'rand' ? '' : G.boardSel);
        save(); paint(); draw();
        toast(on ? '地形 · 已开启（棋盘自带地形效果）' : '地形 · 已关闭（各看各的棋盘皮肤）');
      });
    });
    sel.addEventListener('change', () => {
      G.boardSel = sel.value || 'rand';
      if (!G.started) G.terrBoard = (G.terrOn && G.boardSel !== 'rand') ? G.boardSel : '';
      paint(); save(); draw();
      if (G.started) toast('棋盘已记录 · 下一局生效');
      else if (G.terrOn && G.boardSel !== 'rand') toast('棋盘 · ' + (BOARD_BY_ID[G.boardSel] ? BOARD_BY_ID[G.boardSel].name : ''));
    });
    window.__terrPaint = paint;
  })();

  // 棋迷雾变体（默认关闭，选择会记住）
  (function bindFog() {
    const paint = () => document.querySelectorAll('[data-fog]')
      .forEach(m => m.classList.toggle('on', (m.dataset.fog === 'on') === !!G.fog));
    fogLoad(); paint();
    document.querySelectorAll('[data-fog]').forEach(el => {
      el.addEventListener('click', () => {
        const on = el.dataset.fog === 'on';
        if (on === !!G.fog) { paint(); return; }
        G.fog = on;
        fogRevUntil = 0; fogRevSide = null;
        paint(); syncUI(); draw();
        if (G.started && G.mode === 'net') netSend({ type: 'cfg', fog: !!G.fog });
        toast(on ? '棋迷雾 · 已开启（敌子只见其位）' : '棋迷雾 · 已关闭');
      });
    });
    window.__fogPaint = paint;
  })();

  // 对白配音开关（默认开启）
  (function bindVoice() {
    const paint = () => document.querySelectorAll('[data-voice]')
      .forEach(m => m.classList.toggle('on', (m.dataset.voice === 'on') === !!G.voice));
    try { const raw = localStorage.getItem(VOICE_KEY); G.voice = raw !== '0'; } catch (e) {}
    paint();
    document.querySelectorAll('[data-voice]').forEach(el => {
      el.addEventListener('click', () => {
        G.voice = el.dataset.voice === 'on';
        try { localStorage.setItem(VOICE_KEY, G.voice ? '1' : '0'); } catch (e) {}
        if (!G.voice) speakStop();
        paint();
        toast(G.voice ? '对白配音 · 已开启' : '对白配音 · 已关闭');
      });
    });
  })();

  // 联机：每回合限时（房主设定）
  (function bindClock() {
    const CLK_KEY = 'cq_clock_v1';
    try {
      const raw = localStorage.getItem(CLK_KEY);
      if (raw) { const o = JSON.parse(raw); if (o && typeof o.sec === 'number') G.netClock = { on: !!o.on, sec: o.sec }; }
    } catch (e) {}
    const paint = () => {
      document.querySelectorAll('[data-clk]').forEach(m => m.classList.toggle('on', (m.dataset.clk === 'on') === !!G.netClock.on));
      document.querySelectorAll('[data-clks]').forEach(m => m.classList.toggle('on', +m.dataset.clks === G.netClock.sec));
      const row = $('clkSecRow'); if (row) row.style.opacity = G.netClock.on ? '1' : '.45';
    };
    window.__clkPaint = paint; paint();
    document.querySelectorAll('[data-clk]').forEach(el => {
      el.addEventListener('click', () => {
        G.netClock.on = el.dataset.clk === 'on';
        try { localStorage.setItem(CLK_KEY, JSON.stringify(G.netClock)); } catch (e) {}
        paint(); syncClockUI();
        if (G.started && G.mode === 'net') netSend({ type: 'cfg', fog: !!G.fog, clock: G.netClock });
        toast(G.netClock.on ? ('限时 · 开（每手 ' + Math.round(G.netClock.sec / 60 * 10) / 10 + ' 分钟）') : '限时 · 关');
      });
    });
    document.querySelectorAll('[data-clks]').forEach(el => {
      el.addEventListener('click', () => {
        G.netClock.sec = +el.dataset.clks || 90;
        try { localStorage.setItem(CLK_KEY, JSON.stringify(G.netClock)); } catch (e) {}
        paint(); syncClockUI();
        if (G.started && G.mode === 'net') netSend({ type: 'cfg', fog: !!G.fog, clock: G.netClock });
        toast('每手限时 · ' + Math.round(G.netClock.sec / 60 * 10) / 10 + ' 分钟');
      });
    });
  })();

  // 载入上次所选皮肤（刷新后不变）
  (function restoreSkin() {
    let v = null;
    try { v = localStorage.getItem(SKIN_KEY); } catch (e) {}
    if (v && SKINS[v] && !skinLocked(v)) G.skin = v;
    document.body.setAttribute('data-d3', G.p3d ? '1' : '0');
    paintSkinUI();
  })();

  // 开场与各面板的火星粒子
  (function seedEmbers() {
    const boxes = document.querySelectorAll('.bg-embers');
    const n = window.innerWidth < 760 ? 14 : 24;
    boxes.forEach(box => {
      const k = box.closest('#startScreen') ? n : Math.round(n * 0.6);
      for (let i = 0; i < k; i++) {
        const el = document.createElement('i');
        el.style.left = (Math.random() * 100).toFixed(1) + '%';
        el.style.setProperty('--sz', (1 + Math.random() * 2.2).toFixed(1) + 'px');
        el.style.animationDuration = (11 + Math.random() * 13).toFixed(1) + 's';
        el.style.animationDelay = (-Math.random() * 20).toFixed(1) + 's';
        box.appendChild(el);
      }
    });
  })();

  function openAch() { renderAch(); $('achScreen').classList.add('show'); }
  function openStage() { renderStages(); $('stageScreen').classList.add('show'); }
  $('btnAch').addEventListener('click', openAch);
  $('btnAch2').addEventListener('click', () => { $('lookScreen').classList.remove('show'); openAch(); });
  $('btnCloseAch').addEventListener('click', () => $('achScreen').classList.remove('show'));
  $('btnStage').addEventListener('click', openStage);
  $('btnCloseStage').addEventListener('click', () => $('stageScreen').classList.remove('show'));

  $('btnLook').addEventListener('click', () => $('lookScreen').classList.add('show'));
  $('btnLook2').addEventListener('click', () => $('lookScreen').classList.add('show'));
  $('btnCloseLook').addEventListener('click', () => $('lookScreen').classList.remove('show'));


  $('btnStart').addEventListener('click', () => {
    if (pickMode === 'net') {
      resetBoardBehind();          // 进联机前先清掉上一局残影
      G.over = false;              // 预览态不是终局，别让联机开局被“已终局”挡住
      $('startScreen').classList.remove('show');
      $('netScreen').classList.add('show');
      switchNetTab('lobby');
      return;
    }
    const vv = ['pengyue', 'yingbu', 'tianheng'][Math.floor(Math.random() * 3)];
    startGame({ mode: pickMode, side: pickSide, level: pickLevel, events: pickEv === 'on', evMax: pickEvm,
      vassal: pickVas, vVariant: vv });
  });

  function openRules() { $('rulesScreen').classList.add('show'); }
  $('btnRules').addEventListener('click', openRules);
  $('btnRules2').addEventListener('click', openRules);
  $('btnCloseRules').addEventListener('click', () => $('rulesScreen').classList.remove('show'));

  function resumePlaying() {
    G.started = true; G.over = false;
    document.body.classList.add('playing');
    $('startScreen').classList.remove('show');
    $('endScreen').classList.remove('show');
    if (G.mode === 'net' || G.pvp === 'net') startNetWatch();
  }
  $('btnEndAgain').addEventListener('click', () => {
    $('endScreen').classList.remove('show');
    if (G.mode === 'net' || (G.mode === 'stage' && G.pvp === 'net')) {
      if (!netLive()) { toast('联机已断开 · 请重新建房'); leaveNetGame(true); return; }
      if (G.netRole === 'host') {
        G.netColor = netSide;                     // 轮换开关已在终局翻过，这里照它定色
        G.netBoard = G.terrOn ? resolveBoard() : '';
        newState(); resumePlaying();
        netSend({ type: 'again', cfg: roomCfgPayload(), board: G.netBoard || '', color: oppSide(netSide) });
        if (G.pvp === 'net' || G.mode === 'net') toast('新的一局 · 已同步给对手');
      } else {
        toast('等房主开新的一局');
      }
      return;
    }
    newState();
    if ((G.mode === 'ai' || G.mode === 'stage') && G.side === 'b') setTimeout(maybeAI, 500);
  });

  /* ============================ 联机 ============================ */
  // 只交换两条链接：邀请链接 #j=…  /  回传链接 #a=…
  function linkBase() { return location.origin + location.pathname; }
  function makeLink(tag, code) { return linkBase() + '#' + tag + '=' + encodeURIComponent(code); }
  function grabCode(str) {
    let v = String(str || '').trim();
    const m = v.match(/#[aj]=([^&\s]+)/);
    if (m) { try { v = decodeURIComponent(m[1]); } catch (e) { v = m[1]; } }
    return v.replace(/\s+/g, '');
  }
  function copyText(t, okMsg) {
    if (!t) return;
    const done = () => toast(okMsg || '已复制，发给对手即可');
    const fail = () => toast('已生成，请手动全选复制');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(done).catch(fail);
        return;
      }
    } catch (e) { /* ignore */ }
    fail();
  }
  function switchNetTab(name) {
    const isLobby = name === 'lobby', isHost = name === 'host';
    $('tabLobby').classList.toggle('on', isLobby);
    $('tabHost').classList.toggle('on', isHost);
    $('tabGuest').classList.toggle('on', name === 'guest');
    $('lobbyPane').style.display = isLobby ? '' : 'none';
    $('hostPane').style.display = isHost ? '' : 'none';
    $('guestPane').style.display = name === 'guest' ? '' : 'none';
    if (isLobby) { fillNick(); lobbyStart(); lobbyRender(); }
  }
  function switchTab(host) { switchNetTab(host ? 'host' : 'guest'); }

/* ---------- 大厅 / 房间 / 旁观 / 聊天（PeerJS 云信令，无自建服务器） ---------- */
  let peer = null, peerConn = null;
  const hostConns = new Map();                 // 房主侧：conn -> 'play' | 'spec'
  const ROOM_PREFIX = 'cqhx';
  let myRoomId = '', roomHeart = null;
  // 房间规则：由房主统一设定，客机与旁观一律跟随（避免两边诸侯/典故不一致而卡死）
  // 房间规则不落盘：刷新网页、退出房间即回默认（典故开·上限2·有诸侯·地形关·迷雾关）
  let netCfg = { ev: 'on', evMax: 2, vas: 'on', terr: 0, fog: 0 };
  function defaultRoomCfg() { return { ev: 'on', evMax: 2, vas: 'on', terr: 0, fog: 0 }; }
  function roomCfgPayload() {
    return {
      ev: netCfg.ev === 'off' ? 'off' : 'on',
      evMax: +netCfg.evMax === 99 ? 99 : (+netCfg.evMax === 4 ? 4 : 2),
      vas: netCfg.vas === 'off' ? 'off' : 'on',
      terr: netCfg.terr ? 1 : 0,
      board: netCfg.terr ? (G.terrBoard || G.netBoard || resolveBoard()) : '',
      fog: netCfg.fog ? 1 : 0
    };
  }
  function saveRoomCfg() { /* 房间规则只在本局有效，不持久化 */ }
  // 退出房间 / 退出对局：房间规则与地形、迷雾一并收回默认，免得带进下一局
  function resetRoomRules() {
    netCfg = defaultRoomCfg();
    G.netCfg = null;
    roomPub = true; roomSpec = false; netSide = 'r'; netRotate = true;
    paintRoomCfg();
    try { paintNetSide(); } catch (e) {}
  }
  function clearMatchLeftovers() {
    G.terrOn = false; G.terrBoard = ''; G.netBoard = ''; G.lastBoard = '';
    G.terrFromRoom = 0; G.fogFromRoom = 0;
    if (G.fog) {
      G.fog = false;
      try { localStorage.setItem(FOG_KEY, '0'); } catch (e) {}
      if (window.__fogPaint) window.__fogPaint();
    }
    G.stuck = -1;
    resetRoomRules();
  }
  function paintRoomCfg() {
    document.querySelectorAll('[data-rset]').forEach(el => {
      const k = el.dataset.rset;
      const v = k === 'evm' ? String(netCfg.evMax)
        : k === 'terr' ? (netCfg.terr ? 'on' : 'off')
        : k === 'fog' ? (netCfg.fog ? 'on' : 'off')
        : String(netCfg[k]);
      el.classList.toggle('on', v === el.dataset.val);
    });
    const er = $('rcEvmRow');
    if (er) er.style.opacity = netCfg.ev === 'off' ? '.45' : '';
  }
  // 客机/旁观：把房主设定落到本机
  function applyRoomCfg(c) {
    if (!c) return;
    const cur = Object.assign({ ev: 'on', evMax: 2, vas: 'on', terr: 0, fog: 0 }, G.netCfg || netCfg || {});
    G.netCfg = {
      ev: c.ev == null ? cur.ev : (c.ev === 'off' ? 'off' : 'on'),
      evMax: c.evMax == null ? (+cur.evMax || 2) : (+c.evMax === 99 ? 99 : (+c.evMax === 4 ? 4 : 2)),
      vas: c.vas == null ? cur.vas : (c.vas === 'off' ? 'off' : 'on'),
      terr: c.terr == null ? (+cur.terr ? 1 : 0) : (c.terr ? 1 : 0),
      fog: c.fog == null ? (+cur.fog ? 1 : 0) : (c.fog ? 1 : 0)
    };
    netCfg = Object.assign({}, netCfg, G.netCfg);
    G.cfgGot = 1;
    G.events = G.netCfg.ev === 'on';
    G.evMax = G.netCfg.evMax;
    G.vassal = G.netCfg.vas;
    G.terrOn = !!G.netCfg.terr;
    if (c.board) { G.netBoard = c.board; G.terrBoard = c.board; G.lastBoard = c.board; }
    else if (!G.terrOn) { G.netBoard = ''; G.terrBoard = ''; }
    const fz = !!G.netCfg.fog;
    if (fz !== !!G.fog) {
      G.fog = fz;
    if (c.fog != null) G.fogFromRoom = 1;
    if (c.terr != null) G.terrFromRoom = 1;
      try { localStorage.setItem(FOG_KEY, G.fog ? '1' : '0'); } catch (e) {}
      if (window.__fogPaint) window.__fogPaint();
    }
    const tip = $('guestCfgTip');
    if (tip) {
      tip.textContent = '房主设定：典故 ' + (G.netCfg.ev === 'on' ? ('开 · 上限' + (G.netCfg.evMax === 99 ? '不限' : G.netCfg.evMax + ' 次')) : '关')
        + ' · 诸侯 ' + (G.netCfg.vas === 'on' ? '有' : '无')
        + ' · 地形 ' + (G.terrOn ? '开' : '关')
        + ' · 迷雾 ' + (G.fog ? '开' : '关');
    }
    paintRoomCfg();
    try { if (G.started) { syncUI(); draw(); } } catch (e) {}
  }
  function pushRoomCfg() {
    if (G.netRole !== 'host') return;
    const payload = Object.assign({ type: 'cfg' }, roomCfgPayload(), { clock: G.netClock || null });
    try { netSend(payload); } catch (e) {}
  }

  // 房间公开/旁观也只在本局有效：默认公开、默认不许旁观，刷新即回默认
  let roomPub = true, roomSpec = false;
  let netNick = (function () { try { const v = localStorage.getItem('cq_nick_v1'); if (v) return v; } catch (e) {} return '无名客'; })();

  const LOBBY_TOPIC = 'cqhx_lobby_v1';
  let lobbyES = null, lobbyRooms = new Map(), lobbyPruneT = null, lobbyLive = false;

  function nickname() {
    const el = $('netNick');
    const v = el ? String(el.value || '').trim().slice(0, 10) : '';
    if (v) { netNick = v; try { localStorage.setItem('cq_nick_v1', v); } catch (e) {} }
    return netNick || '无名客';
  }
  function fillNick() { const el = $('netNick'); if (el && !el.value) el.value = netNick || '无名客'; }

  /* ------------------------ 大厅（公开房间广播） ------------------------ */
  function lobbyPublish(obj) {
    try {
      fetch('https://ntfy.sh/' + LOBBY_TOPIC, { method: 'POST', body: JSON.stringify(obj) }).catch(() => {});
    } catch (e) { /* 中继不可用：大厅留空，房间码仍可直连 */ }
  }
  function lobbyHint(t, cls) {
    const el = $('lobbyHint');
    if (el) { el.textContent = t || ''; el.className = 'net-status' + (cls ? ' ' + cls : ''); }
  }
  function lobbyStart() {
    fillNick();
    if (lobbyES) return;
    if (typeof EventSource === 'undefined') { lobbyHint('此浏览器不支持大厅，请用房间码直连', 'err'); return; }
    try { lobbyES = new EventSource('https://ntfy.sh/' + LOBBY_TOPIC + '/sse?since=2m'); }
    catch (e) { lobbyHint('大厅暂不可用 · 可用房间码直连', 'err'); return; }
    lobbyES.onopen = () => { lobbyLive = true; lobbyHint('大厅已连接 · 房间自动刷新', 'ok'); lobbyRender(); };
    lobbyES.onerror = () => {
      if (lobbyLive) { lobbyLive = false; lobbyHint('大厅中继中断，正在重连…', 'err'); }
      else lobbyHint('大厅连不上（中继被拦）· 可用房间码直连', 'err');
    };
    lobbyES.onmessage = e => {
      let o = null, m = null;
      try { o = JSON.parse(e.data); } catch (x) { return; }
      try { m = JSON.parse(o.message || ''); } catch (x) { return; }
      if (!m || !m.id) return;
      if (m.t === 'bye') { if (lobbyRooms.delete(m.id)) lobbyRender(); return; }
      if (m.t !== 'open') return;
      if (m.id === myRoomId) return;
      const at = +m.ts || Date.now();
      if (Date.now() - at > 17000) return;              // 补发的旧心跳，不显示
      lobbyRooms.set(m.id, { m: m, at: at });
      lobbyRender();
    };
    if (!lobbyPruneT) lobbyPruneT = setInterval(lobbyPrune, 2000);
  }
  function lobbyPrune() {
    const now = Date.now();
    let hit = false;
    for (const [k, v] of lobbyRooms) if (now - v.at > 17000) { lobbyRooms.delete(k); hit = true; }
    if (hit) lobbyRender();
  }
  function lobbyRender() {
    const box = $('lobbyList'), cnt = $('lobbyCnt');
    if (!box) return;
    const rows = [...lobbyRooms.values()].sort((a, b) => (b.m.full ? 0 : 1) - (a.m.full ? 0 : 1));
    if (cnt) cnt.textContent = rows.length + ' 间';
    if (!rows.length) {
      box.innerHTML = '<div class="lobby-empty">' + (lobbyLive ? '暂无公开房间 · 可自己开一间' : '正在接入大厅…') + '</div>';
      return;
    }
    box.innerHTML = '';
    rows.forEach(({ m }) => {
      const row = document.createElement('div');
      row.className = 'lobby-row';
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = m.host || '无名客';
      const meta = document.createElement('span'); meta.className = 'meta';
      meta.textContent = (m.mode && m.mode !== '普通对弈' ? m.mode + ' · ' : '')
        + (m.full ? '2/2 对局中' : '1/2 等人') + (m.spec ? ' · 可旁观' : '');
      const sp = document.createElement('span'); sp.className = 'sp';
      const go = document.createElement('button');
      go.className = 'go' + (m.full ? ' watch' : '');
      go.textContent = m.full ? (m.spec ? '旁 观' : '已 满') : '入 座';
      go.disabled = !!m.full && !m.spec;
      go.addEventListener('click', () => { if (!go.disabled) lobbyJoin(m.id); });
      row.appendChild(nm); row.appendChild(meta); row.appendChild(sp); row.appendChild(go);
      box.appendChild(row);
    });
  }
  function lobbyJoin(id) {
    if (!id) return;
    switchNetTab('guest');
    const inp = $('roomInput'); if (inp) inp.value = id;
    joinRoom(id);
  }

  function roomUrl(id, side) { return linkBase() + '#r=' + id + '&s=' + (side || 'r'); }
  function peerAlive() { return typeof Peer !== 'undefined'; }
  function stopHeartbeat() { if (roomHeart) { clearInterval(roomHeart); roomHeart = null; } }
  function roomReset() {
    if (myRoomId && roomPub) { try { lobbyPublish({ t: 'bye', id: myRoomId, ts: Date.now() }); } catch (e) {} }
    stopHeartbeat();
    myRoomId = '';
    hostConns.clear();
    if (peer) { try { peer.destroy(); } catch (e) {} }
    peer = null; peerConn = null;
    if (G.spectator) { G.spectator = false; G.netRole = null; }
  }
  let netPingT = null, lastNetRecv = Date.now();
  function startNetWatch() {
    if (netPingT) return;
    lastNetRecv = Date.now();
    netPingT = setInterval(() => {
      if (!G.started || (G.mode !== 'net' && G.pvp !== 'net')) { clearInterval(netPingT); netPingT = null; return; }
      try { netSend({ type: 'ping' }); } catch (e) {}
      if (document.hidden) return;   // 后台挂起时先不判，回到前台再算
      if (Date.now() - lastNetRecv > 12000) {
        clearInterval(netPingT); netPingT = null;
        leaveNetGame(true);
        toast('与对手失联 · 本局结束，规则已复位');
      }
    }, 3000);
  }

  function netLive() {
    if (peerConn && peerConn.open) return true;              // 手动换码 / 单条对局通道
    if (hostConns.size > 0) return true;                     // 大厅建房的多条通道
    try { if (window.Net && Net.connected) return true; } catch (e) {}
    return false;
  }

  // 离开房间 / 对手掉线：把对局状态、房间规则、残留地形迷雾一次性收干净
  // 清空棋盘预览：退出房间、再进新房时，别让上一局的人马还留在棋盘上
  function resetBoardBehind() {
    try {
      G.st = E.newGame({ vassal: false, variant: 'pengyue', evMax: 0, terr: null });
      G.legal = []; G.sel = -1; G.hints = []; G.last = null;
      G.hist = []; G.log = []; G.posCount = {}; G.over = true; G.started = false;
      G.lastKill = null; G.inst = {}; G.instUsed = {};
      draw();
    } catch (e) {}
  }

  function leaveNetGame(silent) {
    try { if (window.Net && Net.pc) Net.close(); } catch (e) {}
    if (peer) { try { peer.destroy(); } catch (e) {} }
    peer = null; peerConn = null;
    try { hostConns.clear(); } catch (e) {}
    try { stopHeartbeat(); } catch (e) {}
    if (myRoomId && roomPub) { try { lobbyPublish({ t: 'bye', id: myRoomId }); } catch (e) {} }
    myRoomId = '';
    if (netPingT) { clearInterval(netPingT); netPingT = null; }
    G.over = true; G.busy = false; G.thinking = false; G.started = false;
    G.net = false; G.netRole = null; G.spectator = false;
    G.stage = null; G.pendingStage = null; G.pvp = null;
    document.body.classList.remove('playing');
    try { chatShow(false); } catch (e) {}
    const cdk = $('chatDock'); if (cdk) cdk.classList.remove('show');
    try { applyFacVars(); } catch (e) {}
    clearMatchLeftovers();
    try { if (window.__terrPaint) window.__terrPaint(); } catch (e) {}
    try { paintStartOpts(); } catch (e) {}
    resetBoardBehind();
    const ns = $('netScreen'); if (ns) ns.classList.remove('show');
    const ss = $('startScreen'); if (ss) ss.classList.add('show');
    if (!silent) toast('已离开房间 · 规则与地形已复位');
  }

  function roomSay(isHost, txt, cls) {
    const el = $(isHost ? 'roomStatus' : 'roomStatus2');
    if (el) { el.textContent = txt; el.className = 'net-status' + (cls ? ' ' + cls : ''); }
  }
  function pubRoomState() {
    if (!myRoomId || !roomPub) return;
    lobbyPublish({
      t: 'open', id: myRoomId, host: nickname(), spec: roomSpec ? 1 : 0,
      mode: G.pendingStage ? ('剧情 · ' + G.pendingStage.name) : '普通对弈',
      full: (peerConn && peerConn.open) ? 1 : 0, ts: Date.now()
    });
  }
  function startHeartbeat() {
    stopHeartbeat();
    if (!roomPub || !myRoomId) return;
    pubRoomState();
    roomHeart = setInterval(pubRoomState, 7000);
  }

  function sendRaw(conn, obj) { try { if (conn && conn.open) conn.send(JSON.stringify(obj)); } catch (e) {} }
  function netSend(obj) {
    // 手动换码路径没有 hostConns 记录，必须回落到 Net.send，否则房主发不出任何消息
    if (hostConns.size) {
      for (const conn of hostConns.keys()) sendRaw(conn, obj);
      return;
    }
    if (peerConn && peerConn.open) { sendRaw(peerConn, obj); return; }
    Net.send(obj);
  }

  /* ------------------------ 对局聊天 ------------------------ */
  let chatOpen = false, chatNew = 0;
  function chatLabel() {
    if (G.spectator) return '观';
    const c = G.netColor || (G.mode === 'net' ? null : G.side);
    return c === 'r' ? '汉' : c === 'b' ? '楚' : '观';
  }
  function paintChatBadge() {
    const b = $('chatBadge'); if (!b) return;
    b.textContent = chatNew > 9 ? '9+' : String(chatNew);
    b.classList.toggle('on', chatNew > 0);
  }
  function chatShow(v) {
    chatOpen = !!v;
    const whoEl = $('chatWho');
    if (whoEl) whoEl.textContent = chatLabel() + ' · ' + nickname();
    const pane = $('chatPane'); if (pane) pane.classList.toggle('show', chatOpen);
    if (chatOpen) { chatNew = 0; paintChatBadge(); const i = $('chatInput'); if (i) setTimeout(() => { try { i.focus(); } catch (e) {} }, 40); }
  }
  function chatPush(m, mine) {
    const list = $('chatList'); if (!list) return;
    const d = document.createElement('div');
    d.className = 'chat-msg' + (mine ? ' me' : '') + (m.side === '观' && !mine ? ' spec' : '');
    const w = document.createElement('span'); w.className = 'who';
    w.textContent = (m.side ? m.side + ' · ' : '') + (m.name || '无名客');
    const t = document.createElement('span'); t.className = 'tx'; t.textContent = m.text || '';
    d.appendChild(w); d.appendChild(t);
    list.appendChild(d);
    while (list.children.length > 120) list.removeChild(list.firstChild);
    list.scrollTop = list.scrollHeight;
    if (!mine) toast((m.side ? m.side + ' ' : '') + (m.name || '') + '：' + (m.text || '').slice(0, 40));
    if (!chatOpen && !mine) { chatNew++; paintChatBadge(); }
  }
  function chatSys(txt) {
    const list = $('chatList'); if (!list) return;
    const d = document.createElement('div'); d.className = 'chat-msg sys'; d.textContent = txt;
    list.appendChild(d); list.scrollTop = list.scrollHeight;
  }
  function chatSendNow(txt) {
    const el = $('chatInput');
    const t = String(txt == null ? (el ? el.value : '') : txt).trim().slice(0, 80);
    if (!t) return;
    const m = { type: 'chat', name: nickname(), side: chatLabel(), text: t };
    chatPush(m, true);
    netSend(m);
    if (el) el.value = '';
  }
  function chatRecv(m) {
    if (!m || !m.text) return;
    chatPush({ name: String(m.name || '无名客').slice(0, 12), side: m.side, text: String(m.text).slice(0, 80) }, false);
  }

  /* ------------------------ 连接装配 ------------------------ */
  function syncSpecs() {
    if (G.netRole !== 'host') return;
    for (const [c, r] of hostConns) if (r === 'spec') sendFull(c);
  }
  function sendFull(conn) {
    let st = null;
    try { st = JSON.parse(JSON.stringify(G.st)); } catch (e) { return false; }
    sendRaw(conn, { type: 'full', mode: G.mode === 'stage' ? 'stage' : 'net', stage: G.stage ? G.stage.id : null, st: st, cfg: roomCfgPayload() });
    return true;
  }
  function attachConn(conn, isHost, role) {
    if (isHost) hostConns.set(conn, role);
    conn.on('open', () => {
      if (isHost) {
        if (role === 'play') {
          peerConn = conn;
          G.netColor = netSide; G.netRole = 'host'; G.spectator = false;
          const bdNow = G.terrOn ? resolveBoard() : '';
          G.netBoard = bdNow;
          sendRaw(conn, { type: 'role', role: 'play', color: oppSide(netSide), name: nickname(), terr: netCfg.terr ? 1 : 0, board: bdNow, cfg: roomCfgPayload() });
          roomSay(true, '已连上 · 开局', 'ok');
          pubRoomState();
          if (location.hash) { try { history.replaceState(null, '', location.pathname); } catch (e) {} }
          netOnOpen();
        } else {
          sendRaw(conn, { type: 'role', role: 'spec' });
          if (G.started) sendFull(conn);
          toast('有观战者入席');
        }
      } else {
        peerConn = conn;                          // 客机：发往房主的唯一通道
        sendRaw(conn, { type: 'hello', name: nickname() });
        roomSay(false, '已接入 · 等房主确认', 'ok');
      }
    });
    conn.on('data', d => {
      let msg = d;
      if (typeof d === 'string') { try { msg = JSON.parse(d); } catch (e) { return; } }
      netOnData(msg, conn);
    });
    conn.on('close', () => {
      if (isHost) {
        hostConns.delete(conn);
        if (peerConn === conn) {
          peerConn = null; pubRoomState();
          roomSay(true, '对手已离开 · 座位空出，可继续等人', 'err');
          toast('对手已离开房间');
        } else {
          toast('观战者离开');
        }
      } else if (G.spectator) {
        toast('房主已断开 · 旁观结束');
      } else {
        toast('对手已离开房间');
      }
    });
    conn.on('error', e => roomSay(isHost, '联机异常：' + ((e && e.type) || e), 'err'));
  }
  function onPeerConn(conn) {
    let seatFree = true;
    for (const r of hostConns.values()) if (r === 'play') seatFree = false;
    const midGame = G.started && !G.over;
    if (seatFree && !midGame) attachConn(conn, true, 'play');
    else if (roomSpec) attachConn(conn, true, 'spec');
    else {
      conn.on('open', () => {
        sendRaw(conn, { type: 'deny', why: '满员' });
        setTimeout(() => { try { conn.close(); } catch (e) {} }, 500);
      });
    }
  }

  function oppSide(c) { return c === 'r' ? 'b' : 'r'; }
  // 先手与轮换同样不落盘：默认房主执红先行、默认轮换开
  let netSide = 'r';
  let netRotate = true;
  function saveNetPref() { /* 先手/轮换/公开/旁观只在本局有效，刷新与退出即回默认 */ }
  function paintNetSide() {
    document.querySelectorAll('[data-nside]').forEach(el => el.classList.toggle('on', el.dataset.nside === netSide));
    const rot = $('btnRotate');
    if (rot) { rot.classList.toggle('on', netRotate); rot.textContent = netRotate ? '轮换阵营 · 开' : '轮换阵营 · 关'; }
    const tip = $('rotTip');
    if (tip) tip.textContent = netRotate
      ? ('本局你执' + (netSide === 'r' ? '红' : '黑') + '，下局自动执' + (netSide === 'r' ? '黑' : '红'))
      : ('每局都执' + (netSide === 'r' ? '红' : '黑') + '，不轮换');
    const pb = $('btnPubRoom'), pv = $('btnPrivRoom'), so = $('btnSpecOn'), sf = $('btnSpecOff');
    if (pb) pb.classList.toggle('on', roomPub);
    if (pv) pv.classList.toggle('on', !roomPub);
    if (so) so.classList.toggle('on', roomSpec);
    if (sf) sf.classList.toggle('on', !roomSpec);
  }
  function hostRoom() {
    if (!peerAlive()) { toast('联机组件未加载，请用「手动换码」'); return; }
    roomReset();
    const id = ROOM_PREFIX + '-' + Math.random().toString(36).slice(2, 8);
    myRoomId = id;
    roomSay(true, '正在开房…');
    peer = new Peer(id, { debug: 0 });
    peer.on('open', () => {
      const link = roomUrl(id, netSide);
      const inp = $('roomLink'); if (inp) inp.value = link;
      copyText(link, roomPub ? '房间链接已复制 · 公开房已列在大厅' : '私密房链接已复制，发给对手');
      roomSay(true, roomPub ? '房间已开 · 已列在大厅，等对手入座' : '私密房已开 · 等对手点开链接', 'ok');
      startHeartbeat();
    });
    peer.on('connection', onPeerConn);
    peer.on('error', e => {
      const t = (e && e.type) || 'error';
      roomSay(true, t === 'unavailable-id' ? '房间号被占用，请再点一次' : '开房失败：' + t, 'err');
    });
  }
  function joinRoom(raw) {
    const txt = String(raw || '').trim();
    if (!txt) { toast('请先粘贴对手发来的房间链接'); return; }
    let id = '';
    const m = txt.match(/#r=([\w-]+)/) || txt.match(/(cqhx-[\w]+)/);
    if (m) id = m[1];
    else if (/^[\w-]+$/.test(txt)) id = ROOM_PREFIX + '-' + txt;
    if (!id) { toast('链接格式不对，请整条粘贴'); return; }
    if (!peerAlive()) { toast('联机组件未加载，请用「手动换码」'); return; }
    roomReset();
    roomSay(false, '正在接入房间…');
    peer = new Peer(null, { debug: 0 });
    peer.on('open', () => { attachConn(peer.connect(id, { reliable: true }), false, 'guest'); });
    peer.on('error', e => {
      const t = (e && e.type) || 'error';
      roomSay(false, t === 'peer-unavailable' ? '房间不存在或房主已离开' : '接入失败：' + t, 'err');
    });
  }

  (function bindDlg() {
    const next = $('btnDlgNext'), skip = $('btnDlgSkip'), scr = $('dlgScreen');
    if (next) next.addEventListener('click', e => { e.stopPropagation(); dlgNext(); });
    if (skip) skip.addEventListener('click', e => { e.stopPropagation(); $('dlgText').textContent = ''; closeDialogue(); });
    if (scr) scr.addEventListener('click', () => dlgNext());
  })();

  function bindNet() {
    $('tabLobby').addEventListener('click', () => switchNetTab('lobby'));
    $('tabHost').addEventListener('click', () => switchNetTab('host'));
    $('tabGuest').addEventListener('click', () => switchNetTab('guest'));
    $('btnLobbyRefresh').addEventListener('click', () => {
      if (!lobbyES) lobbyStart();
      lobbyRooms.clear(); lobbyRender();
      lobbyHint('正在刷新大厅…');
      setTimeout(() => { if (!lobbyRooms.size) lobbyHint(lobbyLive ? '暂无公开房间 · 可自己开一间' : '大厅连不上（中继被拦）· 可用房间码直连', lobbyLive ? '' : 'err'); }, 2200);
    });
    const nickEl = $('netNick');
    if (nickEl) nickEl.addEventListener('change', () => { nickname(); });
    $('btnNetBack').addEventListener('click', () => leaveNetGame());

    $('btnHostGen').addEventListener('click', async () => {
      $('hostStatus').textContent = '正在生成…'; $('hostStatus').className = 'net-status';
      try {
        const code = await Net.host(code2 => { $('hostCode').value = code2; });
        $('hostCode').value = code;
        const link = makeLink('j', code);
        $('hostLink').value = link;
        copyText(link, '邀请链接已复制，发给对手');
        $('hostStatus').textContent = '邀请链接就绪 · 等对手回传链接';
        $('hostStatus').className = 'net-status ok';
      } catch (e) {
        $('hostStatus').textContent = '生成失败：' + e.message;
        $('hostStatus').className = 'net-status err';
      }
    });
    $('btnHostLinkCopy').addEventListener('click', () => copyText($('hostLink').value, '邀请链接已复制'));
    $('btnHostFinish').addEventListener('click', async () => {
      const v = grabCode($('hostAnswer').value);
      if (!v) { toast('请先粘贴对手回传的链接'); return; }
      $('hostStatus').textContent = '正在连接…'; $('hostStatus').className = 'net-status';
      try {
        await Net.hostAccept(v);
        $('hostStatus').textContent = '连接成功，你执红先行';
        G.netRole = 'host'; G.netColor = netSide;
        $('hostStatus').className = 'net-status ok';
        if (location.hash) { try { history.replaceState(null, '', location.pathname); } catch (e) {} }
        if (G.pendingStage) return;        // 剧本联机：等数据通道开启后由 netOnOpen 开局
        // 不在这里直接开局：等数据通道开启由 netOnOpen 统一摆谱，通道没通就不会留下半截棋盘
        clearTimeout(G.netStartT);
        G.netStartT = setTimeout(() => {
          if (!G.started) {
            $('hostStatus').textContent = '通道未通 · 稍候重试，或改用开房链接';
            $('hostStatus').className = 'net-status err';
          }
        }, 9000);
      } catch (e) {
        $('hostStatus').textContent = '连接失败：' + e.message;
        $('hostStatus').className = 'net-status err';
      }
    });

    $('btnGuestGen').addEventListener('click', async () => {
      const v = grabCode($('guestOffer').value);
      if (!v) { toast('请先粘贴邀请链接'); return; }
      $('guestStatus').textContent = '正在入局…'; $('guestStatus').className = 'net-status';
      try {
        const answer = await Net.join(v);
        $('guestAnswer').value = answer;
        const link = makeLink('a', answer);
        $('guestLink').value = link;
        copyText(link, '回传链接已复制，发回给对手');
        $('guestStatus').textContent = '回传链接已就绪 · 发回对手即可开局（你执黑）';
        G.netRole = 'guest'; G.netColor = 'b';
        $('guestStatus').className = 'net-status ok';
      } catch (e) {
        $('guestStatus').textContent = '失败：' + e.message;
        $('guestStatus').className = 'net-status err';
      }
    });
    $('btnGuestCopy').addEventListener('click', () => copyText($('guestLink').value, '回传链接已复制'));

    // 一条链接开房
    const rh = $('btnRoomHost'), rj = $('btnRoomJoin');
    if (rh) rh.addEventListener('click', hostRoom);
    if (rj) rj.addEventListener('click', () => joinRoom(($('roomInput') || {}).value));
    const rlc = $('btnRoomLinkCopy');
    if (rlc) rlc.addEventListener('click', () => copyText(($('roomLink') || {}).value, '房间链接已复制'));
    const ri = $('roomInput');
    if (ri) ri.addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(ri.value); });
    const altH = $('btnAltHost'), altG = $('btnAltGuest');
    if (altH) altH.addEventListener('click', () => {
      const b = $('altHost'); const on = b.style.display === 'none';
      b.style.display = on ? '' : 'none'; altH.textContent = on ? '收起手动换码' : '连不上？改用手动换码';
    });
    if (altG) altG.addEventListener('click', () => {
      const b = $('altGuest'); const on = b.style.display === 'none';
      b.style.display = on ? '' : 'none'; altG.textContent = on ? '收起手动换码' : '连不上？改用手动换码';
    });

    // 房主执色 / 轮换阵营
    document.querySelectorAll('[data-nside]').forEach(el => {
      el.addEventListener('click', () => { netSide = el.dataset.nside; saveNetPref(); paintNetSide(); });
    });
    const rotBtn = $('btnRotate');
    if (rotBtn) rotBtn.addEventListener('click', () => { netRotate = !netRotate; saveNetPref(); paintNetSide(); });
    // 公开 / 私密、是否旁观
    const pbR = $('btnPubRoom'), pvR = $('btnPrivRoom'), spOn = $('btnSpecOn'), spOff = $('btnSpecOff');
    if (pbR) pbR.addEventListener('click', () => {
      if (roomPub) return;
      roomPub = true; saveNetPref(); paintNetSide();
      if (myRoomId) { startHeartbeat(); roomSay(true, '已转为公开房 · 列在大厅', 'ok'); }
    });
    if (pvR) pvR.addEventListener('click', () => {
      if (!roomPub) return;
      roomPub = false; saveNetPref(); paintNetSide();
      stopHeartbeat();
      if (myRoomId) { lobbyPublish({ t: 'bye', id: myRoomId }); roomSay(true, '已转为私密房 · 仅凭链接加入', 'ok'); }
    });
    if (spOn) spOn.addEventListener('click', () => { roomSpec = true; saveNetPref(); paintNetSide(); pubRoomState(); toast('已允许旁观 · 满员后仍可观战'); });
    if (spOff) spOff.addEventListener('click', () => { roomSpec = false; saveNetPref(); paintNetSide(); pubRoomState(); toast('已关闭旁观 · 满员即不可入'); });
    // 房间规则（房主专属）：典故／上限／诸侯／地形／迷雾
    document.querySelectorAll('[data-rset]').forEach(el => {
      el.addEventListener('click', () => {
        const k = el.dataset.rset, v = el.dataset.val;
        if (k === 'evm') { /* 上限写 evMax */ }
        else if (k === 'terr') netCfg.terr = v === 'on' ? 1 : 0;
        else if (k === 'fog') netCfg.fog = v === 'on' ? 1 : 0;
        else netCfg[k] = v;
        if (k === 'evm') netCfg.evMax = +v;
        if (k === 'terr') {                 // 房主本机也随设定走（棋盘仍取外观里选的那张）
          G.terrOn = !!netCfg.terr;
          if (G.terrOn) { if (!G.netBoard && G.mode === 'net' && G.netRole === 'host') G.netBoard = resolveBoard(); }
          else { G.terrBoard = ''; G.netBoard = ''; }
        }
        if (k === 'fog') { G.fog = !!netCfg.fog; try { localStorage.setItem(FOG_KEY, G.fog ? '1' : '0'); } catch (e) {} if (window.__fogPaint) window.__fogPaint(); }
        saveRoomCfg(); paintRoomCfg();
        if (myRoomId) pubRoomState();
        pushRoomCfg();
        if (G.started && (k === 'ev' || k === 'evm' || k === 'vas' || k === 'terr')) toast('房主设定已记下 · 下一局生效');
      });
    });


    // 对局聊天
    const ct = $('chatTab'), cm = $('chatMin'), cs = $('chatSend'), ci = $('chatInput');
    if (ct) ct.addEventListener('click', () => chatShow(!chatOpen));
    if (cm) cm.addEventListener('click', () => chatShow(false));
    if (cs) cs.addEventListener('click', () => chatSendNow());
    if (ci) ci.addEventListener('keydown', e => {
      if (e.key === 'Escape') { chatShow(false); e.stopPropagation(); return; }
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); chatSendNow(); }
      e.stopPropagation();
    });
    document.querySelectorAll('#chatDock [data-qs]').forEach(b => b.addEventListener('click', () => chatSendNow(b.dataset.qs)));
    window.addEventListener('pagehide', () => {
      if (myRoomId && roomPub) {
        try { fetch('https://ntfy.sh/' + LOBBY_TOPIC, { method: 'POST', body: JSON.stringify({ t: 'bye', id: myRoomId }), keepalive: true }); } catch (e) {}
      }
    });
    paintNetSide();
    paintRoomCfg();

    // 点开对手发来的链接：自动识别并推进
    if (/#r=/.test(location.hash || '')) {
      $('startScreen').classList.remove('show');
      $('netScreen').classList.add('show');
      switchNetTab('guest');
      const hRaw = decodeURIComponent((location.hash || '').replace(/^#/, ''));
      const rid = ((hRaw.match(/(?:^|&|#)r=([\w-]+)/) || [])[1] || '');
      if (ri && rid) ri.value = roomUrl(rid);
      setTimeout(() => joinRoom('#' + hRaw), 320);
    }
    const hm = (location.hash || '').match(/#([aj])=/);
    if (hm) {
      $('startScreen').classList.remove('show');
      $('netScreen').classList.add('show');
      if (hm[1] === 'j') {
        switchTab(false);
        $('guestOffer').value = decodeURIComponent((location.hash.split('#j=')[1] || ''));
        setTimeout(() => $('btnGuestGen').click(), 260);
      } else {
        switchTab(true);
        $('hostAnswer').value = decodeURIComponent((location.hash.split('#a=')[1] || ''));
        setTimeout(() => $('btnHostFinish').click(), 260);
      }
    }
  }

  function netOnOpen() {
    $('netScreen').classList.remove('show');
    G.net = true; G.spectator = false;
    if (!G.netRole) G.netRole = G.netColor === 'r' ? 'host' : 'guest';
    clearTimeout(G.netStartT);
    chatSys('对局已接通 · 有话直说');
    chatShow(false);
    if (G.netRole === 'host') setTimeout(() => {
      netSend(Object.assign({ type: 'cfg' }, roomCfgPayload(), { clock: G.netClock || null }));
    }, 120);
    if (G.pendingStage) {
      const sdef = G.pendingStage; G.pendingStage = null;
      if (G.netRole === 'host') netSend({ type: 'stage', id: sdef.id });
      startStageNet(sdef, G.netRole === 'host' ? 'r' : 'b');
      return;
    }
    // 房主先定棋盘再开局，客机等收到房主设定的棋盘/规则后再摆谱，避免两边棋盘与诸侯不一致
    clearTimeout(G.netWaitT);
    const startNetNow = () => {
      if (G.mode === 'stage' && G.stage) return;
      if (G.over) return;
      const rc0 = G.netCfg || netCfg;
      startGame({
        mode: 'net', netColor: G.netColor,
        events: rc0.ev !== 'off', evMax: +rc0.evMax || 2,
        vassal: rc0.vas === 'off' ? 'off' : 'on', vVariant: 'pengyue'
      });
      if (G.netRole === 'host') pushRoomCfg();   // 本局棋盘与规则一并下发
      toast(G.netColor === 'r' ? '已连接 · 你执红先行' : '已连接 · 你执黑后行');
    };
    if (G.netRole === 'host') {
      if (G.terrOn && !G.netBoard) { G.netBoard = resolveBoard(); G.terrBoard = G.netBoard; }
      setTimeout(startNetNow, 160);
    } else {
      G.cfgGot = 0;
      let waited = 0;
      const waitCfg = () => {
        if (G.mode === 'stage' && G.stage) return;
        waited += 120;
        if (G.cfgGot || waited >= 2200) startNetNow();
        else G.netWaitT = setTimeout(waitCfg, 120);
      };
      G.netWaitT = setTimeout(waitCfg, 120);
    }
  }

  // 剧本联机开局：双方各执一边，规则、军令、目标完全一致
  function startStageNet(sdef, color) {
    clearTimeout(G.netWaitT);
    $('netScreen').classList.remove('show');
    $('startScreen').classList.remove('show');
    G.stage = sdef;
    G.netColor = color;
    startGame({
      mode: 'stage', side: color, pvp: 'net', netColor: color, stage: sdef,
      level: sdef.level || 'normal',
      events: pickEv === 'on', evMax: Math.max(3, pickEvm)
    });
    toast('剧本联机 · ' + sdef.name + ' · 你执' + (color === 'r' ? '红' : '黑'));
  }

  function startSpectate(msg) {
    if (!msg || !msg.st) return;
    try { applyRoomCfg(msg.cfg); } catch (e) {}
    clearTimeout(G.netWaitT);
    G.spectator = true; G.net = true; G.netRole = 'spec'; G.netColor = null;
    G.mode = msg.mode === 'stage' ? 'stage' : 'net';
    G.stage = msg.stage ? (STAGE_BY_ID[msg.stage] || null) : null;
    G.pvp = G.mode === 'stage' ? 'net' : null;
    G.side = null;
    G.st = msg.st;
    G.started = true; G.over = false; G.busy = false;
    G.sel = -1; G.hints = []; G.hist = []; G.log = []; G.posCount = {}; G.repLog = {};
    G.inst = {}; G.instUsed = {}; G.amb = 0; G.vs = { ally: 0, used: 0, killed: false, defected: false, flipped: 0 };
    try { G.legal = E.legalMoves(G.st); } catch (e) { G.legal = []; }
    $('netScreen').classList.remove('show');
    $('startScreen').classList.remove('show');
    document.body.classList.add('playing');
    const cd0 = $('chatDock'); if (cd0) cd0.classList.add('show');
    applyFacVars();
    chatShow(false);
    chatSys('已入席旁观 · 只可观棋，不可落子');
    relayout(4);
    syncUI(); draw();
    toast('旁观中 · 只可观棋，不可落子');
  }

  function netOnData(msg, conn) {
    if (!msg) return;
    lastNetRecv = Date.now();
    if (msg.type === 'ping') { try { netSend({ type: 'pong' }); } catch (e) {} return; }
    if (msg.type === 'again') {
      try { applyRoomCfg(msg.cfg); } catch (e) {}
      if (msg.board) { G.netBoard = msg.board; G.terrBoard = msg.board; }
      if (msg.color) G.netColor = msg.color === 'r' ? 'r' : 'b';
      newState(); resumePlaying();
      toast('房主开了新的一局 · 你执' + (G.netColor === 'r' ? '红' : '黑'));
      return;
    }
    if (msg.type === 'role') {
      const scr = $('netScreen'); if (scr) scr.classList.remove('show');
      if (msg.role === 'play') {
        G.spectator = false;
        G.netRole = 'guest';
        G.netColor = msg.color === 'r' ? 'r' : 'b';
        if (msg.name) { netNick = String(msg.name).slice(0, 10); }
        // 地形与棋盘跟随房主
        if (msg.terr != null) G.terrOn = !!msg.terr;
        if (msg.board) { G.netBoard = msg.board; G.terrBoard = msg.board; G.lastBoard = msg.board; }
        else { G.netBoard = ''; if (!G.terrOn) G.terrBoard = ''; }
        applyRoomCfg(msg.cfg || { terr: msg.terr ? 1 : 0, board: msg.board });
        netOnOpen();
      } else {
        G.spectator = true; G.netRole = 'spec'; G.netColor = null;
        chatShow(true);
        chatSys('已入席旁观 · 等房主落子');
        toast('已入席旁观 · 只可观棋');
      }
      return;
    }
    if (msg.type === 'deny') {
      roomSay(false, '房间已满，且房主未开旁观', 'err');
      toast('房间已满，且房主未开旁观');
      const scr2 = $('netScreen'); if (scr2) scr2.classList.add('show');
      switchNetTab('lobby');
      return;
    }
    if (msg.type === 'full') { startSpectate(msg); return; }
    if (msg.type === 'hello') { return; }
    if (msg.type === 'chat') {
      chatRecv(msg);
      if (G.netRole === 'host') {                 // 房主把话转给其余人（含旁观）
        for (const c of hostConns.keys()) if (c !== conn) sendRaw(c, msg);
      }
      return;
    }
    if (msg.type === 'move') {
      if (!G.st) return;
      // 局面已走到这一步（重复投递/对手重发）就直接忽略，不再弹「无效着法」
      if (msg.mv && msg.mv.ply != null && msg.mv.ply < (G.st.ply || 0)) return;
      const mv = E.findMove(G.st, msg.mv);
      if (mv && msg.mv.swaps) mv.swaps = msg.mv.swaps;
      if (mv) play(mv, true);
      else if (!G.spectator && msg.mv && msg.mv.ply === G.st.ply) toast('收到无效着法');
    } else if (msg.type === 'event') {
      if (!G.st) return;
      const ev = E.startEvent(G.st, msg.id);
      if (ev) { G.legal = E.legalMoves(G.st); showEvent(ev); syncUI(); draw(); }
    } else if (msg.type === 'restart') {
      if (G.spectator) return;
      newState();
    } else if (msg.type === 'stage') {
      const sdef = STAGE_BY_ID[msg.id];
      if (!sdef) return;
      if (G.spectator) { G.stage = sdef; return; }
      startStageNet(sdef, G.netRole === 'guest' ? 'b' : 'r');
    } else if (msg.type === 'cfg') {
      if (G.spectator) return;
      if (msg.clock) {
        G.netClock = { on: !!msg.clock.on, sec: +msg.clock.sec || 90 };
        if (window.__clkPaint) window.__clkPaint();
        G.clockLeft = G.netClock.sec;
        syncClockUI();
        toast('房主设定：每手限时 ' + (G.netClock.on ? Math.round(G.netClock.sec / 60 * 10) / 10 + ' 分钟' : '关'));
      }
      const hadCfg = !!(msg.ev || msg.vas || msg.terr != null || msg.fog != null || msg.evMax);
      if (hadCfg) {
        const fzBefore = !!G.fog;
        applyRoomCfg(msg);
        if (!!G.fog !== fzBefore) toast(G.fog ? '房主设定：棋迷雾 开启' : '房主设定：棋迷雾 关闭');
        else toast('房主设定已更新 · 随房主');
      }
    }
  }

  /* ============================ 主循环 ============================ */
  let lastTs = 0;
  function loop(ts) {
    const dt = Math.min(60, ts - (lastTs || ts));
    lastTs = ts;
    updateFx(dt);
    if (netPlay() && G.netClock && G.netClock.on && G.started && !G.over) {
      if (G.clockLeft > 0) {
        G.clockLeft -= dt / 1000;
        if (G.clockLeft <= 0) { G.clockLeft = 0; syncClockUI(); clockLose(); }
        else syncClockUI();
      }
    }
    if (W) draw();
    requestAnimationFrame(loop);
  }

  function boot() {
    try { Bgm.init(); } catch (e) {}
    const Net_ = window.Net;
    window.addEventListener('pageshow', e => {
      if (!e.persisted) return;
      if (G.started && (G.mode === 'net' || G.pvp === 'net') && !netLive()) leaveNetGame(true);
    });
    window.__netHooks = { onOpen: netOnOpen, onData: netOnData, onClose: () => {
      if (G.started && (G.mode === 'net' || G.pvp === 'net')) {
        leaveNetGame(true);
        toast('对手已离开 · 本局结束，规则已复位');
      }
    } };
    try { bindNet(); } catch (e) { console.warn(e); }
    renderAch();
    renderStages();
    applySkin(G.skin, false);
    layout();
    // 只响应「宽度」变化：棋盘自身高度变化不应再触发重排，否则会形成自激抖动
    let roW = -1;
    const colEl = document.querySelector('.board-col');
    new ResizeObserver(ents => {
      const w = ents[0].contentRect.width;
      if (Math.abs(w - roW) < 1) return;
      roW = w; layout();
    }).observe(colEl || cv.parentElement);
    let rzT = null;
    window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(layout, 200); });
    // 技能条显隐会改变棋盘可用高度，变化后重算版式
    let lytTimer = null;
    const lytRe = () => { clearTimeout(lytTimer); lytTimer = setTimeout(layout, 130); };
    const mo = new MutationObserver(lytRe);
    for (const id of ['skillbar', 'ebar', 'vbar']) {
      const el = $(id); if (el) mo.observe(el, { attributes: true, subtree: true, childList: true, attributeFilter: ['style'] });
    }
    // 页面内若出现「AI生成」浮标（部分容器会注入），一律隐藏，避免遮挡棋盘
    (function hideAiMark() {
      const RE = /^\s*(AI\s*生成|AI\s*生成内容|由\s*AI\s*生成)\s*$/i;
      const sweep = root => {
        const all = root.querySelectorAll ? root.querySelectorAll('div,span,p,img,a,button') : [];
        for (const el of all) {
          if (el.__aiHidden) continue;
          const t = (el.textContent || '').trim();
          if (t && t.length < 20 && RE.test(t) && el.children.length <= 2 &&
              el.querySelector('canvas,svg,video') == null) {
            const cs = getComputedStyle(el);
            if (cs.position === 'fixed' || cs.position === 'sticky' || parseFloat(cs.zIndex) > 50 || el.tagName === 'IMG') {
              el.__aiHidden = 1; el.style.setProperty('display', 'none', 'important');
            }
          }
        }
      };
      sweep(document.body);
      new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) sweep(n.parentNode || document.body); })
        .observe(document.body, { childList: true, subtree: true });
    })();
    requestAnimationFrame(loop);
    // 首屏先摆一副静态棋
    newState();
    document.addEventListener('click', () => Sfx.init(), { once: true });
    void Net_;
  }

  // 调试/自测钩子
  window.__cq = {
    E: E, G: G, Sfx: Sfx, Bgm: Bgm, sim: sim,
    get flip() { return FLIP; },
    get state() { return G.st; },
    get legal() { return G.legal; },
    play(mv) { play(mv); },
    auto() { const mv = AI.pickMove(G.st, AI.LEVELS.easy); if (mv) { play(mv); return true; } return false; },
    aiPick(level) { const mv = AI.pickMove(G.st, AI.LEVELS[level || 'normal']); if (mv) { play(mv); return true; } return false; },
    get over() { return G.over; },
    end(res, note) { endGame(res || 'r', note || ''); },
    get result() { return G.result; },
    setup(list) {
      G.st = E.newGame({ vassal: G.mode !== 'stage' && G.vassal === 'on', variant: G.vVariant || 'pengyue' });
      G.st.b = new Array(90).fill(null);
      for (const a of list) G.st.b[a[1] * 9 + a[0]] = { t: a[2], c: a[3], id: G.st.uid++ };
      G.st.turn = G.st.turn || 'r';
      G.legal = E.legalMoves(G.st); G.sel = -1; G.hints = []; G.last = null;
      syncUI(); draw();
    },
    turn(c) { G.st.turn = c; G.legal = E.legalMoves(G.st); syncUI(); draw(); },
    event(id) {
      const ev = E.startEvent(G.st, id);
      if (!ev) { toast('典故已达上限，或被保护判定弃置'); return false; }
      G.legal = E.legalMoves(G.st); showEvent(ev); syncUI(); draw(); return true;
    },
    get ev() { return E.evActive(G.st); },
    // 剧本调试
    stage(id, how) { const sd = STAGE_BY_ID[id]; if (!sd) return false; startStage(sd, how || 'local'); return true; },
    point(i) { onPoint(i); },
    stageNet(id, color) { const sd = STAGE_BY_ID[id]; if (!sd) return false; startStageNet(sd, color || 'r'); return true; },
    get stages() { return STAGES.map(s => ({ id: s.id, era: s.era, name: s.name, side: s.side, modes: s.modes })); },
    stageObj() { return stageObjNow(); },
    stageSkills(side) { return stageSkillList(side || G.st.turn); },
    stageCheck() { return checkStageObjective(); },
    dlgSkip() { if ($('dlgScreen').classList.contains('show')) { dlgQueue = []; closeDialogue(); return true; } return false; },
    get netCfg() { return JSON.parse(JSON.stringify(netCfg)); },
    roomCfg: c => applyRoomCfg(c),
    get dbg() { return { sel: G.sel, busy: !!G.busy, hints: (G.hints || []).length, over: !!G.over, mode: G.mode, stage: G.stage && G.stage.id, side: G.side, level: G.level, kill: G.lastKill, quiet: G.quiet, chuge: Sfx.chugeOn, vassal: G.st.v, vs: G.vs, vIdx: E.vIdx(G.st) }; },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

})();