/* Human-style solver + timing model.
   solve()   -> a full solution the way a person would do it, stage by stage
   predict() -> picks the method and solution that best fit a solve time, and times every turn */
(function (root) {
  'use strict';
  const Cube = typeof module !== 'undefined' ? require('./cube.js') : root.Cube;
  const { MOVES, apply, parse, turn, simplify, facelets, isSolved, invert, solved } = Cube;
  const [U, R, F, D, L, B] = [0, 1, 2, 3, 4, 5];
  const centre = (s, f) => s[f * 9 + 4];

  /* ---------- pieces ---------- */
  const byCubie = new Map();
  facelets.forEach((f, i) => {
    const k = f.pos.join();
    byCubie.set(k, (byCubie.get(k) || []).concat(i));
  });
  const EDGES = [...byCubie.values()].filter(c => c.length === 2);
  const CORNERS = [...byCubie.values()].filter(c => c.length === 3);
  const faceOf = i => (i / 9) | 0;
  // facelet on face `f` of the cubie that touches all `faces`
  const at = (faces, f) => (faces.length === 2 ? EDGES : CORNERS)
    .find(c => faces.every(x => c.some(i => faceOf(i) === x))).find(i => faceOf(i) === f);
  // where is the sticker coloured cols[0] of the piece with these colours?
  function locate(s, cols) {
    for (const c of cols.length === 2 ? EDGES : CORNERS)
      if (cols.every(x => c.some(i => s[i] === x))) return c.find(i => s[i] === cols[0]);
  }

  /* ---------- cross (on D) ---------- */
  const SIDES = [F, R, B, L];
  const FACE_TURNS = [...'URFDLB'].flatMap(f => [f, f + '2', f + "'"]);
  const CROSS_GOAL = SIDES.map(f => at([D, f], D));
  const crossKey = a => a.reduce((k, v) => k * 54 + v, 0);
  // Shortest way to finish the first `n` edges of `order`, breaking nothing by the end
  let crossDist = null;
  const eIdx = new Int8Array(54).fill(-1);
  EDGES.flat().forEach((f, i) => { eIdx[f] = i; });
  const eFacelet = EDGES.flat();
  const pack = a => ((a[0] * 24 + a[1]) * 24 + a[2]) * 24 + a[3];
  const eMove = FACE_TURNS.map(m => Uint8Array.from(eFacelet, f => eIdx[MOVES[m].to[f]]));
  function buildCross() {
    crossDist = new Int8Array(24 ** 4).fill(-1);
    let frontier = [pack(CROSS_GOAL.map(f => eIdx[f]))];
    crossDist[frontier[0]] = 0;
    for (let d = 1; frontier.length; d++) {
      const next = [];
      for (const k of frontier) {
        const a = (k / 13824) | 0, b = ((k / 576) | 0) % 24, c = ((k / 24) | 0) % 24, e = k % 24;
        for (const mv of eMove) {
          const n = ((mv[a] * 24 + mv[b]) * 24 + mv[c]) * 24 + mv[e];
          if (crossDist[n] < 0) { crossDist[n] = d; next.push(n); }
        }
      }
      frontier = next;
    }
  }
  const crossPos = s => SIDES.map(f => locate(s, [centre(s, D), centre(s, f)]));

  function crossOptimal(s, rand) {
    if (!crossDist) buildCross();
    let pos = crossPos(s).map(f => eIdx[f]);
    const out = [];
    while (crossDist[pack(pos)] > 0) {
      const d = crossDist[pack(pos)];
      const options = [];
      FACE_TURNS.forEach((m, i) => {
        const n = pos.map(p => eMove[i][p]);
        // back turns are awkward, so take them only when nothing else works
        if (crossDist[pack(n)] === d - 1) options.push({ m, n, w: (m[0] === 'B' ? 2 : m[0] === 'F' ? 0.4 : 0) + rand() });
      });
      options.sort((x, y) => x.w - y.w);
      out.push(options[0].m);
      pos = options[0].n;
    }
    return out;
  }

  function crossEdgeByEdge(s, rand) {
    const pos = crossPos(s);
    const left = [0, 1, 2, 3], done = [];
    let out = [];
    let cur = pos;
    while (left.length) {
      let best = null;
      for (const e of left) {
        const track = done.concat(e);
        const path = crossBfs(track.map(i => cur[i]), track.map(i => CROSS_GOAL[i]));
        const score = path.length + rand() * 1.5;
        if (!best || score < best.score) best = { e, path, score };
      }
      out = out.concat(best.path);
      cur = cur.map(p => best.path.reduce((q, m) => MOVES[m].to[q], p));
      done.push(best.e);
      left.splice(left.indexOf(best.e), 1);
    }
    return out;
  }
  function crossBfs(start, goal) {
    const target = crossKey(goal);
    if (crossKey(start) === target) return [];
    const seen = new Map([[crossKey(start), null]]);
    let frontier = [start];
    while (frontier.length) {
      const next = [];
      for (const a of frontier) {
        const from = crossKey(a);
        for (const m of FACE_TURNS) {
          const n = a.map(p => MOVES[m].to[p]), k = crossKey(n);
          if (seen.has(k)) continue;
          seen.set(k, [from, m]);
          if (k === target) {
            const path = [];
            for (let q = k; seen.get(q); q = seen.get(q)[0]) path.unshift(seen.get(q)[1]);
            return path;
          }
          next.push(n);
        }
      }
      frontier = next;
    }
    throw new Error('cross unreachable');
  }

  /* ---------- F2L pairs ----------
     Every unit is "optional U turn + a trigger", and each trigger only disturbs one slot,
     so searching over units keeps the cross and finished pairs intact by construction. */
  const SLOTS = [[F, R], [F, L], [B, L], [B, R]];
  const slotName = ['front-right', 'front-left', 'back-left', 'back-right'];
  const TRIGGERS = [];
  [['R', 0, 0], ["F'", 0, 0.8], ["L'", 1, 0], ['F', 1, 0.8], ['L', 2, 0.2], ["B'", 2, 2.5], ["R'", 3, 0.2], ['B', 3, 2.5]]
    .forEach(([m, slot, penalty]) => ['U', 'U2', "U'"].forEach(u =>
      TRIGGERS.push({ slot, moves: [m, u, invert([m])[0]], cost: 3 + penalty })));
  [["R' F R F'", 0], ["F R' F' R", 0], ["L F' L' F", 1], ["F' L F L'", 1]]
    .forEach(([a, slot]) => TRIGGERS.push({ slot, moves: parse(a), cost: 4.4 }));
  const UNITS = TRIGGERS.flatMap(t => [0, 1, 2, 3].map(k => {
    const moves = (k ? [turn('U', k)] : []).concat(t.moves);
    const from = Uint8Array.from({ length: 54 }, (_, i) => moves.slice().reverse().reduce((q, m) => MOVES[m].from[q], i));
    return { slot: t.slot, moves, from, cost: t.cost + (k ? 1 : 0) + 0.15 * moves.filter(m => m.endsWith('2')).length };
  }));

  const pairCache = new Map();
  function pairTable(slot, freeMask) {
    const id = slot * 16 + freeMask;
    if (pairCache.has(id)) return pairCache.get(id);
    const units = UNITS.filter(u => freeMask >> u.slot & 1);
    const [a, b] = SLOTS[slot];
    const table = new Map([[at([D, a, b], D) * 54 + at([a, b], a), { cost: 0, unit: null, next: null }]]);
    const open = new Set(table.keys());
    while (open.size) { // Dijkstra backwards from the solved pair, 576 states at most
      let k = -1, best = Infinity;
      for (const o of open) if (table.get(o).cost < best) { best = table.get(o).cost; k = o; }
      open.delete(k);
      const c = (k / 54) | 0, e = k % 54;
      for (const u of units) {
        const p = u.from[c] * 54 + u.from[e], cost = best + u.cost, old = table.get(p);
        if (!old || cost < old.cost - 1e-9) { table.set(p, { cost, unit: u, next: k }); open.add(p); }
      }
    }
    pairCache.set(id, table);
    return table;
  }
  function pairKey(s, slot) {
    const [a, b] = SLOTS[slot], ca = centre(s, a), cb = centre(s, b);
    return locate(s, [centre(s, D), ca, cb]) * 54 + locate(s, [ca, cb]);
  }
  const pairGoal = SLOTS.map(([a, b]) => at([D, a, b], D) * 54 + at([a, b], a));
  const freeSlots = s => SLOTS.reduce((m, _, i) => m | (pairKey(s, i) !== pairGoal[i]) << i, 0);

  function f2l(ctx, rand, noise) {
    for (let n = 1; ; n++) {
      let best = null;
      for (let y = 0; y < 4; y++) {
        const rot = y ? [turn('y', y)] : [];
        const s = apply(ctx.s, rot);
        const free = freeSlots(s);
        if (!free) return;
        for (let slot = 0; slot < 4; slot++) {
          if (!(free >> slot & 1)) continue;
          const table = pairTable(slot, free), node = table.get(pairKey(s, slot));
          const score = node.cost + [0, 1.6, 2.6, 1.6][y] + rand() * noise;
          if (!best || score < best.score) best = { score, rot, slot, table, node };
        }
      }
      const moves = best.rot.slice();
      for (let q = best.node; q.unit; q = best.table.get(q.next)) moves.push(...q.unit.moves);
      ctx.add('F2L pair ' + n, slotName[best.slot] + ' slot', moves, 'f2l');
    }
  }

  /* ---------- beginner first two layers ---------- */
  const SEXY = parse("R U R' U'");
  const RIGHT_INSERT = parse("U R U' R' U' F' U F");
  const LEFT_INSERT = parse("U' L' U L U F U' F'");

  function beginnerLayers(ctx, rand) {
    const cornerOk = (s, i) => ((pairKey(s, i) / 54) | 0) === ((pairGoal[i] / 54) | 0);
    for (let n = 1; ; n++) {
      const bad = [0, 1, 2, 3].filter(i => !cornerOk(ctx.s, i));
      if (!bad.length) break;
      // take a corner from the top layer if there is one, otherwise pop one out
      const inTop = i => facelets[(pairKey(ctx.s, i) / 54) | 0].pos[1] === 1;
      const tops = bad.filter(inTop);
      const pick = (tops.length ? tops : bad)[(rand() * (tops.length || bad.length)) | 0];
      const moves = pick ? [turn('y', [0, 3, 2, 1][pick])] : [];
      let s = apply(ctx.s, moves);
      const go = m => { moves.push(...m); s = apply(s, m); };
      const where = () => facelets[(pairKey(s, 0) / 54) | 0].pos;
      if (where()[1] !== 1 && !(where()[0] === 1 && where()[2] === 1)) {
        // stuck under another slot: bring that slot to the front and pop it, then come back
        const [x, , z] = where();
        const y = x === 1 ? 1 : z === 1 ? 3 : 2;
        go([turn('y', y)]); go(parse("R U R'")); go([turn('y', -y)]);
      }
      if (where()[1] === 1) for (let k = 0; k < 4; k++) {
        const p = facelets[MOVES[turn('U', k) || 'U'].to[(pairKey(s, 0) / 54) | 0]].pos;
        const q = k ? p : where();
        if (q[0] === 1 && q[2] === 1) { if (k) go([turn('U', k)]); break; }
      }
      for (let k = 0; k < 6 && !cornerOk(s, 0); k++) go(SEXY);
      ctx.add('Corner ' + n, 'first layer', moves, 'f2l');
    }
    for (let n = 1; ; n++) {
      const bad = [0, 1, 2, 3].filter(i => pairKey(ctx.s, i) !== pairGoal[i]);
      if (!bad.length) break;
      const s0 = ctx.s, top = centre(s0, U);
      const ready = EDGES.filter(e => e.some(i => faceOf(i) === U) && e.every(i => s0[i] !== top));
      let s = s0;
      const moves = [];
      const go = m => { moves.push(...m); s = apply(s, m); };
      if (!ready.length) {
        if (bad[0]) go([turn('y', [0, 3, 2, 1][bad[0]])]);
        go(RIGHT_INSERT);
        ctx.add('Free an edge', 'second layer', moves, 'f2l');
        n--;
        continue;
      }
      const e = ready[(rand() * ready.length) | 0];
      const side = s0[e.find(i => faceOf(i) !== U)], up = s0[e.find(i => faceOf(i) === U)];
      for (let k = 0; k < 4; k++) if (centre(apply(s0, k ? [turn('y', k)] : []), F) === side) { if (k) go([turn('y', k)]); break; }
      const uf = at([U, F], F);
      for (let k = 0; k < 4; k++) {
        const t = apply(s, k ? [turn('U', k)] : []);
        if (t[uf] === side && t[at([U, F], U)] === up) { if (k) go([turn('U', k)]); break; }
      }
      go(centre(s, R) === up ? RIGHT_INSERT : LEFT_INSERT);
      ctx.add('Edge ' + n, 'second layer', moves, 'f2l');
    }
  }

  /* ---------- last layer ---------- */
  const OLL = ["R U2 R2 F R F' U2 R' F R F'", "F R U R' U' F' f R U R' U' f'", "f R U R' U' f' U' F R U R' U' F'",
    "f R U R' U' f' U F R U R' U' F'", "r' U2 R U R' U r", "r U2 R' U' R U' r'", "r U R' U R U2 r'", "r' U' R U' R' U2 r",
    "R U R' U' R' F R2 U R' U' F'", "R U R' U R' F R F' R U2 R'", "r U R' U R' F R F' R U2 r'", "F R U R' U' F' U F R U R' U' F'",
    "F U R U' R2 F' R U R U' R'", "R' F R U R' F' R F U' F'", "r' U' r R' U' R U r' U r", "r U r' R U R' U' r U' r'",
    "R U R' U R' F R F' U2 R' F R F'", "r U R' U R U2 r2 U' R U' R' U2 r", "M U R U R' U' M' R' F R F'", "r U R' U' M2 U R U' R' U' M'",
    "R U2 R' U' R U R' U' R U' R'", "R U2 R2 U' R2 U' R2 U2 R", "R2 D' R U2 R' D R U2 R", "r U R' U' r' F R F'", "F' r U R' U' r' F R",
    "R U2 R' U' R U' R'", "R U R' U R U2 R'", "r U R' U' M U R U' R'", "R U R' U' R U' R' F' U' F R U R'", "F R' F R2 U' R' U' R U R' F2",
    "R' U' F U R U' R' F' R", "L U F' U' L' U L F L'", "R U R' U' R' F R F'", "R U R2 U' R' F R U R U' F'", "R U2 R2 F R F' R U2 R'",
    "L' U' L U' L' U L U L F' L' F", "F R' F' R U R U' R'", "R U R' U R U' R' U' R' F R F'", "L F' L' U' L U F U' L'", "R' F R U R' U' F' U R",
    "R U R' U R U2 R' F R U R' U' F'", "R' U' R U' R' U2 R F R U R' U' F'", "F' U' L' U L F", "F U R U' R' F'", "F R U R' U' F'",
    "R' U' R' F R F' U R", "R' U' R' F R F' R' F R F' U R", "F R U R' U' R U R' U' F'", "r U' r2 U r2 U r2 U' r", "r' U r2 U' r2 U' r2 U r'",
    "F U R U' R' U R U' R' F'", "R U R' U R U' B U' B' R'", "r' U' R U' R' U R U' R' U2 r", "r U R' U R U' R' U R U2 r'",
    "R' F R U R U' R2 F' R2 U' R' U R U R'", "r' U' r U' R' U R U' R' U R r' U r", "R U R' U' M' U R U' r'"]
    .map((alg, i) => ({ name: 'OLL ' + (i + 1), alg: parse(alg) }));
  const NICK = { 21: 'H', 22: 'Pi', 23: 'Headlights', 24: 'T', 25: 'Bowtie', 26: 'Antisune', 27: 'Sune', 33: 'T', 45: 'T', 37: 'Fish', 57: 'H' };
  for (const n in NICK) OLL[n - 1].name += ' (' + NICK[n] + ')';

  const PLL = Object.entries({
    Aa: "x R' U R' D2 R U' R' D2 R2 x'", Ab: "x R2 D2 R U R' D2 R U' R x'",
    E: "x' R U' R' D R U R' D' R U R' D R U' R' D' x",
    F: "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R",
    Ga: "R2 U R' U R' U' R U' R2 U' D R' U R D'", Gb: "R' U' R U D' R2 U R' U R U' R U' R2 D",
    Gc: "R2 U' R U' R U R' U R2 U D' R U' R' D", Gd: "R U R' U' D R2 U' R U' R' U R' U R2 D'",
    H: "M2 U M2 U2 M2 U M2", Ja: "L' U' L F L' U' L U L F' L2 U L", Jb: "R U R' F' R U R' U' R' F R2 U' R'",
    Na: "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'", Nb: "R' U R U' R' F' U' F R U R' F R' F' R U' R",
    Ra: "R U' R' U' R U R D R' U' R D' R' U2 R'", Rb: "R2 F R U R U' R' F' R U2 R' U2 R",
    T: "R U R' U' R' F R2 U' R' U' R U R' F'", Ua: "M2 U M U2 M' U M2", Ub: "M2 U' M U2 M' U' M2",
    V: "R' U R' U' y R' F' R2 U' R' U R' F R F", Y: "F R U' R' U' R U R' F' R U R' U' R' F R F'", Z: "M' U M2 U M2 U M' U2 M2",
  }).map(([n, alg]) => ({ name: n + ' perm', alg: parse(alg) }));

  const TOP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 18, 19, 20, 36, 37, 38, 45, 46, 47];
  const TOP_EDGE = [1, 3, 5, 7], SIDE_TOP = TOP.slice(9), SIDE_CORNER = SIDE_TOP.filter(i => i % 9 !== 1);
  const orientKey = set => s => set.map(i => +(s[i] === centre(s, U))).join('');
  const permKey = set => s => set.map(i => [0, 1, 2, 3, 4, 5].find(f => centre(s, f) === s[i])).join('');
  const keyOll = orientKey(TOP), keyEo = orientKey(TOP_EDGE), keyPll = permKey(SIDE_TOP), keyCp = permKey(SIDE_CORNER);
  const f2lDone = s => !freeSlots(s) && CROSS_GOAL.every(i => s[i] === centre(s, D)) && SIDES.every(f => s[at([D, f], f)] === centre(s, f));

  // The cube an algorithm solves: undo it from solved, held so the first two layers are at the bottom.
  // Building tables this way means a wrong algorithm is caught here rather than giving a wrong solve.
  const ROTS = [];
  for (const a of ['', 'x', 'x2', "x'", 'z', "z'"]) for (const b of ['', 'y', 'y2', "y'"]) ROTS.push([a, b].filter(Boolean));
  function caseOf(alg) {
    for (const r of ROTS) {
      const s = apply(apply(solved(), r), invert(alg));
      if ([0, 1, 2, 3, 4, 5].every(f => centre(s, f) === f)) {
        if (!f2lDone(s)) throw new Error('algorithm breaks the first two layers: ' + alg.join(' '));
        return s;
      }
    }
  }
  function llTable(cases, key, finish) {
    const table = new Map([[key(solved()), { name: 'skip', moves: [] }]]);
    const post = finish ? [0, 1, 2, 3] : [0];
    const put = (s, name, moves) => {
      const k = key(s), old = table.get(k);
      if (!old || moves.length < old.moves.length) table.set(k, { name, moves });
    };
    for (const p of post) if (p) put(apply(solved(), [turn('U', -p)]), 'final turn', [turn('U', p)]);
    for (const c of cases) for (const p of post) {
      const tail = p ? [turn('U', p)] : [];
      const s = caseOf(c.alg.concat(tail));
      for (let a = 0; a < 4; a++) {
        const head = a ? [turn('U', a)] : [];
        put(apply(s, invert(head)), c.name, simplify(head.concat(c.alg, tail)));
      }
    }
    return table;
  }
  const pick = (list, names) => names.map(n => list.find(c => c.name.startsWith(n + ' ')) || list[n - 1]);
  let T = null;
  function tables() {
    if (T) return T;
    const eo = [['Line', "F R U R' U' F'"], ['L shape', "f R U R' U' f'"], ['Dot', "F R U R' U' F' f R U R' U' f'"]]
      .map(([name, a]) => ({ name, alg: parse(a) }));
    T = {
      oll: llTable(OLL, keyOll), pll: llTable(PLL, keyPll, true),
      eo: llTable(eo, keyEo),
      co: llTable(OLL.slice(20, 27), keyOll),
      cp: llTable(pick(PLL, ['T', 'Y']), keyCp, true),
      ep: llTable(pick(PLL, ['Ua', 'Ub', 'H', 'Z']), keyPll, true),
    };
    return T;
  }

  function lookupStep(ctx, table, key, label, group) {
    const hit = table.get(key(ctx.s));
    if (!hit) throw new Error('no case for ' + label);
    if (hit.moves.length) ctx.add(label, hit.name, hit.moves, group);
    else ctx.skipped.push(label);
  }

  // Beginner habit: repeat one algorithm (with top turns in between) until it works
  function repeatAlg(ctx, alg, goal, label, group) {
    let layer = [{ s: ctx.s, moves: [], n: 0 }];
    for (let depth = 0; depth < 5; depth++) {
      const hit = layer.find(o => goal(o.s));
      if (hit) {
        if (hit.n) ctx.add(label, hit.n > 1 ? 'same algorithm ×' + hit.n : 'one algorithm', simplify(hit.moves), group);
        else ctx.skipped.push(label);
        return;
      }
      layer = layer.flatMap(o => [0, 1, 2, 3].map(a => {
        const m = (a ? [turn('U', a)] : []).concat(alg);
        return { s: apply(o.s, m), moves: o.moves.concat(m), n: o.n + 1 };
      }));
    }
    throw new Error('stuck at ' + label);
  }

  /* ---------- whole solves ---------- */
  const METHODS = {
    beginner: { name: 'Beginner layer-by-layer', short: 'Beginner', median: 95, spread: 0.42 },
    cfop4: { name: 'CFOP with 4-look last layer', short: '4-look CFOP', median: 42, spread: 0.36 },
    cfop3: { name: 'CFOP with 2-look OLL, full PLL', short: '3-look CFOP', median: 24, spread: 0.32 },
    cfop: { name: 'Full CFOP', short: 'Full CFOP', median: 12.5, spread: 0.42 },
  };

  function solve(state, method, rand = Math.random) {
    const ctx = {
      s: state, phases: [], skipped: [],
      add(name, detail, moves, group) {
        const prev = this.phases[this.phases.length - 1];
        this.s = apply(this.s, moves);
        moves = simplify(moves);
        // a stage ending in U followed by one starting with U is a single turn in real life
        if (prev && prev.group !== 'inspect' && prev.moves.length > 1 && moves.length && prev.moves[prev.moves.length - 1][0] === 'U' && moves[0][0] === 'U')
          moves = simplify([prev.moves.pop()].concat(moves));
        if (moves.length) this.phases.push({ name, detail, moves, group });
      },
    };
    // Cross goes on the bottom: white starts on top, so flip the cube during inspection
    const hold = [['z2'], ['x2'], ['z2', 'y'], ['z2', "y'"]][(rand() * 4) | 0];
    ctx.add('Inspection', 'white to the bottom', hold, 'inspect');
    const t = tables();
    const careful = method === 'beginner' || method === 'cfop4';
    const cross = careful ? crossEdgeByEdge(ctx.s, rand) : crossOptimal(ctx.s, rand);
    ctx.add('Cross', careful ? 'one edge at a time' : 'planned in inspection', cross, 'cross');

    if (method === 'beginner') beginnerLayers(ctx, rand);
    else f2l(ctx, rand, { cfop4: 7, cfop3: 4, cfop: 2.5 }[method]);

    if (method === 'cfop') lookupStep(ctx, t.oll, keyOll, 'OLL', 'oll');
    else {
      lookupStep(ctx, t.eo, keyEo, 'Top cross', 'oll');
      if (method === 'beginner') repeatAlg(ctx, OLL[26].alg, s => /^1{9}/.test(keyOll(s)), 'Top face', 'oll');
      else lookupStep(ctx, t.co, keyOll, 'Top corners', 'oll');
    }
    if (method === 'beginner') {
      const cp = s => t.cp.get(keyCp(s)).name;
      repeatAlg(ctx, PLL[0].alg, s => ['skip', 'final turn'].includes(cp(s)), 'Place corners', 'pll');
      const ep = s => ['skip', 'final turn'].includes((t.pll.get(keyPll(s)) || {}).name);
      repeatAlg(ctx, PLL.find(c => c.name === 'Ua perm').alg, ep, 'Place edges', 'pll');
      lookupStep(ctx, t.ep, keyPll, 'Last turn', 'pll');
    } else if (method === 'cfop4') {
      lookupStep(ctx, t.cp, keyCp, 'PLL corners', 'pll');
      lookupStep(ctx, t.ep, keyPll, 'PLL edges', 'pll');
    } else lookupStep(ctx, t.pll, keyPll, 'PLL', 'pll');

    if (!isSolved(ctx.s)) throw new Error('solution does not solve the cube');
    return { method, phases: ctx.phases, skipped: ctx.skipped, turns: countTurns(ctx.phases) };
  }
  const isRotation = m => 'xyz'.includes(m[0]);
  const countTurns = phases => phases.reduce((n, p) => n + p.moves.filter(m => !isRotation(m)).length, 0);

  /* ---------- prediction ---------- */
  function seeded(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return () => {
      h = (h + 0x6D2B79F5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Rule-of-thumb turning speed for somebody averaging this time
  const typicalTps = sec => Math.min(11, 6 * Math.pow(sec / 10, -0.75));

  function likelihoods(sec) {
    const raw = Object.entries(METHODS).map(([id, m]) => {
      let z = Math.log(sec / m.median) / m.spread;
      if ((id === 'cfop' && z < 0) || (id === 'beginner' && z > 0)) z = 0; // nothing faster / slower to switch to
      return [id, Math.exp(-z * z / 2) / m.spread];
    });
    const sum = raw.reduce((a, r) => a + r[1], 0);
    return Object.fromEntries(raw.map(([id, v]) => [id, v / sum]));
  }

  const PREROLL = 1.2; // seconds of inspection shown before the clock starts
  function predict(scrambleMoves, sec, forced) {
    const rand = seeded(scrambleMoves.join(' ') + '|' + Math.round(sec * 1000) + '|' + (forced || ''));
    const chance = likelihoods(sec);
    const method = forced || Object.keys(chance).reduce((a, b) => chance[b] > chance[a] ? b : a);
    const start = apply(solved(), scrambleMoves);
    // Try several solves with this method and keep the one whose length suits the time
    // (beginner solves are long whatever the time, so don't go hunting for freakishly lucky ones)
    const wanted = Math.max(typicalTps(sec) * sec, method === 'beginner' ? 120 : 0);
    let best = null;
    for (let i = 0; i < 24; i++) {
      const c = solve(start, method, rand);
      c.miss = Math.abs(c.turns - wanted);
      if (!best || c.miss < best.miss) best = c;
    }
    return timed(best, start, sec, rand, chance);
  }

  function timed(sol, start, sec, rand, chance) {
    const jitter = a => 1 + (rand() * 2 - 1) * a;
    // Share of the solve spent looking rather than turning grows with the time
    const pauseShare = Math.min(0.55, Math.max(0.06, 0.06 + 0.17 * Math.log(Math.max(sec, 5) / 5)));
    const pace = { cross: 1.15, f2l: 1.05, oll: 0.82, pll: 0.8 };
    const look = { cross: 0.35, f2l: 1, oll: 1.05, pll: 1.25 };
    const body = sol.phases.filter(p => p.group !== 'inspect');
    const plan = body.map(p => ({
      pause: look[p.group] * jitter(0.35),
      costs: p.moves.map(m => pace[p.group] * jitter(0.15) * (m.endsWith('2') ? 1.35 : 1) *
        ('FBfb'.includes(m[0]) ? 1.2 : 'MESD'.includes(m[0]) ? 1.15 : isRotation(m) ? 1.1 : 1)),
    }));
    const sum = a => a.reduce((x, y) => x + y, 0);
    const pauseUnit = sec * pauseShare / (sum(plan.map(p => p.pause)) || 1);
    const moveUnit = sec * (1 - pauseShare) / (sum(plan.flatMap(p => p.costs)) || 1);

    const events = [], phases = [], states = [start];
    const push = (move, t0, t1, phase) => { events.push({ move, t0, t1, phase }); states.push(apply(states[states.length - 1], [move])); };
    const inspect = sol.phases.find(p => p.group === 'inspect');
    const step = (PREROLL - 0.2) / inspect.moves.length;
    phases.push({ ...inspect, start: -PREROLL, end: 0, pause: 0 });
    inspect.moves.forEach((m, i) => push(m, -PREROLL + i * step, -PREROLL + (i + 1) * step, 0));
    let t = 0;
    body.forEach((p, i) => {
      const from = t, pause = plan[i].pause * pauseUnit;
      t += pause;
      p.moves.forEach((m, j) => { const d = plan[i].costs[j] * moveUnit; push(m, t, t + d, i + 1); t += d; });
      phases.push({ ...p, start: from, end: t, pause });
    });
    if (events.length) { events[events.length - 1].t1 = sec; phases[phases.length - 1].end = sec; }
    const tps = sol.turns / sec;
    return {
      method: sol.method, methodName: METHODS[sol.method].name, chance, phases, events, states, skipped: sol.skipped,
      turns: sol.turns, tps, seconds: sec, preroll: PREROLL, pauseShare,
      implausible: tps > 20,
    };
  }

  // Just the four pairs, for F2L practice: the shortest of several human-style orders
  function solvePairs(state, rand) {
    let best = null;
    for (let i = 0; i < 40; i++) {
      const ctx = { s: state, phases: [], add(name, detail, moves) { this.s = apply(this.s, moves); this.phases.push({ name, detail, moves: simplify(moves) }); } };
      f2l(ctx, rand, 3);
      const turns = countTurns(ctx.phases);
      if (!best || turns < best.turns) best = { phases: ctx.phases, turns, end: ctx.s };
    }
    return best;
  }

  const warmUp = () => { tables(); if (!crossDist) buildCross(); };
  const api = { METHODS, solve, predict, likelihoods, warmUp, tables, seeded, OLL, PLL, caseOf, keyOll, keyPll, keyCp, keyEo, pairTable, pairKey, f2lDone, crossOptimal, solvePairs, typicalTps };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Solver = api;
})(this);
