/* =======================================================================
 *  楚河汉界 · 技能象棋   ——   棋盘地形（v1.5）
 *  普通模式（人机 / 本地双人 / 远程联机）开启「地形」后启用：
 *  棋盘取自 16 张剧本专属棋盘，棋盘自带地形格位与规则。
 *  剧情模式不读这里（剧本自有机制）。
 *  坐标：x 0-8（左→右），y 0-9（红方底线 → 黑方底线）。
 * ======================================================================= */
var TERR = {
  1: { id: 1, k: 'mud',   n: '泥沼', g: '沼', rule: '踏入泥沼，本回合不能再动（连走亦止步）',
       col: 'rgba(120,90,46,.50)', ink: 'rgba(38,26,10,.72)' },
  2: { id: 2, k: 'snow',  n: '雪原', g: '雪', rule: '踏入雪原，本回合不能再动（连走亦止步）',
       col: 'rgba(205,229,242,.52)', ink: 'rgba(34,56,70,.62)' },
  3: { id: 3, k: 'pass',  n: '隘口', g: '隘', rule: '隘口阻断车、炮的直线；落子后本回合止步',
       col: 'rgba(186,156,102,.46)', ink: 'rgba(46,32,12,.7)' },
  4: { id: 4, k: 'water', n: '河道', g: '水', rule: '河道格不可停留，只可越过',
       col: 'rgba(78,128,144,.50)', ink: 'rgba(12,34,42,.74)' },
  5: { id: 5, k: 'wall',  n: '城墙', g: '墙', rule: '城墙格不可进入，并阻断车、炮的直线',
       col: 'rgba(142,128,104,.52)', ink: 'rgba(30,24,14,.74)' }
};

/* 16 张专属棋盘：id 与剧本一致，皮肤复用 STAGE_SKINS['st_'+id] */
var BOARDS = [
  { id: 'stage_daze',      name: '大泽乡泽地', t: 1, cells: [[3, 4], [5, 4], [4, 5]] },
  { id: 'stage_julu',      name: '漳水渡口',   t: 4, cells: [[3, 4], [4, 4], [5, 4]] },
  { id: 'stage_julu2',     name: '甬道粮道',   t: 3, cells: [[2, 4], [6, 4]] },
  { id: 'stage_lantian',   name: '蓝田关隘',   t: 3, cells: [[4, 3], [4, 6]] },
  { id: 'stage_hongmen',   name: '鸿门军帐',   t: 5, cells: [[2, 2], [6, 2], [2, 7], [6, 7]] },
  { id: 'stage_chencang',  name: '褒斜栈道',   t: 3, cells: [[4, 4], [4, 5]] },
  { id: 'stage_pengcheng', name: '睢水战场',   t: 0, cells: [] },
  { id: 'stage_jingxing',  name: '井陉隘口',   t: 3, cells: [[3, 4], [5, 4]] },
  { id: 'stage_weishui',   name: '潍水河堤',   t: 4, cells: [[3, 4], [4, 4], [5, 4], [4, 5]] },
  { id: 'stage_xingyang',  name: '荥阳围城',   t: 5, cells: [[1, 4], [7, 4]] },
  { id: 'stage_chenggao',  name: '敖仓粮仓',   t: 1, cells: [[3, 5], [5, 5]] },
  { id: 'stage_guangwu',   name: '广武深涧',   t: 5, cells: [[3, 4], [4, 4], [5, 4]] },
  { id: 'stage_gaixia',    name: '垓下重围',   t: 3, cells: [[4, 4], [4, 5]] },
  { id: 'stage_wujiang',   name: '乌江渡口',   t: 4, cells: [[4, 4]] },
  { id: 'stage_baideng',   name: '白登雪原',   t: 2, cells: [[3, 4], [4, 4], [5, 4], [3, 5], [4, 5], [5, 5]] },
  { id: 'stage_yingbu',    name: '淮南泽薮',   t: 1, cells: [[3, 5], [5, 5], [4, 6]] }
];

var BOARD_BY_ID = {};
BOARDS.forEach(function (b) { BOARD_BY_ID[b.id] = b; });
// 全战役扩章棋盘（campaign2.js）一并登记；zones: [{n,k,c}] k=1..6
if (typeof BOARDS2 !== 'undefined') BOARDS2.forEach(function (b) { BOARD_BY_ID[b.id] = b; });

/* 任意棋盘 → [{n,k,c}] 统一视图 */
function zonesOf(boardId) {
  var bd = BOARD_BY_ID[boardId];
  if (!bd) return [];
  if (bd.zones) return bd.zones;
  if (bd.t && bd.cells && bd.cells.length) return [{ n: (TERR[bd.t] || {}).n || '', k: bd.t, c: bd.cells }];
  return [];
}
function terrMapFromZones(zones) {
  var m = new Array(90).fill(0);
  (zones || []).forEach(function (z) {
    (z.c || []).forEach(function (p) { if (p[0] >= 0 && p[0] < 9 && p[1] >= 0 && p[1] < 10) m[p[1] * 9 + p[0]] = z.k; });
  });
  return m;
}

/* 棋盘 → 90 格地形映射（0 表示无地形） */
function terrMapFor(boardId) {
  var bd = BOARD_BY_ID[boardId];
  if (!bd) return new Array(90).fill(0);
  if (bd.zones) return terrMapFromZones(bd.zones);
  return terrMapFromZones(zonesOf(boardId));
}
function boardHasTerr(boardId) {
  return zonesOf(boardId).some(function (z) { return z.k && z.k !== 6; });
}
function boardRuleText(boardId) {
  var zs = zonesOf(boardId), names = [];
  zs.forEach(function (z) {
    var d = (typeof ZONE2 !== 'undefined' && ZONE2[z.k]) || TERR[z.k];
    if (!d) return;
    var rr = d.rule || d.ru; var s = (z.n || d.n) + (rr ? '（' + rr + '）' : '');
    if (names.indexOf(s) < 0) names.push(s);
  });
  if (!names.length) return '全开阔 · 无地形';
  return names.join(' · ');
}

if (typeof module !== 'undefined') module.exports = { TERR, BOARDS, BOARD_BY_ID, terrMapFor, boardHasTerr, boardRuleText, zonesOf, terrMapFromZones };