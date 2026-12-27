// Run with: node test/coach.test.js
const assert = require('assert');
const K = require('../coach.js'), rand = require('../solver.js').seeded('coach');
// Fake camera: moving outside `still` spans, sensor noise everywhere, hands still before the start
function film(sec, still, { noise = 1.2, busy = 9, fps = 30, dark = 90 } = {}) {
  const out = [];
  for (let t = -0.8; t < sec + 0.4; t += 1 / fps * (0.8 + rand() * 0.4)) {
    const stop = t < 0 || still.some(([a, b]) => t >= a && t <= b);
    out.push({ t, b: dark, m: noise * (0.8 + rand() * 0.4) + (stop ? 0 : busy * (0.35 + rand() * 1.1)) });
  }
  return out;
}
const real = [[2.6, 3.4], [6, 8.1], [11, 11.6], [15.2, 16.4]];
for (const noise of [0, 1.2, 4]) for (const fps of [15, 30, 60]) for (let i = 0; i < 30; i++) {
  const a = K.analyse(film(20, real, { noise, fps }), 20);
  assert(a.ok, a.why); assert.equal(a.pauses.length, 4, JSON.stringify([noise, fps, a.pauses]));
  a.pauses.forEach((p, k) => p.forEach((v, j) => assert(Math.abs(v - real[k][j]) < 0.2, `${v} vs ${real[k][j]}`)));
}
let wrong = 0; for (let i = 0; i < 100; i++) wrong += K.analyse(film(20, []), 20).pauses.length;
assert(wrong <= 1, 'nonstop solve should show no pauses, saw ' + wrong);
assert.equal(K.analyse(film(20, [[0, 0.4], [19.5, 20]]), 20).pauses.filter(p => p[1] > 19.8).length, 0);
for (const [f, sec] of [[film(20, real, { dark: 10 }), 20], [film(20, real, { busy: 0 }), 20], [film(20, real, { fps: 4 }), 20], [film(2, []), 2], [[], 20], [film(9, []), 20]]) {
  const a = K.analyse(f, sec); assert(!a.ok && a.why.length > 10); assert.deepEqual(K.advise(a, sec, true), []);
}
for (const plan of ['cfop', 'four']) {
  assert(Math.abs(K.stagesOf(plan).reduce((s, x) => s + x.share, 0) - 1) < 1e-9);
  for (const sec of [6, 20, 95]) {
    const ps = real.map(p => p.map(v => v * sec / 20)); let m = K.guessMarks(plan, sec, ps);
    assert.equal(m.length, K.stagesOf(plan).length - 1);
    for (let i = 0; i < 200; i++) {
      assert(m.every((v, k) => v >= (k ? m[k - 1] : 0) && v <= sec), JSON.stringify(m));
      assert(Math.abs(K.splits(plan, m, sec, ps).reduce((s, x) => s + x.time, 0) - sec) < 1e-6);
      assert(Math.abs(K.splits(plan, m, sec, ps).reduce((s, x) => s + x.look, 0) - ps.reduce((s, [a, b]) => s + b - a, 0)) < 1e-6);
      m = K.setMark(m, (rand() * m.length) | 0, rand() * sec * 1.2 - 1, sec);
    }
  }
}
// Advice points at the real problem, and never mentions stages the user hasn't confirmed
const cam = { ...K.analyse(film(20, real), 20), plan: 'cfop', marks: [2.6, 6, 11, 12.5, 14, 16.5], confirmed: false };
assert(!K.advise(cam, 20, true).some(t => /Pair|OLL|PLL|F2L|Cross/.test(t.title)));
const slowPair = K.advise({ ...cam, confirmed: true }, 20, true); console.log(slowPair.map(t => `${t.title}\n   ${t.text}`).join('\n'));
assert(/2\.\ds before Pair 2/.test(slowPair[0].title), slowPair[0].title); assert.equal(slowPair[0].set, 'f2l');
const slowPll = K.advise({ ok: true, pauses: [[12, 13]], look: 1, plan: 'cfop', marks: [2, 4, 6, 8, 10, 12], confirmed: true }, 20, true);
assert(slowPll[0].title.startsWith('PLL took 8.0s')); assert.equal(slowPll[0].set, 'pll');
const solves = [1, 2, 3].map(() => ({ ms: 20000, cam: { ok: true, pauses: [], plan: 'cfop', marks: [2, 4, 6, 8, 10, 12], confirmed: true } }));
assert.equal(K.trend(solves).set, 'pll'); assert.equal(K.trend(solves.slice(1)), null);
console.log('all coach checks passed');
