// Run with: node test/puzzles.test.js
const assert = require('assert');
const C = require('../cube.js'), S = require('../solver.js'), P = require('../puzzles.js');
const rand = S.seeded('puzzles'), id = n => Array.from({ length: n }, (_, i) => i).join();
const order = p => { let q = Array.from(p), n = 1; while (q.join() !== id(p.length)) { q = P.compose(q, Array.from(p)); n++; } return n; };
const ms = f => { const t = Date.now(); f(); return Date.now() - t; };

// NxN engine agrees with the 3x3 engine used everywhere else
const n3 = P.nxn(3);
for (let i = 0; i < 300; i++) { const m = C.scramble(25, rand); assert.deepEqual(Array.from(n3.state(m.join(' '))), Array.from(C.apply(C.solved(), m))); }
assert.deepEqual(Array.from(n3.state("Rw Uw' Fw2 Lw Dw Bw'")), Array.from(C.apply(C.solved(), C.parse("Rw Uw' Fw2 Lw Dw Bw'"))));
for (const N of [2, 4, 5, 6, 7]) for (const m of N > 3 ? ['R', 'Uw', 'Fw2'] : ['R', 'U', 'F2']) assert.equal(order(P.nxn(N).from(m)), m.endsWith('2') ? 2 : 4);

for (const [m, n, p] of [['U', 3, P.pyra], ['b', 3, P.pyra], ['R', 3, P.skewb], ['B', 3, P.skewb], ['U', 5, P.mega], ['R++', 5, P.mega], ['D--', 5, P.mega]]) assert.equal(order(p.get().moves[m]), n, m);
const moved = p => p.reduce((n, x, i) => n + (x !== i), 0);
assert.equal(moved(P.pyra.get().moves.u), 3); assert.equal(moved(P.pyra.get().moves.U), 12);
assert.equal(moved(P.skewb.get().moves.R), 3 + 12 + 0); assert.equal(moved(P.mega.get().moves.U), 10 + 15);
assert.equal(moved(P.mega.get().moves['R++']), 132 - 26 - 1);

// Known sizes and God's numbers, and scrambles land exactly on the chosen random state
for (const [name, get, size, god, from] of [
  ['2x2', P.solver2, 3674160, 11, t => t.split(' ').map(P.byId['222'].from)],
  ['Pyraminx', P.pyra.solver, 933120, 11, t => t.split(' ').map(m => P.pyra.get().moves[m])],
  ['Skewb', P.skewb.solver, 3149280, 11, t => t.split(' ').map(m => P.skewb.get().moves[m])]]) {
  const t = ms(get), s = get();
  assert.equal(s.size, size); assert.equal(s.reached, size);
  assert.equal(s.dist.reduce((a, b) => Math.max(a, b)), god);
  for (let i = 0; i < 300; i++) { const x = s.pick(rand, 1), seq = s.reach(x, rand); assert.equal(seq.length, s.dist[x]); assert.equal(s.indexOf(from(seq.join(' ')).reduce(P.compose)), x); }
  console.log(name, 'tables', t + 'ms');
}
// Square-1: every slash legal, volume always 12 slots per layer, slash twice is nothing
const flat = s => JSON.stringify(s);
assert.equal(flat(P.sq1.slash(P.sq1.slash(P.sq1.start()))), flat(P.sq1.start()));
assert.throws(() => P.sq1.parse('(2,0)/')); assert.throws(() => P.sq1.parse('(0,1)/')); P.sq1.parse('(1,0)/'); P.sq1.parse('(0,-1)/');
const shapes = new Set();
for (let i = 0; i < 2000; i++) {
  const t = P.sq1.scramble(rand); assert(!t.includes('(0,0)')); const s = P.sq1.run(P.sq1.read(t));
  assert.equal(new Set([...s.top, ...s.bottom].map(u => u.id)).size, 16); assert(P.sq1.open(s.top) && P.sq1.open(s.bottom));
  shapes.add(s.top.map((u, k) => +(u.id === s.top[(k + 1) % 12].id)).join(''));
}
// Clock: linked corners always mirror each other
for (let i = 0; i < 500; i++) { const [a, b] = P.clock.run(P.clock.scramble(rand)).sides; P.clock.CORNER.forEach((d, k) => assert.equal((a[d] + b[P.clock.BEHIND[k]]) % 12, 0)); }

for (const e of P.EVENTS) {
  for (let i = 0; i < 40; i++) {
    const t = e.scramble(rand);
    assert.equal(e.parse(t), t, e.id); // what we print can be typed back in
    if (e.is3) assert.equal(e.state(t).length, 54); else { const d = e.draw(t); assert(d.startsWith('<svg') && !/NaN|undefined/.test(d), e.id); }
  }
  assert(e.parse(e.example)); assert.throws(() => e.parse('Q9')); assert.throws(() => e.parse(''));
  const t = e.scramble(rand); console.log(e.name.padEnd(18), t.length > 90 ? t.slice(0, 90).replace(/\n/g, ' | ') + '…' : t);
}
console.log('all puzzle checks passed');
