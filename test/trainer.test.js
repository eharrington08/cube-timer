// Run with: node test/trainer.test.js
const assert = require('assert');
const C = require('../cube.js'), S = require('../solver.js'), T = require('../trainer.js');
const { apply, isSolved, turn } = C;
const rand = S.seeded('trainer');
const U4 = [[], ['U'], ['U2'], ["U'"]];

assert.equal(T.f2l.length, 41); assert.equal(T.oll.length, 57); assert.equal(T.pll.length, 21);
const all = p => T.STAGES[p].flatMap(s => s.cases);
assert.equal(all('ll').length, 81); assert.equal(new Set(all('ll')).size, 81); assert(all('ll').every(Boolean));
assert.equal(all('f2l').length, 41); assert.equal(T.byId.size, 122);
assert(Math.abs(T.oll.reduce((a, c) => a + c.chance, 0) - 215 / 216) < 1e-9);
assert(Math.abs(T.pll.reduce((a, c) => a + c.chance, 0) - 71 / 72) < 1e-9);

// faceOnly: same cube up to how it is held
const norm = s => { for (const a of ['', 'x', 'x2', "x'", 'z', "z'"]) for (const b of ['', 'y', 'y2', "y'"]) { const t = apply(s, [a, b].filter(Boolean)); if (t[4] === 0 && t[22] === 2) return t.join(''); } };
const names = Object.keys(C.MOVES);
for (let i = 0; i < 500; i++) {
  const m = Array.from({ length: 12 }, () => names[(rand() * names.length) | 0]);
  assert.equal(norm(apply(C.solved(), m)), norm(apply(C.solved(), T.faceOnly(m))), m.join(' '));
}
// every case, many deals: plain setup, right case on the cube, answer solves it
let longest = 0;
for (const c of T.byId.values()) for (let i = 0; i < 40; i++) {
  const d = T.deal(c, rand);
  assert(d.setup.every(m => /^[URFDLB][2']?$/.test(m)), d.setup.join(' '));
  assert(isSolved(apply(d.state, d.answer)), c.id);
  assert.equal(d.state[4], 3); assert.equal(d.state[22], 2); // yellow up, green front
  longest = Math.max(longest, d.setup.length);
  if (c.view === 'oll') assert(S.tables().oll.get(S.keyOll(d.state)).name.startsWith('OLL ' + c.id.slice(3)), c.id);
  if (c.view === 'pll') assert(U4.some(a => U4.some(b => S.keyPll(apply(d.state, a.concat(b))) === S.keyPll(S.caseOf(c.alg))))
    || S.tables().pll.get(S.keyPll(d.state)).name === c.name, c.id);
  if (c.view === 'f2l') { // cross and the other three slots are intact, front-right is not
    assert([1, 2, 3].every(k => S.pairTable(k, 15).get(S.pairKey(d.state, k)).cost === 0));
    assert(S.pairTable(0, 15).get(S.pairKey(d.state, 0)).cost > 0);
  }
}
console.log('longest setup', longest);
for (let i = 0; i < 300; i++) { const d = T.dealPairs(rand); assert(S.f2lDone(apply(d.state, d.answer))); assert(S.f2lDone(d.state) === false); }

// scheduler: perfect student reaches everything, struggling student stays on a handful
for (const p of ['ll', 'f2l']) {
  const list = T.queue(p, 0);
  let g = T.fresh(), n = 0, prev;
  while (list.some(c => !T.isLearned(g, c.id)) && n < 5000) { const c = T.next(g, list); assert.notEqual(c.id, prev); prev = c.id; T.grade(g, c.id, true, true); n++; }
  assert(n < 5000);
  const h = T.fresh(); for (let i = 0; i < 300; i++) T.grade(h, T.next(h, list).id, false, false);
  assert(Object.keys(h.cards).every(id => list.slice(0, 4).some(c => c.id === id)));
  const f = T.fresh(); let half = 0; for (let i = 0; i < 400; i++) T.grade(f, T.next(f, list).id, rand() < 0.75, rand() < 0.4);
  console.log(p, 'perfect student: all learned in', n, 'cards; 75% student has seen', Object.keys(f.cards).length, 'after 400');
}
assert.deepEqual([null, 60, 30, 20, 12].map(s => T.startStage('ll', s)), [0, 0, 2, 3, 4]);
for (const p in T.STAGES) for (const s of T.STAGES[p]) { console.log('\n' + s.name); s.cases.forEach(c => console.log(' ', c.name.padEnd(22), c.alg.join(' ').padEnd(52), c.chance ? (c.chance * 100).toFixed(1) + '%' : c.note)); }
console.log('\nall trainer checks passed');
