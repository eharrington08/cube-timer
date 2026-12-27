/* 3x3 cube engine: 54 facelets, order U R F D L B, each face read row by row.
   State = array of face indices (0-5) saying which colour sits on each facelet. */
(function (root) {
  'use strict';
  const FACES = 'URFDLB';

  // Geometry: x right, y up, z towards the viewer.
  const facelets = [];
  const place = [
    (r, c) => [[c - 1, 1, r - 1], [0, 1, 0]],
    (r, c) => [[1, 1 - r, 1 - c], [1, 0, 0]],
    (r, c) => [[c - 1, 1 - r, 1], [0, 0, 1]],
    (r, c) => [[c - 1, -1, 1 - r], [0, -1, 0]],
    (r, c) => [[-1, 1 - r, c - 1], [-1, 0, 0]],
    (r, c) => [[1 - c, 1 - r, -1], [0, 0, -1]],
  ];
  for (let f = 0; f < 6; f++)
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        const [pos, n] = place[f](r, c);
        facelets.push({ pos, n, face: f });
      }
  const keyOf = (p, n) => p.join() + '|' + n.join();
  const lookup = new Map(facelets.map((f, i) => [keyOf(f.pos, f.n), i]));

  // Quarter turn of +90 degrees (right-handed) about axis a, repeated k times.
  function rotate(v, a, k) {
    let [x, y, z] = v;
    for (; k > 0; k--) {
      if (a === 0) [y, z] = [-z, y];
      else if (a === 1) [z, x] = [-x, z];
      else [x, y] = [-y, x];
    }
    return [x + 0, y + 0, z + 0].map(n => n || 0);
  }

  // axis, layers it moves, quarter turns (+90 units) for the clockwise move
  const BASE = {
    R: [0, [1], 3], L: [0, [-1], 1], M: [0, [0], 1], r: [0, [0, 1], 3], l: [0, [-1, 0], 1], x: [0, [-1, 0, 1], 3],
    U: [1, [1], 3], D: [1, [-1], 1], E: [1, [0], 1], u: [1, [0, 1], 3], d: [1, [-1, 0], 1], y: [1, [-1, 0, 1], 3],
    F: [2, [1], 3], B: [2, [-1], 1], S: [2, [0], 3], f: [2, [0, 1], 3], b: [2, [-1, 0], 1], z: [2, [-1, 0, 1], 3],
  };

  const MOVES = {};
  for (const name in BASE) {
    const [axis, layers, q] = BASE[name];
    [['', q], ['2', 2], ["'", 4 - q]].forEach(([suffix, k]) => {
      const from = new Uint8Array(54), to = new Uint8Array(54); // next[i] = prev[from[i]]
      facelets.forEach((f, i) => {
        const moved = layers.includes(f.pos[axis]);
        const j = moved ? lookup.get(keyOf(rotate(f.pos, axis, k), rotate(f.n, axis, k))) : i;
        to[i] = j;
        from[j] = i;
      });
      const quarter = q === 3 ? -1 : 1;
      MOVES[name + suffix] = {
        name: name + suffix, base: name, axis, layers, from, to,
        angle: 90 * (suffix === '2' ? 2 * quarter : suffix ? -quarter : quarter), // about +axis, right-handed
      };
    });
  }

  const solved = () => Uint8Array.from({ length: 54 }, (_, i) => (i / 9) | 0);

  function apply(state, moves) {
    let s = state;
    for (const m of moves) {
      const from = MOVES[m].from, n = new Uint8Array(54);
      for (let i = 0; i < 54; i++) n[i] = s[from[i]];
      s = n;
    }
    return s;
  }

  function parse(text) {
    const tokens = text.replace(/[’‘`´]/g, "'").replace(/[(),]/g, ' ').trim().split(/\s+/).filter(Boolean);
    return tokens.map(t => {
      let m = t.replace(/^([URFDLB])w/, (_, f) => f.toLowerCase()).replace(/^([XYZ])/, c => c.toLowerCase()).replace(/2'$/, '2');
      if (!Object.prototype.hasOwnProperty.call(MOVES, m)) throw new Error('"' + t + '" is not a move');
      return m;
    });
  }

  const invert = moves => moves.slice().reverse()
    .map(m => m.endsWith('2') ? m : m.endsWith("'") ? m[0] : m + "'");

  function isSolved(s) {
    for (let i = 0; i < 54; i++) if (s[i] !== s[((i / 9) | 0) * 9 + 4]) return false;
    return true;
  }

  const amount = m => m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1;
  const turn = (base, k) => ['', base, base + '2', base + "'"][((k % 4) + 4) % 4];

  // Collapse neighbours that turn the same thing: U U -> U2, R R' -> nothing
  function simplify(moves) {
    const out = [];
    for (const m of moves) {
      const last = out[out.length - 1];
      if (last && last[0] === m[0]) {
        out.pop();
        const t = turn(m[0], amount(last) + amount(m));
        if (t) out.push(t);
      } else out.push(m);
    }
    return out;
  }

  function scramble(length = 25, rand = Math.random) {
    const out = [];
    let last = -1, before = -1;
    while (out.length < length) {
      const f = (rand() * 6) | 0;
      // never the same face twice, nor X Y X with X and Y opposite
      if (f === last || (f === before && f % 3 === last % 3)) continue;
      out.push(turn(FACES[f], 1 + ((rand() * 3) | 0)));
      before = last; last = f;
    }
    return out;
  }

  const api = { FACES, facelets, MOVES, solved, apply, parse, invert, isSolved, simplify, scramble, turn };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Cube = api;
})(this);
