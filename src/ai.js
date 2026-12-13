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

    // 国士无双：韩信在，则阵亡之子皆为后备军
    if (rA > 0) {
      score += 150 * gsSign;
      for (const t of ['R', 'N', 'C', 'B', 'P']) {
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

  function negamax(st, depth, alpha, beta) {
    if ((++nodes & 511) === 0 && Date.now() > deadline) throw TIMEOUT;
    const sign = st.turn === 'r' ? 1 : -1;
    if (E.findK(st, 'r') < 0) return -V.K;
    if (E.findK(st, 'b') < 0) return V.K;
    if (depth <= 0) return sign * evaluate(st);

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

  /* 选点：先想一步杀，再迭代加深 */
  function pickMove(st, opt) {
    opt = opt || {};
    const maxDepth = opt.depth || 3;
    const timeMs = opt.timeMs || 1200;
    const jitter = opt.jitter == null ? 6 : opt.jitter;
    const vas = opt.vas == null ? 0 : opt.vas;   // 诸侯王亲和：休闲爱拉拢，困难少分心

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

    let bestMove = root[0], bestScore = -INF;
    for (let d = 1; d <= maxDepth; d++) {
      let localBest = null, localScore = -INF;
      let alpha = -INF;
      try {
        for (const mv of root) {
          const s2 = E.apply(st, mv).state;
          let v = -negamax(s2, d - 1, -INF, -alpha);
          if (opt.style && mv.to != null) {
            const ty = (mv.to / 9) | 0, tx = mv.to % 9;
            if (opt.style === 'guard') {          // 保守：少离本阵，重护主帅
              const bk = E.findK(st, 'b');
              const by = bk >= 0 ? ((bk / 9) | 0) : 0, bx = bk >= 0 ? (bk % 9) : 4;
              const d0 = Math.abs(((mv.from / 9) | 0) - by) + Math.abs((mv.from % 9) - bx);
              const d1 = Math.abs(ty - by) + Math.abs(tx - bx);
              v += (d0 - d1) * 6;               // 离帅更近者优先
              if (mv.cap) v -= 10;              // 不轻易兑子
            } else if (opt.style === 'shoot') {  // 远程压制：车炮留中线，少贴身
              const p0 = st.b[mv.from];
              if (p0 && (p0.t === 'C' || p0.t === 'R')) v += 24;
              if (Math.abs(tx - 4) <= 1) v += 10;
            } else if (opt.style === 'swarm') {  // 群压：多子过河、多咬人
              if (ty >= 5) v += 16;
              if (mv.cap) v += 12;
              const p0 = st.b[mv.from];
              if (p0 && p0.t === 'P') v += 18;
            } else if (opt.style === 'shrink') { // 收围：步步逼近红帅
              const rk = E.findK(st, 'r');
              if (rk >= 0) {
                const ry = (rk / 9) | 0, rx = rk % 9;
                const d0 = Math.abs(((mv.from / 9) | 0) - ry) + Math.abs((mv.from % 9) - rx);
                const d1 = Math.abs(ty - ry) + Math.abs(tx - rx);
                v += (d0 - d1) * 14;
              }
            } else if (opt.style === 'crowd') { v += 0; }
          }
          if (opt.flank && mv.to != null) {
            // 边路偏执：只认两侧四路，中路视而不见
            const f = mv.to % 9;
            v += (f <= 2 || f >= 6) ? 260 : -200;
          }
          if (mv.kind === 'ally') v += vas;
          else if (mv.kind === 'vlock') v += vas * 0.45;
          else if (mv.kind === 'vshield') v += vas * 0.3;
          v += (Math.random() - 0.5) * jitter;
          if (v > localScore) { localScore = v; localBest = mv; }
          if (v > alpha) alpha = v;
        }
      } catch (e) {
        if (e !== TIMEOUT) throw e;
        break;
      }
      if (localBest) { bestMove = localBest; bestScore = localScore; }
      // 已经找到必胜/必败
      if (Math.abs(bestScore) > V.K / 2) break;
      if (Date.now() > deadline) break;
    }
    void bestScore;
    return bestMove;
  }

  const LEVELS = {
    easy: { depth: 2, timeMs: 350, jitter: 90, vas: 70 },
    normal: { depth: 3, timeMs: 900, jitter: 12, vas: 22 },
    hard: { depth: 4, timeMs: 2400, jitter: 0, vas: -60 }
  };

  return { evaluate, pickMove, LEVELS };
})();

if (typeof module !== 'undefined') module.exports = AI;