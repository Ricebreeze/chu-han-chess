/* =======================================================================
 *  楚河汉界 · 技能象棋   ——  人机 AI（negamax + alpha-beta）
 * ======================================================================= */
var AI = (function () {
  'use strict';
  const E = Engine;
  const V = { K: 90000, R: 900, N: 420, C: 450, A: 200, B: 200, P: 110, V: 120 };
  const INF = 1e9;
  const TIMEOUT = { timeout: true };

  let nodes = 0, deadline = 0;
  let useQ = 0;                        // 静态搜索开关（推演用，普通对局保持速度）
  const QD = 2;

  /* —— 每局一副「棋风」：同一档 AI 每局的偏好略有不同，避免每局走成一个样 —— */
  function makePersona() {
    const col = [];
    for (let i = 0; i < 9; i++) col.push(Math.random() * 2 - 1);
    return { col: col, pawn: Math.random() * 2 - 1, centr: Math.random() * 2 - 1, trade: Math.random() * 2 - 1 };
  }
  let persona = makePersona();

  function personaBonus(st, mv) {
    if (!mv || mv.to == null || mv.to < 0 || mv.from == null || mv.from < 0) return 0;
    const p = st.b[mv.from];
    if (!p) return 0;
    const ty = (mv.to / 9) | 0, tx = mv.to % 9;
    const cx = p.c === 'r' ? tx : 8 - tx;          // 楚方镜像，双方偏好一致
    const rel = p.c === 'r' ? ty : 9 - ty;         // 前进程度
    let b = persona.col[cx] * 5;
    if (p.t === 'P') b += persona.pawn * (rel - 3) * 2.5;
    else if (p.t === 'N' || p.t === 'C' || p.t === 'R') b += persona.centr * (4 - Math.abs(tx - 4)) * 2.2;
    if (mv.cap) b += persona.trade * 6;
    return b;
  }

  function evaluate(st) {
    let score = 0;
    let rA = 0;
    // 国士无双归汉：汉在哪一方，点兵就值在哪一方
    const gsW = (st.rules && typeof st.rules.guoshi === 'string' && st.rules.guoshi) ? st.rules.guoshi : 'r';
    const gsSign = gsW === 'b' ? -1 : 1;
    for (let i = 0; i < 90; i++) {
      const p = st.b[i];
      if (!p) continue;
      const y = (i / 9) | 0, x = i % 9;
      if (p.t === 'V') {                       // 诸侯王：按归属计价
        if (st.v && st.v.on && st.v.owner === 'r') score += 110;
        else if (st.v && st.v.on && st.v.owner === 'b') score -= 110;
        continue;
      }
      let v = V[p.t];
      if (p.t === 'P') {
        if (p.c === 'r') v += Math.max(0, y - 3) * 12 + (y >= 5 ? 30 : 0);
        else v += Math.max(0, 6 - y) * 12 + (y <= 4 ? 30 : 0);
        // 靠近对方九宫
        if (x >= 3 && x <= 5) v += 10;
      }
      if (p.t === 'N' || p.t === 'C' || p.t === 'R') {
        // 出子略加分
        if (p.c === 'r' && y > 0) v += 6;
        if (p.c === 'b' && y < 9) v += 6;
      }
      score += p.c === 'r' ? v : -v;
      if (p.c === gsW && p.t === 'A') rA++;
    }

    // 国士无双：韩信在，则阵亡之子皆为后备军（剧情多多益善只点汉兵）
    const stgGs = !!(st.rules && typeof st.rules.guoshi === 'string' && st.rules.guoshi);
    if (rA > 0 || stgGs) {
      score += 150 * gsSign;
      const backTypes = stgGs ? ['P'] : ['R', 'N', 'C', 'B', 'P'];
      for (const t of backTypes) {
        const d = (st.dead[gsW] && st.dead[gsW][t]) || 0;
        if (d > 0) score += gsSign * V[t] * 0.45 * Math.min(d, 2);
      }
    }

    // 黑将（项羽）：越深入越凶
    const bk = E.findK(st, 'b');
    if (bk >= 0) {
      const by = (bk / 9) | 0, bx = bk % 9;
      if (by <= 4) score -= 120 + (4 - by) * 40;
      if (by <= 2 && bx >= 3 && bx <= 5) score -= 160;
    }
    // 红帅安危
    const rk = E.findK(st, 'r');
    if (rk >= 0) {
      const ry = (rk / 9) | 0;
      score -= (2 - Math.min(2, ry)) * 12;
    }
    return score;
  }

  function order(st, moves) {
    const b = st.b;
    for (let i = moves.length - 1; i >= 0; i--) if (moves[i].kind === 'dblpick') moves.splice(i, 1);
    for (const m of moves) {
      let s = 0;
      if (m.kind === 'mass') s += 30;
      if (m.kind === 'spawn') s += 20;
      if (m.kind === 'zhuhou') { m._s = 18; continue; }   // 援兵令：白挂一道，价值看对手
      if (m.kind === 'teleport') s += 10;
      if (m.kind === 'flying') s += 5000;
      if (m.kind === 'ally') { m._s = 26; continue; }
      if (m.kind === 'vlock') { m._s = 34; continue; }
      if (m.kind === 'vshield') { m._s = 24; continue; }
      if (m.kind === 'vmove') { m._s = m.cap ? 60 : 4; continue; }
      if (m.kind === 'zhangliang') { m._s = 6; continue; }
      if (m.kind === 'jixin') { m._s = m.cap ? 700 : 2; continue; }
      if (m.to >= 0 && b[m.to]) {
        const victim = b[m.to], atk = b[m.from];
        s += 1000 + V[victim.t] - (atk ? V[atk.t] * 0.1 : 0);
      }
      m._s = s;
    }
    moves.sort((a, b2) => b2._s - a._s);
    return moves;
  }

  function qsearch(st, alpha, beta, qd) {
    if ((++nodes & 511) === 0 && Date.now() > deadline) throw TIMEOUT;
    const sign = st.turn === 'r' ? 1 : -1;
    const stand = sign * evaluate(st);
    if (qd <= 0) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const all = E.legalMoves(st, { spawnLimit: true });
    const caps = [];
    for (const m of all) if (m.cap || m.kind === 'flying' || m.kind === 'mass') caps.push(m);
    if (!caps.length) return alpha;
    order(st, caps);
    for (const mv of caps) {
      const v = -qsearch(E.apply(st, mv).state, -beta, -alpha, qd - 1);
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return alpha;
  }

  function negamax(st, depth, alpha, beta) {
    if ((++nodes & 511) === 0 && Date.now() > deadline) throw TIMEOUT;
    const sign = st.turn === 'r' ? 1 : -1;
    if (E.findK(st, 'r') < 0) return -V.K;
    if (E.findK(st, 'b') < 0) return V.K;
    if (depth <= 0) return useQ ? qsearch(st, alpha, beta, QD) : sign * evaluate(st);

    const moves = order(st, E.legalMoves(st, { spawnLimit: true }));
    if (!moves.length) return -V.K + 100;          // 无子可动 = 负

    let best = -INF;
    for (const mv of moves) {
      const child = E.apply(st, mv).state;
      const v = -negamax(child, depth - 1, -beta, -alpha);
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  /* 选点：先想一步杀，再迭代加深；同分／近分之间按棋风随机挑，局局不同 */
  function pickMove(st, opt) {
    opt = opt || {};
    const maxDepth = opt.depth || 3;
    const timeMs = opt.timeMs || 1200;
    const margin = opt.margin != null ? opt.margin : (opt.jitter == null ? 10 : opt.jitter);
    const temp = opt.temp != null ? opt.temp : Math.max(4, margin / 2);
    const vas = opt.vas == null ? 0 : opt.vas;      // 诸侯王亲和
    const useP = opt.persona !== false;
    useQ = opt.q ? 1 : 0;
    if (st.ply <= 1) persona = makePersona();        // 每开一局换一副棋风

    const root = order(st, E.legalMoves(st, { spawnLimit: true }));
    if (!root.length) return null;

    // 一步制胜
    for (const mv of root) {
      if (mv.kind === 'flying') return mv;
      const s2 = E.apply(st, mv).state;
      if (E.findK(s2, E.opp(st.turn)) < 0) return mv;
    }

    nodes = 0;
    deadline = Date.now() + timeMs;

    let scored = null;                 // 最后一层「完整」的根节点评分
    for (let d = 1; d <= maxDepth; d++) {
      let cur = [], cut = false;
      try {
        for (const mv of root) {
          const s2 = E.apply(st, mv).state;
          // 根节点不裁剪：否则被裁剪的那几手只会返回一个上界，同分是假的，
          // 「近分随机」就会挑到一手其实很差的棋（推演尤其致命）
          let v = -negamax(s2, d - 1, -INF, INF);
          if (opt.style && mv.to != null) {
            const ty = (mv.to / 9) | 0, tx = mv.to % 9;
            if (opt.style === 'guard') {
              const bk = E.findK(st, 'b');
              const by = bk >= 0 ? ((bk / 9) | 0) : 0, bx = bk >= 0 ? (bk % 9) : 4;
              const d0 = Math.abs(((mv.from / 9) | 0) - by) + Math.abs((mv.from % 9) - bx);
              const d1 = Math.abs(ty - by) + Math.abs(tx - bx);
              v += (d0 - d1) * 6;
              if (mv.cap) v -= 10;
            } else if (opt.style === 'shoot') {
              const p0 = st.b[mv.from];
              if (p0 && (p0.t === 'C' || p0.t === 'R')) v += 24;
              if (Math.abs(tx - 4) <= 1) v += 10;
            } else if (opt.style === 'swarm') {
              if (ty >= 5) v += 16;
              if (mv.cap) v += 12;
              const p0 = st.b[mv.from];
              if (p0 && p0.t === 'P') v += 18;
            } else if (opt.style === 'shrink') {
              const rk = E.findK(st, 'r');
              if (rk >= 0) {
                const ry = (rk / 9) | 0, rx = rk % 9;
                const d0 = Math.abs(((mv.from / 9) | 0) - ry) + Math.abs((mv.from % 9) - rx);
                const d1 = Math.abs(ty - ry) + Math.abs(tx - rx);
                v += (d0 - d1) * 14;
              }
            }
          }
          if (opt.flank && mv.to != null) {
            const f = mv.to % 9;
            v += (f <= 2 || f >= 6) ? 260 : -200;
          }
          if (mv.kind === 'ally') v += vas;
          else if (mv.kind === 'vlock') v += vas * 0.45;
          else if (mv.kind === 'vshield') v += vas * 0.3;
          if (useP) v += personaBonus(st, mv);
          cur.push([mv, v]);
        }
      } catch (e) {
        if (e !== TIMEOUT) throw e;
        cut = true;
      }
      if (!cut && cur.length === root.length) scored = cur;
      if (scored) {
        let bv = -INF;
        for (const it of scored) if (it[1] > bv) bv = it[1];
        if (Math.abs(bv) > V.K / 2) break;         // 已见必胜 / 必败
      }
      if (Date.now() > deadline) break;
    }
    if (!scored) scored = root.map(mv => [mv, 0]);

    // 近似同分之间挑一手：越接近最优权重越高，开局放宽一点，免得多局雷同
    let bestV = -INF;
    for (const it of scored) if (it[1] > bestV) bestV = it[1];
    const openBoost = st.ply <= 5 ? margin * 2 + 26 : 0;
    const tEff = st.ply <= 5 ? Math.max(temp, margin * 0.9, 34) : temp;   // 开局多给几手机会，免得多局雷同
    const pool = [];
    let wsum = 0;
    for (const it of scored) {
      const gap = bestV - it[1];
      if (gap > margin + openBoost) continue;
      const w = Math.exp(-gap / Math.max(1, tEff));
      pool.push([it[0], w]);
      wsum += w;
    }
    if (!pool.length) return scored[0][0];
    if (pool.length === 1) return pool[0][0];
    let r = Math.random() * wsum;
    for (const it of pool) { r -= it[1]; if (r <= 0) return it[0]; }
    return pool[pool.length - 1][0];
  }

  const LEVELS = {
    easy:   { depth: 2, timeMs: 350,  margin: 130, temp: 60, vas: 70,  persona: true },
    normal: { depth: 3, timeMs: 900,  margin: 42,  temp: 18, vas: 22,  persona: true },
    hard:   { depth: 4, timeMs: 2400, margin: 14,  temp: 8,  vas: -60, persona: true },
    // 分析档：给「汉营演策 · 推演」用，最深的搜索、不许随机、带静态搜索
    think:  { depth: 6, timeMs: 1700, margin: 0, temp: 1, vas: 0, q: true, persona: false }
  };

  /* 评分表：不做随机，只把根节点的候选与分数排出来（推演／调试用） */
  function scoreMoves(st, opt) {
    opt = opt || {};
    const depth = opt.depth || 3;
    const timeMs = opt.timeMs || 900;
    useQ = opt.q ? 1 : 0;
    persona = makePersona();
    const root = order(st, E.legalMoves(st, { spawnLimit: true }));
    nodes = 0; deadline = Date.now() + timeMs;
    const out = [];
    try {
      for (const mv of root) {
        const s2 = E.apply(st, mv).state;
        const v = -negamax(s2, depth - 1, -INF, INF);
        out.push({ mv: mv, v: v });
      }
    } catch (e) { if (e !== TIMEOUT) throw e; }
    out.sort((a, b) => b.v - a.v);
    return out;
  }

  return { evaluate, pickMove, scoreMoves, LEVELS, newGame: function () { persona = makePersona(); } };
})();

if (typeof module !== 'undefined') module.exports = AI;