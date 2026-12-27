/* Every WCA event: a scrambler, a parser for typed scrambles, and a picture of the result.
   Twisty puzzles are built from geometry: stickers are points in space, and a move rotates
   the ones past a cut. That way the turns can't be mistyped piece by piece. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined';
  const Cube = node ? require('./cube.js') : root.Cube;

  /* ---------- vectors ---------- */
  const add = (a, b) => a.map((x, i) => x + b[i]), sub = (a, b) => a.map((x, i) => x - b[i]);
  const mul = (a, k) => a.map(x => x * k), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.sqrt(dot(a, a)), unit = a => mul(a, 1 / len(a));
  const mean = p => mul(p.reduce(add), 1 / p.length), mix = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
  function rotate(v, axis, deg) { // right-handed, about a unit axis through the origin
    const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    return add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c)));
  }

  /* ---------- generic turning puzzle ---------- */
  // faces: [{ colour, verts }], stickers: [{ f, pts }]
  function twisty(faces, stickers) {
    faces.forEach(f => { f.c = mean(f.verts); f.n = unit(f.c); });
    stickers.forEach(s => { s.c = mean(s.pts); });
    const where = p => {
      let best = 0, d = Infinity;
      stickers.forEach((s, i) => { const e = len(sub(s.c, p)); if (e < d) { d = e; best = i; } });
      if (d > 1e-6) throw new Error('turn does not land on a sticker');
      return best;
    };
    return {
      faces, stickers,
      solved: () => Uint8Array.from(stickers, s => s.f),
      // turn everything matching `test` clockwise by `deg`, seen from outside along `axis`
      turn(axis, deg, test) {
        const from = new Uint16Array(stickers.length);
        stickers.forEach((s, i) => { from[test(s.c) ? where(rotate(s.c, axis, -deg)) : i] = i; });
        return from;
      },
    };
  }
  const permute = (s, from) => { const n = s.slice(); for (let i = 0; i < n.length; i++) n[i] = s[from[i]]; return n; };
  const compose = (a, b) => b.map(i => a[i]); // a, then b

  /* ---------- pictures ---------- */
  const poly = (pts, fill) => `<polygon points="${pts.map(p => p.map(x => x.toFixed(2)).join()).join(' ')}" fill="${fill}"/>`;
  const svg = (w, h, body, title) => `<svg viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" role="img" aria-label="${title}" stroke="#111" stroke-width="1.2" stroke-linejoin="round">${body}</svg>`;
  // Unfold faces flat. sheets: [{ root, right, up, hinge: { child: parent } }], drawn side by side
  function flatten(pz, sheets, scale, gap) {
    const out = new Array(pz.stickers.length);
    let x0 = 0, height = 0;
    for (const sh of sheets) {
      const place = f => {
        if (f === sh.root) return { map: p => p, shift: [0, 0, 0] };
        const parent = sh.hinge[f], up = place(parent), a = pz.faces[f], b = pz.faces[parent];
        const on = a.verts.find(v => b.verts.some(w => len(sub(v, w)) < 1e-6));
        const axis = unit(cross(a.n, b.n)), deg = Math.acos(dot(a.n, b.n)) * 180 / Math.PI;
        const lay = p => up.map(add(rotate(sub(p, on), axis, deg), on));
        return { map: lay, shift: add(up.shift, mul(unit(sub(lay(a.c), up.map(b.c))), gap)) };
      };
      const flat = [];
      pz.faces.forEach((_, f) => {
        if (f !== sh.root && !(f in sh.hinge)) return;
        const { map, shift } = place(f);
        pz.stickers.forEach((s, i) => { if (s.f === f) flat.push([i, s.pts.map(p => { const q = add(map(p), shift); return [dot(q, sh.right) * scale, -dot(q, sh.up) * scale]; })]); });
      });
      const xs = flat.flatMap(e => e[1].map(p => p[0])), ys = flat.flatMap(e => e[1].map(p => p[1]));
      const l = Math.min(...xs), t = Math.min(...ys);
      flat.forEach(([i, pts]) => { out[i] = pts.map(p => [p[0] - l + x0 + 1, p[1] - t + 1]); });
      x0 += Math.max(...xs) - l + 14; height = Math.max(height, Math.max(...ys) - t);
    }
    return { pts: out, w: x0 - 12, h: height + 2 };
  }

  /* ---------- NxN cubes ---------- */
  const CUBE_COLOURS = ['#fbfbf8', '#cf2029', '#00a04a', '#ffd60a', '#ff7a00', '#0b51c1'];
  const FACES = 'URFDLB';
  const AXIS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  const ACROSS = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
  const DOWN = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0]];
  const CUBE_NET = [{ root: 2, right: [1, 0, 0], up: [0, 1, 0], hinge: { 0: 2, 1: 2, 3: 2, 4: 2, 5: 1 } }];
  const onCube = (f, r, c) => add(AXIS[f], add(mul(ACROSS[f], c), mul(DOWN[f], r))); // r, c from -1 to 1
  const cubeFaces = () => AXIS.map((_, f) => ({ colour: CUBE_COLOURS[f], verts: [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([r, c]) => onCube(f, r, c)) }));
  const once = make => { let v; return () => v || (v = make()); };

  function nxn(N) {
    const get = once(() => {
      const st = [];
      for (let f = 0; f < 6; f++) for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const at = i => i * 2 / N - 1;
        st.push({ f, pts: [[r, c], [r, c + 1], [r + 1, c + 1], [r + 1, c]].map(([a, b]) => onCube(f, at(a), at(b))) });
      }
      const pz = twisty(cubeFaces(), st);
      pz.net = flatten(pz, CUBE_NET, 40, 0.09);
      pz.cache = {};
      return pz;
    });
    const re = /^(\d?)([URFDLB])(w?)([2']?)$/;
    function move(m) {
      const pz = get();
      if (pz.cache[m]) return pz.cache[m];
      const [, n, face, w, amt] = re.exec(m), f = FACES.indexOf(face), depth = w ? +n || 2 : 1;
      return pz.cache[m] = pz.turn(AXIS[f], amt === '2' ? 180 : amt ? -90 : 90, p => dot(p, AXIS[f]) > 1 - 2 * depth / N + 1e-6);
    }
    const valid = m => { const x = re.exec(m); return !!x && !(x[1] && !x[3]) && (!x[3] || ((+x[1] || 2) > 1 && (+x[1] || 2) < N)); };
    return {
      N, get, valid, example: N > 2 ? "R Uw2 F'" : "R U2 F'",
      state: text => text.split(/\s+/).filter(Boolean).reduce((s, m) => permute(s, move(m)), get().solved()),
      from: move,
      parse: text => tokens(text.replace(/2'/g, '2'), valid),
      draw(text) { const pz = get(), s = this.state(text); return svg(pz.net.w, pz.net.h, pz.net.pts.map((p, i) => poly(p, CUBE_COLOURS[s[i]])).join(''), 'Unfolded cube'); },
    };
  }
  function tokens(text, valid) {
    const list = text.replace(/[’‘`´]/g, "'").trim().split(/\s+/).filter(Boolean);
    const bad = list.find(t => !valid(t));
    if (bad) throw new Error('"' + bad + '" is not a move');
    if (!list.length) throw new Error('Type at least one move');
    return list.join(' ');
  }
  // Random moves, never turning the same block twice while the axis stays the same
  function randomBig(N, count, rand) {
    const blocks = [];
    for (let f = 0; f < 6; f++) for (let d = 1; d <= N / 2; d++) {
      if (d === N / 2 && f > 2) continue; // on even cubes the two halves are the same turn
      blocks.push({ f, name: (d > 2 ? d : '') + FACES[f] + (d > 1 ? 'w' : '') });
    }
    const out = [];
    let used = new Set(), axis = -1;
    while (out.length < count) {
      const b = blocks[(rand() * blocks.length) | 0];
      if (b.f % 3 !== axis) { axis = b.f % 3; used = new Set(); }
      else if (used.has(b.name)) continue;
      used.add(b.name);
      out.push(b.name + ['', '2', "'"][(rand() * 3) | 0]);
    }
    return out.join(' ');
  }

  /* ---------- random-state scrambles for the small puzzles ----------
     A state is split into two independent parts. Each part is numbered by exploring it, then the
     distance of every full state from solved is stored, so any random state can be solved exactly. */
  function component(labels, perms) {
    const key = a => String.fromCharCode(...a), ids = new Map([[key(labels), 0]]), list = [labels], next = [];
    for (let i = 0; i < list.length; i++) perms.forEach((p, m) => {
      const n = permute(list[i], p), k = key(n);
      if (!ids.has(k)) { ids.set(k, list.length); list.push(n); }
      next[i * perms.length + m] = ids.get(k);
    });
    return { size: list.length, next: Uint16Array.from(next), id: a => ids.get(key(a)) };
  }
  function stateSolver(names, perms, labelsA, labelsB) {
    const M = names.length, A = component(labelsA, perms), B = component(labelsB, perms), size = A.size * B.size;
    const dist = new Int8Array(size).fill(-1), queue = new Int32Array(size);
    const step = (s, m) => A.next[((s / B.size) | 0) * M + m] * B.size + B.next[(s % B.size) * M + m];
    let tail = 1;
    dist[0] = 0;
    for (let head = 0; head < tail; head++) {
      const s = queue[head], a = ((s / B.size) | 0) * M, b = (s % B.size) * M, d = dist[s] + 1;
      for (let m = 0; m < M; m++) { const t = A.next[a + m] * B.size + B.next[b + m]; if (dist[t] < 0) { dist[t] = d; queue[tail++] = t; } }
    }
    return {
      size, reached: tail, dist,
      indexOf: from => A.id(permute(labelsA, from)) * B.size + B.id(permute(labelsB, from)),
      pick(rand, min) { let s; do s = (rand() * size) | 0; while (dist[s] < min); return s; },
      // shortest way from solved to state s
      reach(s, rand) {
        const out = [];
        while (dist[s] > 0) {
          const ms = names.map((_, m) => m).filter(m => dist[step(s, m)] === dist[s] - 1), m = ms[(rand() * ms.length) | 0];
          out.unshift(m); s = step(s, m);
        }
        return out.map(m => { const n = names[m]; return n.endsWith('2') ? n : n.endsWith("'") ? n.slice(0, -1) : n + "'"; });
      },
    };
  }

  const cube2 = nxn(2);
  const solver2 = once(() => {
    const names = ['R', 'U', 'F'].flatMap(f => [f, f + '2', f + "'"]); // back-bottom-left corner stays put
    const st = cube2.get().stickers, corner = s => (s.c[0] > 0) * 4 + (s.c[1] > 0) * 2 + (s.c[2] > 0);
    return stateSolver(names, names.map(cube2.from), Uint8Array.from(st, corner), Uint8Array.from(st, s => +(s.f % 3 === 0)));
  });

  /* ---------- pyraminx ---------- */
  const pyra = (() => {
    const s3 = Math.sqrt(3), Y = 1 / 3; // regular tetrahedron with outer radius 1
    const V = { U: [0, 1, 0], L: [-Math.sqrt(2) / s3, -Y, Math.sqrt(2) / 3], R: [Math.sqrt(2) / s3, -Y, Math.sqrt(2) / 3], B: [0, -Y, -2 * Math.sqrt(2) / 3] };
    const get = once(() => {
      const faces = [['#00a04a', 'ULR'], ['#cf2029', 'UBL'], ['#0b51c1', 'URB'], ['#ffd60a', 'LRB']].map(([colour, v]) => ({ colour, verts: [...v].map(k => V[k]) }));
      const st = [];
      faces.forEach((fc, f) => {
        const [a, b, c] = fc.verts, P = (i, j) => add(add(mul(a, (3 - i - j) / 3), mul(b, i / 3)), mul(c, j / 3));
        for (let i = 0; i < 3; i++) for (let j = 0; i + j < 3; j++) {
          st.push({ f, pts: [P(i, j), P(i + 1, j), P(i, j + 1)] });
          if (i + j < 2) st.push({ f, pts: [P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)] });
        }
      });
      const pz = twisty(faces, st);
      pz.net = flatten(pz, [{ root: 0, right: [1, 0, 0], up: unit(sub(V.U, mean([V.L, V.R]))), hinge: { 1: 0, 2: 0, 3: 0 } }], 80, 0.07);
      pz.moves = {};
      // height along a corner runs from 1 at the tip to -1/3 on the far face; cuts at thirds of that
      for (const k in V) for (const [name, cut] of [[k, 1 - 8 / 9], [k.toLowerCase(), 1 - 4 / 9]])
        for (const [suffix, deg] of [['', 120], ["'", -120]]) pz.moves[name + suffix] = pz.turn(V[k], deg, p => dot(p, V[k]) > cut + 1e-6);
      return pz;
    });
    const solver = once(() => {
      const pz = get(), names = ['U', 'L', 'R', 'B'].flatMap(k => [k, k + "'"]);
      const touching = s => Object.values(V).filter(v => dot(s.c, v) > 1 / 9).length; // edges sit between two corners
      const tip = s => Object.values(V).some(v => dot(s.c, v) > 5 / 9);
      return stateSolver(names, names.map(n => pz.moves[n]),
        Uint8Array.from(pz.stickers, (s, i) => touching(s) === 2 ? i + 1 : 0),
        Uint8Array.from(pz.stickers, s => touching(s) === 1 && !tip(s) ? s.f + 1 : 0));
    });
    return {
      get, solver, example: "U L' R b",
      scramble(rand) {
        for (;;) {
          const s = solver().pick(rand, 1), tips = ['u', 'l', 'r', 'b'].map(t => [null, t, t + "'"][(rand() * 3) | 0]).filter(Boolean);
          if (solver().dist[s] + tips.length >= 6) return solver().reach(s, rand).concat(tips).join(' ');
        }
      },
    };
  })();

  /* ---------- skewb ---------- */
  const skewb = (() => {
    const CORNER = { R: [1, -1, -1], U: [-1, 1, -1], L: [-1, -1, 1], B: [-1, -1, -1] }; // Regulation 12h, white up and green front-left
    const get = once(() => {
      const st = [];
      for (let f = 0; f < 6; f++) {
        const P = (r, c) => onCube(f, r, c), mids = [P(-1, 0), P(0, 1), P(1, 0), P(0, -1)], cs = [P(-1, 1), P(1, 1), P(1, -1), P(-1, -1)];
        st.push({ f, pts: mids });
        cs.forEach((c, i) => st.push({ f, pts: [mids[i], c, mids[(i + 1) % 4]] }));
      }
      const pz = twisty(cubeFaces(), st);
      pz.net = flatten(pz, CUBE_NET, 40, 0.09);
      pz.moves = {};
      for (const k in CORNER) for (const [suffix, deg] of [['', 120], ["'", -120]]) pz.moves[k + suffix] = pz.turn(unit(CORNER[k]), deg, p => dot(p, CORNER[k]) > 1e-6);
      return pz;
    });
    const solver = once(() => {
      const pz = get(), names = Object.keys(pz.moves), centre = i => i % 5 === 0;
      return stateSolver(names, names.map(n => pz.moves[n]), Uint8Array.from(pz.stickers, (s, i) => centre(i) ? s.f + 1 : 0), Uint8Array.from(pz.stickers, (s, i) => centre(i) ? 0 : i + 1));
    });
    return { get, solver, example: "R U' L B'", scramble: rand => solver().reach(solver().pick(rand, 7), rand).join(' ') };
  })();

  /* ---------- megaminx ---------- */
  const mega = (() => {
    const at = (up, az) => { const e = Math.atan(0.5) * up, a = az * Math.PI / 180; return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]; };
    // U, F, R, BR, BL, L, then D and the lower ring
    const N = [[0, 1, 0], at(1, 0), at(1, 72), at(1, 144), at(1, 216), at(1, 288), [0, -1, 0], at(-1, 36), at(-1, 108), at(-1, 180), at(-1, 252), at(-1, 324)];
    const COLOURS = ['#fbfbf8', '#00702f', '#cf2029', '#0b2fa8', '#f2c018', '#7a2bc4', '#8d9593', '#fff3b8', '#ff9ad8', '#7fdc2a', '#ff8a1c', '#86d8f7'] /* order checked against csTimer */;
    const L = 5, DBR = 8;
    const get = once(() => {
      // corners of the solid: where three neighbouring face planes meet
      const verts = [], near = (a, b) => dot(a, b) > 0.4 && dot(a, b) < 0.9;
      for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++)
        if (near(N[a], N[b]) && near(N[b], N[c]) && near(N[a], N[c])) { const s = add(add(N[a], N[b]), N[c]); verts.push(mul(s, 1 / dot(s, N[a]))); }
      const faces = N.map((n, f) => {
        const own = verts.filter(v => Math.abs(dot(v, n) - 1) < 1e-6), x = unit(sub(own[0], n)), y = cross(n, x);
        return { colour: COLOURS[f], verts: own.sort((p, q) => Math.atan2(dot(p, y), dot(p, x)) - Math.atan2(dot(q, y), dot(q, x))) };
      });
      const CUT = 0.36, st = []; // how far along an edge the cut lands
      faces.forEach((fc, f) => {
        const v = fc.verts, V = i => v[(i + 5) % 5];
        const near1 = i => mix(V(i), V(i + 1), CUT), far = i => mix(V(i), V(i + 1), 1 - CUT); // points on side i
        const meet = i => { // the cuts parallel to sides i-1 and i cross here
          const c = mean(v), p = near1(i), q = sub(V(i), c);
          // walk from p (on side i) parallel to side i-1 until the line from the centre to corner i
          const dir = sub(V(i - 1), V(i)), e = cross(q, N[f]);
          return add(p, mul(dir, -dot(sub(p, c), e) / dot(dir, e)));
        };
        const m = [0, 1, 2, 3, 4].map(meet);
        st.push({ f, pts: m });
        for (let i = 0; i < 5; i++) {
          st.push({ f, pts: [V(i), near1(i), m[i], far(i - 1)] });
          st.push({ f, pts: [near1(i), far(i), m[(i + 1) % 5], m[i]] });
        }
      });
      const pz = twisty(faces, st);
      const up = [0, 0, -1], hinge = (ids, to) => Object.fromEntries(ids.map(i => [i, to]));
      pz.net = flatten(pz, [{ root: 0, right: [1, 0, 0], up, hinge: hinge([1, 2, 3, 4, 5], 0) }, { root: 6, right: [1, 0, 0], up: [0, 0, 1], hinge: hinge([7, 8, 9, 10, 11], 6) }], 46, 0.06);
      // depth of a face's layer, measured at a cut point next to that face
      const nb = N.findIndex((n, i) => i && Math.abs(dot(faces[0].verts[1], n) - 1) < 1e-6 && Math.abs(dot(faces[0].verts[0], n) - 1) > 1e-6);
      const depth = dot(mix(faces[0].verts[1], faces[0].verts[0], CUT), N[nb]);
      const past = f => p => dot(p, N[f]) > depth + 1e-6, notPast = f => p => !past(f)(p);
      pz.moves = { U: pz.turn(N[0], 72, past(0)), "U'": pz.turn(N[0], -72, past(0)) };
      // R++ turns all but the left slice, D++ all but the top one (Regulation 12d2)
      for (const [name, axis, fixed] of [['R', DBR, L], ['D', 6, 0]]) for (const [s, deg] of [['++', 144], ['--', -144]]) pz.moves[name + s] = pz.turn(N[axis], deg, notPast(fixed));
      return pz;
    });
    return {
      get, example: "R++ D-- U'",
      scramble: rand => Array.from({ length: 7 }, () => Array.from({ length: 10 }, (_, i) => 'RD'[i % 2] + (rand() < 0.5 ? '++' : '--')).join(' ') + (rand() < 0.5 ? ' U' : " U'")).join('\n'),
    };
  })();

  // Shared by the three puzzles above: named moves, state, typed input and picture
  for (const [pz, title] of [[pyra, 'Unfolded Pyraminx'], [skewb, 'Unfolded Skewb'], [mega, 'Megaminx, top half and bottom half']]) Object.assign(pz, {
    state: text => text.split(/\s+/).filter(Boolean).reduce((s, m) => permute(s, pz.get().moves[m]), pz.get().solved()),
    parse(text) {
      const ok = t => Object.prototype.hasOwnProperty.call(pz.get().moves, t);
      if (pz !== mega) return tokens(text, ok);
      return tokens(text, ok).replace(/ (U'?) (?=\S)/g, ' $1\n');
    },
    draw(text) { const g = pz.get(), s = pz.state(text); return svg(g.net.w, g.net.h, g.net.pts.map((p, i) => poly(p, g.faces[s[i]].colour)).join(''), title); },
  });

  /* ---------- square-1 ----------
     Each layer is 12 slots of 30 degrees, counted from the front cut round by the right and back.
     Edges fill one slot, corners two. */
  const sq1 = (() => {
    const C = { t: '#ffd60a', b: '#fbfbf8', F: '#cf2029', R: '#00a04a', B: '#ff7a00', L: '#0b51c1' };
    const SIDE = 'FFRRRBBBLLLF', PIECE = [0, 1, 1, 2, 3, 3, 4, 5, 5, 6, 7, 7];
    const layer = face => [...SIDE].map((side, i) => ({ id: face + PIECE[i], face, side }));
    const start = () => ({ top: layer('t'), bottom: layer('b'), flipped: false });
    const roll = (a, k) => a.map((_, i) => a[(i + k + 24) % 12]);
    const open = a => a[11].id !== a[0].id && a[5].id !== a[6].id; // nothing blocks the cut
    const turnBy = (s, x, y) => ({ ...s, top: roll(s.top, x), bottom: roll(s.bottom, -y) });
    function slash(s) {
      if (!open(s.top) || !open(s.bottom)) throw new Error('A corner blocks one of the / turns');
      const top = s.top.slice(), bottom = s.bottom.slice();
      for (let k = 0; k < 6; k++) { top[k] = s.bottom[5 - k]; bottom[5 - k] = s.top[k]; }
      return { top, bottom, flipped: !s.flipped };
    }
    function read(text) {
      const list = [], rest = text.replace(/\(\s*([-+]?\d+)\s*,\s*([-+]?\d+)\s*\)|\//g, (m, x, y) => { list.push(m === '/' ? '/' : [+x, +y]); return ''; }).trim();
      if (rest) throw new Error('"' + rest.split(/\s+/)[0] + '" is not a move');
      if (!list.length) throw new Error('Type at least one move');
      if (list.some(m => m !== '/' && m.some(v => v < -5 || v > 6))) throw new Error('Turns go from -5 to 6');
      return list;
    }
    const run = list => list.reduce((s, m) => m === '/' ? slash(s) : turnBy(s, m[0], m[1]), start());
    const write = list => list.map(m => m === '/' ? '/' : ` (${m[0]},${m[1]})`).join('').trim().replace(/\/\//g, '/ /');
    const dir = i => { const t = (30 * i - 15) * Math.PI / 180; return [Math.sin(t), Math.cos(t)]; };
    function drawLayer(a, cx, cy, sign) { // sign: 1 seen from above with the front at the bottom, -1 seen from below
      const R = 52, pt = (i, r) => { const d = dir(i); return [cx + d[0] * r, cy + sign * d[1] * r]; };
      const flat = R / Math.cos(Math.PI / 12), tip = R * Math.SQRT2, k = 0.7;
      let out = '', i = 0;
      while (a[i].id === a[(i + 11) % 12].id) i++;
      for (let n = 0; n < 12;) {
        const p = a[i % 12], q = a[(i + 1) % 12];
        if (p.id === q.id) {
          out += poly([[cx, cy], pt(i, flat * k), pt(i + 1, tip * k), pt(i + 2, flat * k)], C[p.face]);
          out += poly([pt(i, flat * k), pt(i, flat), pt(i + 1, tip), pt(i + 1, tip * k)], C[p.side]) + poly([pt(i + 1, tip * k), pt(i + 1, tip), pt(i + 2, flat), pt(i + 2, flat * k)], C[q.side]);
          i += 2; n += 2;
        } else {
          out += poly([[cx, cy], pt(i, flat * k), pt(i + 1, flat * k)], C[p.face]) + poly([pt(i, flat * k), pt(i, flat), pt(i + 1, flat), pt(i + 1, flat * k)], C[p.side]);
          i++; n++;
        }
      }
      return out;
    }
    return {
      start, turnBy, slash, open, read, run, example: '(1,0)/ (3,-3)/',
      parse(text) { const l = read(text); run(l); return write(l); },
      scramble(rand) {
        const list = [];
        let s = start();
        for (let n = 0; n < 13; n++) {
          const ok = [];
          for (let x = -5; x <= 6; x++) for (let y = -5; y <= 6; y++) if (x || y) { const t = turnBy(s, x, y); if (open(t.top) && open(t.bottom)) ok.push([x, y]); }
          const m = ok[(rand() * ok.length) | 0];
          list.push(m, '/'); s = slash(turnBy(s, m[0], m[1]));
        }
        return write(list);
      },
      draw(text) {
        const s = run(read(text)), a = 78, small = 2 * 52 * 0.366, big = 104 - small;
        const bar = poly([[a - 52, 164], [a - 52 + small, 164], [a - 52 + small, 182], [a - 52, 182]], C.F)
          + poly([[a - 52 + small, 164], [a - 52 + small + (s.flipped ? small : big), 164], [a - 52 + small + (s.flipped ? small : big), 182], [a - 52 + small, 182]], s.flipped ? C.B : C.F);
        return svg(320, 186, drawLayer(s.top, a, 78, 1) + drawLayer(s.bottom, 320 - a, 78, -1) + bar, 'Square-1 from above, from below, and the middle layer from the front');
      },
    };
  })();

  /* ---------- clock ---------- */
  const clock = (() => {
    const PINS = { UR: [1], DR: [3], DL: [2], UL: [0], U: [0, 1], R: [1, 3], D: [2, 3], L: [0, 2], ALL: [0, 1, 2, 3] }; // 0 UL, 1 UR, 2 DL, 3 DR
    const near = pin => { const r = pin >> 1, c = pin & 1; return [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]].map(([a, b]) => a * 3 + b); };
    const CORNER = [0, 2, 6, 8], BEHIND = [2, 0, 8, 6]; // the same corner dial, seen from the other side
    const ORDER = ['UR', 'DR', 'DL', 'UL', 'U', 'R', 'D', 'L', 'ALL', 'y2', 'U', 'R', 'D', 'L', 'ALL'];
    const re = /^(UR|DR|DL|UL|ALL|U|R|D|L)([0-6])([+-])$/;
    function run(text) {
      const sides = [new Array(9).fill(0), new Array(9).fill(0)];
      let up = 0;
      for (const m of text.split(/\s+/).filter(Boolean)) {
        if (m === 'y2') { up = 1 - up; continue; }
        const [, pins, n, sign] = re.exec(m), k = sign === '+' ? +n : -n;
        new Set(PINS[pins].flatMap(near)).forEach(d => { sides[up][d] += k; });
        PINS[pins].forEach(p => { sides[1 - up][BEHIND[p]] -= k; });
      }
      return { sides: sides.map(s => s.map(h => ((h % 12) + 12) % 12)), up };
    }
    return {
      run, near, CORNER, BEHIND, example: 'UR2+ DR3- ALL1+ y2 U4+',
      parse: text => tokens(text, t => t === 'y2' || re.test(t)),
      scramble: rand => ORDER.map(p => { if (p === 'y2') return p; const k = ((rand() * 12) | 0) - 5; return p + Math.abs(k) + (k < 0 ? '-' : '+'); }).join(' '),
      draw(text) {
        const { sides, up } = run(text);
        const one = (s, x0, bg, face, hand) => `<rect x="${x0}" y="1" width="150" height="150" rx="34" fill="${bg}"/>` + s.map((h, i) => {
          const cx = x0 + 30 + (i % 3) * 45, cy = 31 + ((i / 3) | 0) * 45, a = h * Math.PI / 6;
          return `<circle cx="${cx}" cy="${cy}" r="19" fill="${face}"/><line x1="${cx}" y1="${cy - 19}" x2="${cx}" y2="${cy - 14}" stroke="${hand}" stroke-width="2.5"/>`
            + `<line x1="${cx}" y1="${cy}" x2="${(cx + 13 * Math.sin(a)).toFixed(2)}" y2="${(cy - 13 * Math.cos(a)).toFixed(2)}" stroke="${hand}" stroke-width="3.5" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="2.5" fill="${hand}" stroke="none"/>`;
        }).join('') + [52.5, 97.5].flatMap(x => [53.5, 98.5].map(y => `<circle cx="${x0 + x}" cy="${y}" r="4" fill="${hand}"/>`)).join('');
        // left: the side facing you when you finish; right: the side you started on
        return svg(318, 152, one(sides[up], 1, '#12305c', '#f4f6f8', '#12305c') + one(sides[1 - up], 167, '#f4f6f8', '#12305c', '#f4f6f8'), 'Clock, the side facing you and the back');
      },
    };
  })();

  /* ---------- 3x3 family, drawn by the app's own 3D cube ---------- */
  const show3 = moves => moves.map(m => /^[urfdlb]/.test(m) ? m[0].toUpperCase() + 'w' + m.slice(1) : m).join(' ');
  const three = { is3: true, example: "R U2 F' D", parse: text => { const m = Cube.parse(text); if (!m.length) throw new Error('Type at least one move'); return show3(m); }, state: text => Cube.apply(Cube.solved(), Cube.parse(text)) };
  const any = (list, rand) => list[(rand() * list.length) | 0];
  // 24 equally likely ways to end up holding the cube
  const tilt = (w, rand) => [any(['', w + 'Rw', w + 'Rw2', w + "Rw'", w + 'Fw', w + "Fw'"], rand), any(['', w + 'Uw', w + 'Uw2', w + "Uw'"], rand)].filter(Boolean);
  const plain3 = rand => Cube.scramble(25, rand).join(' ');
  const blind3 = rand => [Cube.scramble(25, rand).join(' '), ...tilt('', rand)].join(' ');
  function fewest(rand) {
    let m;
    do m = Cube.scramble(20, rand); while ('FB'.includes(m[0][0]) || 'RL'.includes(m[19][0]));
    return ["R' U' F", ...m, "R' U' F"].join(' ');
  }
  const big = (N, count) => ({ ...nxn(N), scramble: rand => randomBig(N, count, rand) });
  const blindBig = (N, count) => ({ ...nxn(N), scramble: rand => [randomBig(N, count, rand), ...tilt('3', rand)].join(' ') });

  const EVENTS = [
    { id: '333', name: '3x3', group: 'Cubes', ...three, scramble: plain3, predict: true },
    { id: '222', name: '2x2', group: 'Cubes', ...cube2, scramble: rand => solver2().reach(solver2().pick(rand, 4), rand).join(' '), slow: solver2 },
    { id: '444', name: '4x4', group: 'Cubes', ...big(4, 45) },
    { id: '555', name: '5x5', group: 'Cubes', ...big(5, 60) },
    { id: '666', name: '6x6', group: 'Cubes', ...big(6, 80) },
    { id: '777', name: '7x7', group: 'Cubes', ...big(7, 100) },
    { id: '333oh', name: '3x3 one-handed', group: 'Cubes', ...three, scramble: plain3 },
    { id: 'clock', name: 'Clock', group: 'Other puzzles', ...clock },
    { id: 'minx', name: 'Megaminx', group: 'Other puzzles', ...mega },
    { id: 'pyram', name: 'Pyraminx', group: 'Other puzzles', ...pyra, slow: pyra.solver },
    { id: 'skewb', name: 'Skewb', group: 'Other puzzles', ...skewb, slow: skewb.solver },
    { id: 'sq1', name: 'Square-1', group: 'Other puzzles', ...sq1 },
    { id: '333bf', name: '3x3 blindfolded', group: 'Blindfolded and fewest moves', ...three, scramble: blind3, noInspection: true },
    { id: '444bf', name: '4x4 blindfolded', group: 'Blindfolded and fewest moves', ...blindBig(4, 45), noInspection: true },
    { id: '555bf', name: '5x5 blindfolded', group: 'Blindfolded and fewest moves', ...blindBig(5, 60), noInspection: true },
    { id: '333mbf', name: '3x3 multi-blind', group: 'Blindfolded and fewest moves', ...three, scramble: blind3, noInspection: true, multi: true },
    { id: '333fm', name: '3x3 fewest moves', group: 'Blindfolded and fewest moves', ...three, scramble: fewest, noInspection: true },
  ];
  const byId = Object.fromEntries(EVENTS.map(e => [e.id, e]));

  const api = { EVENTS, byId, solver2, pyra, skewb, mega, sq1, clock, nxn, permute, compose };
  if (node) module.exports = api; else root.Puzzles = api;
})(this);
