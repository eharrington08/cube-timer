// Run with: node test/test.js
const assert = require('assert');
const C = require('../cube.js'), S = require('../solver.js');
const { apply, parse, solved, isSolved } = C;
const [U, R, F, D, L, B] = [0, 1, 2, 3, 4, 5];
const face = (s, f) => Array.from(s.slice(f * 9, f * 9 + 9));
const after = a => apply(solved(), parse(a));

// Turn directions (a mirrored cube would pass every other check)
assert.deepEqual([2, 5, 8].map(i => face(after('R'), U)[i]), [F, F, F]);
assert.deepEqual(face(after('U'), F).slice(0, 3), [R, R, R]);
assert.deepEqual(face(after('F'), U).slice(6), [L, L, L]);
assert.deepEqual([0, 3, 6].map(i => face(after('L'), F)[i]), [U, U, U]);
assert.deepEqual(face(after('D'), F).slice(6), [L, L, L]);
assert.deepEqual(face(after('B'), U).slice(0, 3), [R, R, R]);
for (const m in C.MOVES) assert(isSolved(apply(solved(), [m, m, m, m])), m);
const same = (a, b) => assert.deepEqual(after(a), after(b), a + ' vs ' + b);
same('r', "R M'"); same('l', 'L M'); same('u', "U E'"); same('f', 'F S'); same('d', 'D E'); same('b', "B S'");
same('x', "R M' L'"); same('y', "U E' D'"); same('z', "F S B'"); same("R U R' U' R U R' U' R U R' U' R U R' U' R U R' U' R U R' U'", '');
assert(isSolved(after("R U R' U' R' F R2 U' R' U' R U R' F' R U R' U' R' F R2 U' R' U' R U R' F'")));

// Last layer tables: every one of the 216 / 288 states, and every algorithm is a distinct case
const T = S.tables();
const sizes = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.size]));
console.log('table sizes', sizes);
const seen = new Map();
S.OLL.forEach(c => { const s = S.caseOf(c.alg);
  const k = [0, 1, 2, 3].map(a => S.keyOll(apply(s, a ? [C.turn('U', a)] : []))).sort()[0];
  if (seen.has(k)) console.log('DUPLICATE', c.name, seen.get(k)); seen.set(k, c.name); });
console.log('distinct OLL cases', seen.size);
assert.equal(sizes.oll, 216); assert.equal(sizes.pll, 288); assert.equal(sizes.eo, 8);
assert.equal(sizes.co, 27); assert.equal(sizes.cp, 24);
for (let slot = 0; slot < 4; slot++) for (let m = 0; m < 16; m++)
  if (m >> slot & 1) {
    const k = [0, 1, 2, 3].filter(i => m >> i & 1).length; // open slots the pieces could be hiding in
    assert.equal(S.pairTable(slot, m).size, (12 + 3 * k) * (8 + 2 * k), 'F2L coverage');
  }

// Real solves
const N = +process.argv[2] || 2000, stats = {};
for (let i = 0; i < N; i++) {
  const rand = S.seeded('t' + i), sc = C.scramble(25, rand), start = apply(solved(), sc);
  for (const m in S.METHODS) {
    const r = S.solve(start, m, rand);
    assert(isSolved(apply(start, r.phases.flatMap(p => p.moves))));
    const x = stats[m] = stats[m] || { sum: 0, min: 999, max: 0 };
    x.sum += r.turns; x.min = Math.min(x.min, r.turns); x.max = Math.max(x.max, r.turns);
  }
}
for (const m in stats) console.log(m.padEnd(9), 'turns avg', (stats[m].sum / N).toFixed(1), 'min', stats[m].min, 'max', stats[m].max);

let worst = 0;
for (const sec of [0.5, 3.2, 6, 9.87, 14, 19, 28, 45, 80, 150, 700]) {
  let turns = 0, res;
  for (let i = 0; i < 30; i++) {
    const sc = C.scramble(25, S.seeded('p' + sec + i)), t0 = process.hrtime.bigint();
    res = S.predict(sc, sec);
    worst = Math.max(worst, Number(process.hrtime.bigint() - t0) / 1e6);
    assert(isSolved(apply(apply(solved(), sc), res.events.map(e => e.move))));
    assert(isSolved(res.states[res.states.length - 1]));
    assert.equal(res.events[res.events.length - 1].t1, sec);
    res.events.forEach((e, k) => { assert(e.t1 > e.t0); if (k) assert(e.t0 >= res.events[k - 1].t1 - 1e-6); });
    turns += res.turns;
  }
  const g = {}; res.phases.forEach(p => { g[p.group] = (g[p.group] || 0) + (p.end - p.start) / sec; });
  console.log(String(sec).padStart(5) + 's', res.method.padEnd(9), 'avg turns', (turns / 30).toFixed(0), 'tps', res.tps.toFixed(1), res.implausible ? 'IMPLAUSIBLE' : '',
    Object.entries(g).filter(e => e[0] !== 'inspect').map(([k, v]) => k + ' ' + Math.round(v * 100) + '%').join(' '));
}
const a = JSON.stringify(S.predict(parse("R U F2 D' L"), 20)), b = JSON.stringify(S.predict(parse("R U F2 D' L"), 20));
assert.equal(a, b);
S.predict([], 10); // solved cube must not crash
console.log('slowest prediction', worst.toFixed(0) + 'ms');
console.log('all checks passed');
