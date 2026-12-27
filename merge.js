/* Combines the times of several devices. The shared copy is a flat list of solves, each naming its puzzle
   and session, plus a list of deleted ones. Any order of merging gives the same result, and a delete wins. */
(function (root) {
  'use strict';
  const VERSION = 1;
  const idOf = s => s.at + '-' + s.ms;
  const puzzleId = s => s.puzzle || '333'; // sessions saved before the picker existed
  const forget = (data, solves) => { data.gone = data.gone || {}; for (const s of solves) data.gone[idOf(s)] = 1; };

  function rows(data) {
    const out = [];
    for (const x of data.sessions) for (const s of x.solves) out.push({ puzzle: puzzleId(x), session: x.name, at: s.at, ms: s.ms, penalty: s.penalty, scramble: s.scramble, edited: s.edited || 0, ...(s.cam ? { cam: s.cam } : {}) });
    return out.sort((a, b) => a.at - b.at || a.ms - b.ms);
  }
  // Text of the shared copy: always the same for the same times, so equal text means nothing to send
  function pack(data) {
    const gone = Object.keys(data.gone || {}).sort();
    return `{"version":${VERSION},"gone":${JSON.stringify(gone)},"solves":[\n${rows(data).map(r => JSON.stringify(r)).join(',\n')}\n]}\n`;
  }
  function unpack(text) {
    let c;
    try { c = JSON.parse(text); } catch { throw new Error('The shared times could not be read, so nothing was changed.'); }
    if (c && c.version > VERSION) throw new Error('Another device has a newer version of this app. Reload this page.');
    const good = c && c.version === VERSION && Array.isArray(c.gone) && Array.isArray(c.solves) && c.solves.every(s => s && Number.isFinite(s.at) && Number.isFinite(s.ms) && [0, 2, 'dnf'].includes(s.penalty) && typeof s.scramble === 'string' && typeof s.session === 'string' && typeof s.puzzle === 'string');
    if (!good) throw new Error('The shared times could not be read, so nothing was changed.');
    return c;
  }

  // Changes `data` in place: the screen holds on to solve and session objects, so they must stay the same ones
  function absorb(data, copy) {
    const open = data.sessions[data.current], known = new Map(), changed = { added: 0, removed: 0, edited: 0 };
    data.gone = data.gone || {};
    for (const id of copy.gone) data.gone[id] = 1;
    for (const x of data.sessions.slice()) {
      const keep = x.solves.filter(s => !data.gone[idOf(s)]);
      if (keep.length < x.solves.length) {
        changed.removed += x.solves.length - keep.length;
        x.solves.splice(0, x.solves.length, ...keep);
        if (!keep.length && x !== open) data.sessions.splice(data.sessions.indexOf(x), 1);
      }
      for (const s of x.solves) known.set(idOf(s), s);
    }
    const touched = new Set();
    for (const r of copy.solves) {
      const id = idOf(r), mine = known.get(id);
      if (data.gone[id]) continue;
      if (mine) {
        const rank = s => JSON.stringify([s.penalty, s.cam || null]);
        const newer = (r.edited || 0) - (mine.edited || 0) || (rank(r) > rank(mine) ? 1 : rank(r) < rank(mine) ? -1 : 0);
        if (newer > 0) { mine.penalty = r.penalty; mine.edited = r.edited; if (r.cam) mine.cam = r.cam; else delete mine.cam; changed.edited++; }
        continue;
      }
      let x = data.sessions.find(x => puzzleId(x) === r.puzzle && x.name === r.session);
      if (!x) data.sessions.push(x = { name: r.session, puzzle: r.puzzle, solves: [] });
      const s = { ms: r.ms, penalty: r.penalty, scramble: r.scramble, at: r.at, edited: r.edited || 0, ...(r.cam ? { cam: r.cam } : {}) };
      x.solves.push(s); known.set(id, s); touched.add(x); changed.added++;
    }
    for (const x of touched) x.solves.sort((a, b) => a.at - b.at || a.ms - b.ms);
    data.current = Math.max(0, data.sessions.indexOf(open));
    return changed;
  }

  const api = { idOf, forget, pack, unpack, absorb };
  if (typeof module !== 'undefined') module.exports = api; else root.Merge = api;
})(this);
