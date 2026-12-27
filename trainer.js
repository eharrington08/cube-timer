/* Case trainer: what to learn, in which order, how to set each case up, and when to repeat it. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined';
  const Cube = node ? require('./cube.js') : root.Cube, Solver = node ? require('./solver.js') : root.Solver;
  const { MOVES, apply, parse, solved, turn, invert, simplify, isSolved, facelets } = Cube;
  const YELLOW = 3, GREY = 6;

  // Learners hold yellow on top and green in front, white cross finished underneath
  const HOME = apply(solved(), ['z2']);

  /* Rewrite wide moves, slices and rotations as plain face turns; any leftover rotation is dropped. */
  const REWRITE = {
    r: ['L', 'x'], l: ['R', "x'"], u: ['D', 'y'], d: ['U', "y'"], f: ['B', 'z'], b: ['F', "z'"],
    M: ['R', "L'", "x'"], E: ['U', "D'", "y'"], S: ["F'", 'B', 'z'],
  };
  function faceOnly(moves) {
    let map = [0, 1, 2, 3, 4, 5]; // which real face is sitting at each position
    const out = [];
    for (const m of moves) {
      const times = m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1;
      const unit = REWRITE[m[0]] || [m[0]];
      for (let i = 0; i < times; i++) for (const q of unit) {
        if ('xyz'.includes(q[0])) {
          const c = apply(solved(), [q]), old = map;
          map = old.map((_, f) => old[c[f * 9 + 4]]);
        } else out.push(Cube.FACES[map[Cube.FACES.indexOf(q[0])]] + q.slice(1));
      }
    }
    // merge repeats, also across an opposite face (R L R' -> L)
    let list = simplify(out), size;
    do {
      size = list.length;
      for (let i = 0; i + 2 < list.length; i++)
        if (list[i][0] === list[i + 2][0] && Cube.FACES.indexOf(list[i][0]) % 3 === Cube.FACES.indexOf(list[i + 1][0]) % 3)
          list.splice(i, 3, ...simplify([list[i], list[i + 2]]), list[i + 1]);
      list = simplify(list);
    } while (list.length < size);
    return list;
  }

  /* ---------- cases ---------- */
  const U4 = [0, 1, 2, 3].map(k => k ? [turn('U', k)] : []);
  const NICK = { 21: 'H', 22: 'Pi', 23: 'Headlights', 24: 'Chameleon', 25: 'Bowtie', 26: 'Antisune', 27: 'Sune' };
  const SHAPE = { 0: 'dot', line: 'line', L: 'L shape', 4: 'cross' };
  const orbit = (alg, key) => { const s = Solver.caseOf(alg), k = new Set(); U4.forEach(a => U4.forEach(b => k.add(key(apply(apply(s, a), b))))); return k; };

  function ollShape(alg) {
    const eo = Solver.keyEo(Solver.caseOf(alg)); // back, left, right, front
    const n = [...eo].filter(c => c === '1').length;
    return SHAPE[n === 2 ? (eo[0] === eo[3] ? 'line' : 'L') : n];
  }
  const oll = Solver.OLL.map((c, i) => {
    const n = i + 1, shape = ollShape(c.alg);
    return { id: 'oll' + n, set: 'oll', view: 'oll', name: 'OLL ' + n + (NICK[n] ? ' (' + NICK[n] + ')' : ''), note: 'Yellow ' + shape + ' on top', shape, alg: c.alg, chance: orbit(c.alg, Solver.keyOll).size / 216 };
  });
  const PLL_NOTE = {
    T: 'swaps two corners and two edges', Y: 'swaps diagonal corners', Ua: 'cycles three edges', Ub: 'cycles three edges the other way',
    H: 'swaps opposite edges', Z: 'swaps neighbouring edges', Aa: 'cycles three corners', Ab: 'cycles three corners the other way', E: 'swaps corners in pairs',
    V: 'swaps diagonal corners', Na: 'swaps diagonal corners', Nb: 'swaps diagonal corners',
  };
  // chance: of the 288 last-layer states, 4 turns of the top each
  const pll = Solver.PLL.map(c => {
    const n = c.name.replace(' perm', ''), s = Solver.caseOf(c.alg), k = new Set();
    U4.forEach(a => U4.forEach(b => k.add(Solver.keyPll(Solver.caseOf(U4[0].concat(a, c.alg, b))))));
    return { id: 'pll' + n, set: 'pll', view: 'pll', name: c.name, note: (PLL_NOTE[n] || 'swaps two corners and moves edges').replace(/^./, x => x.toUpperCase()), alg: c.alg, chance: k.size / 288 };
  });
  const cross = [['L', 'L shape', "f R U R' U' f'", 1 / 2], ['line', 'Line', "F R U R' U' F'", 1 / 4], ['dot', 'Dot', "F R U R' U' F' f R U R' U' f'", 1 / 8]]
    .map(([id, name, alg, chance]) => ({ id: 'eo' + id, set: 'oll', view: 'eo', name: name + ' to yellow cross', note: 'Only look at the yellow edges; corners don\'t matter yet', alg: parse(alg), chance }));

  // The 41 ways a pair can sit for the front-right slot, the rest of the first two layers done
  function pairCases() {
    const table = Solver.pairTable(0, 1), goal = Solver.pairKey(solved(), 0), done = new Set([goal]), out = [];
    const spin = k => MOVES.U.to[(k / 54) | 0] * 54 + MOVES.U.to[k % 54];
    for (const start of table.keys()) {
      if (done.has(start)) continue;
      const group = [start];
      for (let k = spin(start); k !== start; k = spin(k)) group.push(k);
      group.forEach(k => done.add(k));
      const key = group.reduce((a, b) => table.get(b).cost < table.get(a).cost ? b : a);
      let moves = [];
      for (let q = table.get(key); q.unit; q = table.get(q.next)) moves.push(...q.unit.moves);
      moves = simplify(moves);
      const corner = facelets[(key / 54) | 0], edge = facelets[key % 54];
      const topC = corner.pos[1] === 1, topE = edge.pos[1] === 1;
      const c = topC ? (corner.n[1] ? 'Corner on top, white facing up' : 'Corner on top, white facing sideways')
        : (corner.n[1] ? 'Corner already in place' : 'Corner in the slot but twisted');
      const e = topE ? 'edge on top' : edge.n[2] ? 'edge already in place' : 'edge in the slot but flipped';
      out.push({ alg: moves, note: c + ', ' + e, cost: table.get(key).cost, group: topC && topE ? (moves.length <= 4 ? 0 : 1) : topC || topE ? 2 : 3 });
    }
    out.sort((a, b) => a.group - b.group || a.cost - b.cost || a.alg.join().localeCompare(b.alg.join()));
    return out.map((c, i) => ({ id: 'f2l:' + faceOnly(invert(c.alg)).join(''), set: 'f2l', view: 'f2l', name: 'Pair ' + (i + 1), ...c }));
  }
  const f2l = pairCases();

  /* ---------- learning order ---------- */
  const byId = new Map([...cross, ...oll, ...pll, ...f2l].map(c => [c.id, c]));
  const get = ids => ids.split(' ').map(i => byId.get(i));
  const lookPll = get('pllT pllUa pllUb pllY pllH pllZ');
  const morePll = get('pllJb pllJa pllAa pllAb pllRa pllRb pllF pllGa pllGc pllGb pllGd pllV pllNb pllNa pllE');
  // Common and short first, dots (rare and long) last
  const moreOll = oll.filter(c => c.shape !== 'cross').sort((a, b) => (a.shape === 'dot') - (b.shape === 'dot') || (a.alg.length / a.chance - b.alg.length / b.chance));
  const extraCross = oll.filter(c => c.shape === 'cross' && !NICK[+c.id.slice(3)]);
  const fullOll = moreOll.concat(extraCross);
  const STAGES = {
    ll: [
      { name: 'Yellow cross', why: 'most solves need one of these three', cases: cross },
      { name: '2-look OLL', why: 'seven cases finish the whole yellow face', cases: get('oll27 oll26 oll21 oll24 oll25 oll23 oll22') },
      { name: '2-look PLL', why: 'six cases finish any cube', cases: lookPll },
      { name: 'Full PLL', why: 'saves a whole step on most solves', cases: morePll },
      { name: 'Full OLL, common', why: 'short algorithms that come up a lot', cases: fullOll.slice(0, 25) },
      { name: 'Full OLL, the rest', why: 'the last few tenths', cases: fullOll.slice(25) },
    ],
    f2l: [
      { name: 'Easy inserts', why: 'every other case turns into one of these', cases: f2l.filter(c => c.group === 0) },
      { name: 'Both on top', why: 'the cases you see most', cases: f2l.filter(c => c.group === 1) },
      { name: 'One piece in the slot', why: 'where people waste the most turns', cases: f2l.filter(c => c.group === 2) },
      { name: 'Both stuck in the slot', why: 'rare, but slow if you guess', cases: f2l.filter(c => c.group === 3) },
    ],
  };
  // Which stage suits somebody averaging `sec` (null = not enough solves yet)
  function startStage(path, sec) {
    if (sec == null) return 0;
    const cut = path === 'll' ? [40, 25, 17] : [35, 20, 13];
    const n = cut.filter(c => sec < c).length;
    return path === 'll' ? [0, 2, 3, 4][n] : n;
  }
  function queue(path, start, only) {
    const st = STAGES[path];
    return st.slice(start).concat(st.slice(0, start)).flatMap(s => s.cases).filter(c => !only || c.set === only);
  }

  /* ---------- spaced repetition, counted in cards rather than days ---------- */
  const GAP = [2, 4, 8, 16, 35, 80], LEARNED = 3, ACTIVE = 4;
  const fresh = () => ({ n: 0, last: null, cards: {} });
  function next(progress, list) {
    const card = c => progress.cards[c.id];
    const usable = list.filter(c => c.id !== progress.last);
    const seen = usable.filter(card);
    const due = seen.filter(c => card(c).due <= progress.n).sort((a, b) => card(a).box - card(b).box || card(a).due - card(b).due);
    if (due.length) return due[0];
    const learning = list.filter(c => card(c) && card(c).box < LEARNED).length;
    const unseen = usable.find(c => !card(c));
    if (unseen && learning < ACTIVE) return unseen;
    return seen.sort((a, b) => card(a).due - card(b).due)[0] || unseen || list[0];
  }
  function grade(progress, id, good, fast) {
    const c = progress.cards[id] || (progress.cards[id] = { box: 0, due: 0, seen: 0, missed: 0 });
    const first = !c.seen;
    progress.n++; c.seen++;
    if (good) c.box = Math.min(GAP.length - 1, c.box + (fast && !first ? 2 : 1));
    else { c.missed++; c.box = Math.max(0, c.box - 2); }
    c.due = progress.n + GAP[c.box];
    progress.last = id;
  }
  function markKnown(progress, id) {
    const c = progress.cards[id] || (progress.cards[id] = { box: 0, due: 0, seen: 0, missed: 0 });
    c.box = 4; c.due = progress.n + GAP[4]; progress.last = id;
  }
  const isLearned = (progress, id) => !!progress.cards[id] && progress.cards[id].box >= LEARNED;

  /* ---------- a card: setup from solved, and the answer that solves it again ---------- */
  function deal(c, rand = Math.random) {
    const pick = () => (rand() * 4) | 0;
    let setup;
    if (c.set === 'f2l') setup = faceOnly(invert(c.alg).concat(U4[pick()]));
    else { // show the case from a random side, which also keeps the setup from giving the answer away
      const y = pick();
      setup = faceOnly((y ? [turn('y', y)] : []).concat(invert(c.alg), U4[pick()]));
    }
    const state = apply(HOME, setup);
    let best = null;
    U4.forEach((pre, a) => U4.forEach((post, b) => {
      if (!isSolved(apply(state, pre.concat(c.alg, post)))) return;
      const cost = (a ? 1 : 0) + (b ? 1 : 0);
      if (!best || cost < best.cost) best = { cost, pre, post };
    }));
    if (!best) throw new Error('setup and answer disagree for ' + c.id);
    return { case: c, setup, state, pre: best.pre, post: best.post, answer: best.pre.concat(c.alg, best.post) };
  }
  function dealPairs(rand = Math.random) {
    const scr = Cube.scramble(20, rand), s = apply(HOME, scr);
    const crossMoves = Solver.crossOptimal(s, rand), state = apply(s, crossMoves);
    const sol = Solver.solvePairs(state, rand);
    return { scramble: scr, cross: crossMoves, state, phases: sol.phases, turns: sol.turns, answer: sol.phases.flatMap(p => p.moves) };
  }

  /* Grey out what doesn't matter for recognising the case */
  const cubies = [...facelets.reduce((m, f, i) => m.set(f.pos.join(), (m.get(f.pos.join()) || []).concat(i)), new Map()).values()];
  function mask(state, view) {
    if (view === 'pll') return state;
    const out = Uint8Array.from(state);
    for (const c of cubies) {
      if (c.length < 2 || !c.some(i => state[i] === YELLOW)) continue; // only last-layer pieces
      for (const i of c)
        if (view === 'f2l' || state[i] !== YELLOW || (view === 'eo' && c.length === 3)) out[i] = GREY;
    }
    return out;
  }

  const api = { HOME, STAGES, byId, oll, pll, cross, f2l, faceOnly, startStage, queue, fresh, next, grade, markKnown, isLearned, deal, dealPairs, mask };
  if (node) module.exports = api; else root.Trainer = api;
})(this);
