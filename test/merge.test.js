// Run with: node test/merge.test.js
const assert = require('assert');
const M = require('../merge.js'), rand = require('../solver.js').seeded('merge');
const fresh = () => ({ sessions: [{ name: 'Session 1', solves: [] }], current: 0, inspection: false });
const copy = x => JSON.parse(JSON.stringify(x)), read = d => M.unpack(M.pack(d)), pick = a => a[(rand() * a.length) | 0];
let clock = 1e12;
const add = (d, extra) => { const s = { ms: 5000 + ((rand() * 30000) | 0), penalty: 0, scramble: "R U R'", at: ++clock, ...extra }; d.sessions[d.current].solves.push(s); return s; };
const count = d => d.sessions.reduce((n, x) => n + x.solves.length, 0);

{ // both devices already have times in "Session 1"; old saves have no puzzle or edited time
  const a = fresh(), b = fresh(); add(a); add(b); add(a); b.sessions[0].puzzle = '333';
  M.absorb(a, read(b)); M.absorb(b, read(a));
  assert.equal(a.sessions.length, 1); assert.equal(count(a), 3); assert.equal(M.pack(a), M.pack(b));
  assert.deepEqual(a.sessions[0].solves.map(s => s.at), a.sessions[0].solves.map(s => s.at).sort());
  assert.deepEqual(M.absorb(a, read(b)), { added: 0, removed: 0, edited: 0 });
}
{ // objects on screen stay the same objects, and the open session stays open
  const a = fresh(), s = add(a), open = a.sessions[0], b = copy(a);
  b.sessions.unshift({ name: 'Session 1', puzzle: '222', solves: [] }); b.current = 0; add(b);
  b.sessions[1].solves[0].penalty = 2; b.sessions[1].solves[0].edited = 5;
  M.absorb(a, read(b));
  assert(a.sessions[a.current] === open && open.solves[0] === s && s.penalty === 2); assert.equal(count(a), 2);
}
{ // delete beats a later edit; deleting a session doesn't swallow a new one with the same name
  const a = fresh(), s = add(a), b = copy(a);
  b.sessions[0].solves[0].penalty = 'dnf'; b.sessions[0].solves[0].edited = clock + 999;
  M.forget(a, [s]); a.sessions = [{ name: 'Session 1', puzzle: '333', solves: [] }]; const n = add(a);
  M.absorb(b, read(a)); M.absorb(a, read(b));
  assert.equal(count(a), 1); assert.equal(a.sessions[0].solves[0], n); assert.equal(M.pack(a), M.pack(b));
}
for (const bad of ['', 'nope', '[]', '{"version":1}', '{"version":1,"gone":[],"solves":[{}]}', '{"version":2,"gone":[],"solves":[]}']) assert.throws(() => M.unpack(bad), /could not be read|newer version/);

// Random use on three devices that sync in random order, with a shared copy that refuses stale writes
for (let round = 0; round < 300; round++) {
  const devs = [fresh(), fresh(), fresh()], made = new Set(), dead = new Set();
  let hub = null;
  const sync = d => { if (hub) M.absorb(d, M.unpack(hub)); hub = M.pack(d); };
  for (let i = 0; i < 60; i++) {
    const d = pick(devs), solves = d.sessions[d.current].solves, r = rand();
    if (r < 0.4) made.add(M.idOf(add(d)));
    else if (r < 0.5 && solves.length) { const s = pick(solves); s.penalty = pick([0, 2, 'dnf']); s.edited = clock + ((rand() * 3) | 0); }
    else if (r < 0.6 && solves.length) { const s = pick(solves); dead.add(M.idOf(s)); M.forget(d, [s]); solves.splice(solves.indexOf(s), 1); }
    else if (r < 0.65) { d.sessions.push({ name: 'Session ' + (1 + ((rand() * 3) | 0)), puzzle: pick(['333', '222']), solves: [] }); d.current = d.sessions.length - 1; }
    else if (r < 0.68) { M.forget(d, solves); solves.forEach(s => dead.add(M.idOf(s))); d.sessions.splice(d.current, 1); if (!d.sessions.length) d.sessions = fresh().sessions; d.current = 0; }
    else sync(d);
    assert(d.sessions[d.current]);
  }
  [...devs, ...devs].forEach(sync);
  devs.forEach(d => assert.equal(M.pack(d), hub));
  const left = new Set(M.unpack(hub).solves.map(M.idOf));
  for (const id of made) assert.equal(left.has(id), !dead.has(id), 'lost or came back: ' + id);
}
console.log('all merge checks passed');
