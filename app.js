'use strict';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

/* ---------- 3D cube ---------- */
const CUBIE = 43;
let view = { x: -27, y: -36 }; // both cubes share one viewing angle
const cubes = [];
class CubeView {
  constructor(host) {
    this.host = host;
    this.root = host.appendChild(el('div', { className: 'cube' }));
    this.stickers = [];
    this.cubies = [];
    // CSS y points down, so vertical positions flip sign
    const turnTo = ['rotateX(90deg)', 'rotateY(90deg)', '', 'rotateX(-90deg)', 'rotateY(-90deg)', 'rotateY(180deg)'];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      if (!x && !y && !z) continue;
      const node = el('div', { className: 'cubie' });
      for (let f = 0; f < 6; f++) {
        const side = node.appendChild(el('div'));
        side.style.transform = `${turnTo[f]} translateZ(21px)`;
        const i = Cube.facelets.findIndex(q => q.face === f && q.pos.join() === [x, y, z].join());
        if (i >= 0) this.stickers[i] = side.appendChild(el('span'));
      }
      const home = `translate3d(${x * CUBIE}px,${-y * CUBIE}px,${z * CUBIE}px)`;
      this.cubies.push({ node, pos: [x, y, z], home });
      this.root.append(node);
    }
    cubes.push(this);
    this.look();
    let from = null;
    const stage = host.parentElement;
    stage.addEventListener('pointerdown', e => { from = { px: e.clientX, py: e.clientY, ...view }; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener('pointermove', e => {
      if (!from) return;
      view = { y: from.y + (e.clientX - from.px) * 0.6, x: Math.max(-90, Math.min(90, from.x - (e.clientY - from.py) * 0.6)) };
      cubes.forEach(c => c.look());
    });
    ['pointerup', 'pointercancel'].forEach(t => stage.addEventListener(t, () => { from = null; }));
    stage.addEventListener('dblclick', () => { view = { x: -27, y: -36 }; cubes.forEach(c => c.look()); });
  }
  look() { this.root.style.transform = `rotateX(${view.x}deg) rotateY(${view.y}deg)`; }
  // state plus an optional move that is `part` (0-1) of the way through
  draw(state, move, part) {
    if (state !== this.state) { this.stickers.forEach((s, i) => { s.className = 'c' + state[i]; }); this.state = state; }
    const m = move && Cube.MOVES[move];
    for (const c of this.cubies) {
      let t = c.home;
      if (m && m.layers.includes(c.pos[m.axis])) {
        const deg = m.angle * part * (m.axis === 1 ? 1 : -1); // CSS turns X and Z the other way round
        t = `rotate${'XYZ'[m.axis]}(${deg}deg) ${t}`;
      }
      if (t !== c.now) { c.node.style.transform = t; c.now = t; }
    }
  }
}
const net = [];
const NET_AT = [[0, 3], [3, 6], [3, 3], [6, 3], [3, 0], [3, 9]];
for (let i = 0; i < 54; i++) {
  const [r, c] = NET_AT[(i / 9) | 0], s = el('span');
  s.style.gridArea = `${r + ((i % 9) / 3 | 0) + 1} / ${c + i % 3 + 1}`;
  net.push($('net').appendChild(s));
}
const scrambleCube = new CubeView($('scramble-cube')), replayCube = new CubeView($('replay-cube'));

/* ---------- saved data ---------- */
const STORE = 'cube-timer-v1';
let data = { sessions: [{ name: 'Session 1', solves: [] }], current: 0, inspection: false };
function notice(text) { $('notice').textContent = text; $('notice').hidden = false; clearTimeout(notice.t); notice.t = setTimeout(() => { $('notice').hidden = true; }, 5000); }
try {
  const saved = JSON.parse(localStorage.getItem(STORE));
  if (saved && Array.isArray(saved.sessions) && saved.sessions[saved.current]) data = saved;
} catch (e) { notice('Your saved times could not be read.'); }
function save(quiet) { // quiet: these times just came from another device
  if (!quiet) dispatchEvent(new Event('saved'));
  try { localStorage.setItem(STORE, JSON.stringify(data)); }
  catch (e) { notice('This browser is not saving times. Export them before you close the page.'); }
}
const session = () => data.sessions[data.current];

/* ---------- times and averages ---------- */
function fmt(ms) {
  if (ms === Infinity) return 'DNF';
  if (ms == null) return '–';
  const cs = Math.floor(ms / 10 + 1e-6), min = Math.floor(cs / 6000), rest = (cs % 6000) / 100;
  return min ? `${min}:${rest.toFixed(2).padStart(5, '0')}` : rest.toFixed(2);
}
const result = s => s.penalty === 'dnf' ? Infinity : s.ms + (s.penalty === 2 ? 2000 : 0);
const label = s => s.penalty === 'dnf' ? `DNF (${fmt(s.ms)})` : fmt(result(s)) + (s.penalty === 2 ? '+' : '');
function averageAt(solves, end, n) { // trimmed average of the n solves up to and including `end`
  if (end + 1 < n) return null;
  const t = solves.slice(end + 1 - n, end + 1).map(result).sort((a, b) => a - b);
  const cut = n === 3 ? 0 : Math.ceil(n * 0.05);
  const mid = t.slice(cut, n - cut);
  return mid.reduce((a, b) => a + b, 0) / mid.length;
}
const bestOf = a => a.reduce((x, y) => y != null && (x == null || y < x) ? y : x, null);

/* ---------- puzzles and scrambles ---------- */
const puzzleOf = s => Puzzles.byId[s.puzzle] || Puzzles.byId['333']; // sessions saved before the picker existed are 3x3
const puzzle = () => puzzleOf(session());
const inspects = () => data.inspection && !puzzle().noInspection;
const decks = {}; // scramble history, one per puzzle: { list, at, look }
const deck = () => decks[puzzle().id] || (decks[puzzle().id] = { list: [], at: -1, look: 0 });
const scramble = () => deck().list[deck().at]; // text, or undefined while tables are being built
const multiCount = () => Math.min(60, Math.max(2, Math.round(data.multi) || 3));
const makeScramble = () => puzzle().multi
  ? Array.from({ length: multiCount() }, () => puzzle().scramble(Math.random)).join('\n') : puzzle().scramble(Math.random);

function showScramble() {
  const p = puzzle(), d = deck(), text = scramble(), box = $('scramble');
  const lines = text.split('\n');
  box.className = text.length > 420 ? 'longest' : text.length > 170 ? 'long' : '';
  if (p.multi) {
    d.look = Math.min(d.look, lines.length - 1);
    box.className = 'multi';
    box.replaceChildren(...lines.map((t, i) => {
      const b = el('button', { title: 'Show this cube', onclick: () => { d.look = i; b.blur(); showScramble(); } }, el('small', { textContent: i + 1 }), t);
      b.setAttribute('aria-pressed', i === d.look);
      return b;
    }));
  } else {
    // keep each move whole when a line wraps: "D--" must never split
    box.replaceChildren(...lines.map(t => el('p', {}, ...t.split(' ').flatMap((m, i) => i ? [' ', el('span', { textContent: m })] : [el('span', { textContent: m })]))));
    if (lines.length > 1) box.classList.add('rows');
  }
  $('scrambled-title').textContent = p.multi ? `Cube ${d.look + 1} of ${lines.length}` : p.is3 ? 'Scrambled cube' : `Scrambled ${p.name}`;
  $('picture3').hidden = !p.is3; $('picture').hidden = !!p.is3;
  if (p.is3) {
    const s = p.state(p.multi ? lines[d.look] : text);
    scrambleCube.draw(s);
    net.forEach((n, i) => { n.className = 'c' + s[i]; });
  } else $('picture').innerHTML = p.draw(text); // our own drawing code, from a scramble that passed the parser
  $('prev-scramble').disabled = d.at === 0;
}
function nextScramble() {
  const d = deck();
  if (++d.at === d.list.length) d.list.push(makeScramble());
  d.look = 0;
  showScramble();
}
function openPuzzle() { // called whenever the session, and so maybe the puzzle, changes
  const p = puzzle();
  $('puzzle').value = p.id;
  $('multi').hidden = !p.multi; $('multi-count').value = multiCount();
  $('predict-board').hidden = !p.predict;
  document.body.classList.toggle('one-board', !p.predict);
  $('inspection').disabled = !!p.noInspection;
  editing(false);
  if (scramble()) return showScramble();
  if (!p.slow) return nextScramble();
  // 2x2, Pyraminx and Skewb work out every position once, which takes a moment
  $('scramble').className = ''; $('scramble').textContent = 'Preparing scrambles…'; $('picture').innerHTML = '';
  setTimeout(() => { p.slow(); if (puzzle() === p && !scramble()) nextScramble(); }, 30);
}
{
  const groups = {};
  for (const p of Puzzles.EVENTS) (groups[p.group] = groups[p.group] || el('optgroup', { label: p.group })).append(new Option(p.name, p.id));
  $('puzzle').append(...Object.values(groups));
}
$('puzzle').onchange = e => {
  e.target.blur();
  switchTo(sessionFor(e.target.value));
};
$('multi-count').onchange = e => {
  data.multi = +e.target.value; data.multi = multiCount(); e.target.value = data.multi; e.target.blur(); save();
  const d = deck(); d.list.length = d.at; d.at--; nextScramble();
};
$('next-scramble').onclick = () => { if (scramble()) nextScramble(); };
$('prev-scramble').onclick = () => { const d = deck(); if (d.at > 0) { d.at--; d.look = 0; showScramble(); } };
function editing(on) {
  $('scramble-form').hidden = !on; $('scramble').hidden = on; $('scramble-error').textContent = '';
  if (on) { $('scramble-input').value = scramble().replace(/\n/g, puzzle().multi ? ' ; ' : ' '); $('scramble-input').select(); }
}
$('edit-scramble').onclick = () => { if (scramble()) editing(true); };
$('scramble-cancel').onclick = () => editing(false);
$('scramble-form').onsubmit = e => {
  e.preventDefault();
  const p = puzzle(), typed = $('scramble-input').value, d = deck();
  try {
    const text = p.multi ? typed.split(';').filter(t => t.trim()).map(p.parse).join('\n') || p.parse('') : p.parse(typed);
    d.list.splice(++d.at, 0, text); d.look = 0;
    editing(false); showScramble();
    document.activeElement.blur();
  } catch (err) { $('scramble-error').textContent = `${err.message}. Use moves like ${p.example}` + (p.multi ? ' with ; between cubes' : ''); }
};

/* ---------- sessions, each belonging to one puzzle ---------- */
const sessionsOf = id => data.sessions.map((s, i) => ({ s, i })).filter(o => puzzleOf(o.s).id === id);
function addSession(id) {
  const used = sessionsOf(id).map(o => +(/^Session (\d+)$/.exec(o.s.name) || [])[1] || 0);
  data.sessions.push({ name: 'Session ' + (Math.max(0, ...used) + 1), puzzle: id, solves: [] });
  return data.sessions.length - 1;
}
function sessionFor(id) { // the one used last, or a new one
  const mine = sessionsOf(id).sort((a, b) => (b.s.used || 0) - (a.s.used || 0));
  return mine.length ? mine[0].i : addSession(id);
}
function switchTo(i) {
  data.current = i; session().used = Date.now(); save();
  openPuzzle(); select(session().solves.at(-1) || null);
}

/* ---------- session panel ---------- */
let selected = null; // the solve object on show
function render() {
  const { solves } = session();
  $('session').replaceChildren(...sessionsOf(puzzle().id).map(({ s, i }) => new Option(s.name, i, false, i === data.current)));
  $('inspection').checked = data.inspection;
  const last = solves.length - 1;
  const row = (name, now, best) => el('tr', {}, el('th', { textContent: name, scope: 'row' }), el('td', { textContent: fmt(now) }), el('td', { textContent: fmt(best) }));
  const ao = n => solves.map((_, i) => averageAt(solves, i, n));
  const a5 = ao(5);
  const rows = [['Single', solves.map(result)], ['Mean of 3', ao(3)], ['Ao5', a5], ['Ao12', ao(12)], ['Ao100', ao(100)]];
  $('stats').replaceChildren(...rows.map(([n, v]) => row(n, last < 0 ? null : v[last], bestOf(v))));
  const good = solves.map(result).filter(isFinite);
  $('summary').textContent = solves.length
    ? `${good.length} of ${solves.length} solved, mean ${good.length ? fmt(good.reduce((a, b) => a + b, 0) / good.length) : '–'}` : '';
  $('solves').replaceChildren(...solves.map((s, i) => {
    const b = el('button', { onclick: () => select(s) }, el('span', { className: 'n', textContent: i + 1 }), el('span', { textContent: label(s) }),
      el('span', { className: 'ao', textContent: a5[i] == null ? '' : fmt(a5[i]), title: 'Average of 5' }));
    b.setAttribute('aria-current', s === selected);
    return el('li', {}, b);
  }).reverse());
  if (!solves.length) $('solves').append(el('li', { className: 'none', textContent: 'No solves yet.' }));
  $('delete-session').disabled = !solves.length && sessionsOf(puzzle().id).length === 1;
  $('export').disabled = !solves.length;
}
function showSolve() {
  $('penalties').hidden = !selected;
  if (mode === 'idle') { $('time').textContent = selected ? label(selected) : '0.00'; hint(); }
  document.querySelectorAll('[data-penalty]').forEach(b => b.setAttribute('aria-pressed', !!selected && b.dataset.penalty === String(selected.penalty)));
}
// The camera coach listens for these; the timer never waits on it
const tell = (what, extra) => dispatchEvent(new CustomEvent('solve', { detail: { what, ...extra } }));
function select(s) { selected = s; showSolve(); render(); loadPrediction(null); tell('select'); }
function addSolve(ms, penalty) {
  const s = { ms: Math.round(ms), penalty, scramble: scramble(), at: Date.now() };
  session().solves.push(s); save(); nextScramble(); select(s);
}
document.querySelectorAll('[data-penalty]').forEach(b => b.onclick = () => {
  selected.penalty = b.dataset.penalty === 'dnf' ? 'dnf' : +b.dataset.penalty;
  selected.edited = Date.now();
  save(); showSolve(); render(); describe();
});
$('delete-solve').onclick = () => {
  const { solves } = session();
  if (!confirm(`Delete this ${label(selected)} solve?`)) return;
  Merge.forget(data, [selected]);
  solves.splice(solves.indexOf(selected), 1); save(); select(solves[solves.length - 1] || null);
};
$('session').onchange = e => { e.target.blur(); switchTo(+e.target.value); };
$('new-session').onclick = () => {
  switchTo(addSession(puzzle().id));
};
$('delete-session').onclick = () => {
  if (!confirm(`Delete ${puzzle().name} ${session().name} and its ${session().solves.length} solves? This can't be undone.`)) return;
  const id = puzzle().id; // stay on the same puzzle
  Merge.forget(data, session().solves);
  data.sessions.splice(data.current, 1);
  switchTo(sessionFor(id));
};
$('inspection').onchange = e => { data.inspection = e.target.checked; e.target.blur(); save(); hint(); };
$('manual').onsubmit = e => {
  e.preventDefault();
  if (!scramble()) return;
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec($('manual-time').value.trim());
  const ms = m ? ((+m[1] || 0) * 60 + +m[2]) * 1000 : 0;
  if (ms < 10 || ms > 36e5) return notice('Type a time like 23.41 or 1:05.20.');
  $('manual-time').value = ''; $('manual-time').blur(); addSolve(ms, 0);
};
$('export').onclick = () => {
  const rows = session().solves.map((s, i) => [i + 1, puzzle().name, fmt(result(s)), (s.ms / 1000).toFixed(3), s.penalty === 2 ? '+2' : s.penalty === 'dnf' ? 'DNF' : '', `"${s.scramble}"`, new Date(s.at).toISOString()].join());
  const url = URL.createObjectURL(new Blob([['No,Puzzle,Result,Raw seconds,Penalty,Scramble,Date'].concat(rows).join('\r\n')], { type: 'text/csv' }));
  el('a', { href: url, download: `${puzzle().name} ${session().name}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/* ---------- timer ---------- */
const HOLD = 300;
let mode = 'idle'; // idle, holding, ready, running, stopped (waiting for key release)
let startAt = 0, holdTimer = 0, inspectAt = 0, armedInspect = false;
function setMode(m) {
  mode = m;
  document.body.classList.toggle('holding', m === 'holding');
  document.body.classList.toggle('ready', m === 'ready');
  document.body.classList.toggle('solving', m === 'running' || m === 'ready' || !!inspectAt);
}
// Keep a tablet's screen from sleeping in the middle of a long solve
let awake = null;
const stayAwake = async () => { try { const w = await navigator.wakeLock.request('screen'); if (mode === 'running') awake = w; else w.release(); } catch { /* not supported */ } };
const allowSleep = () => { if (awake) awake.release(); awake = null; };
addEventListener('solve', e => { if (e.detail.what === 'start') stayAwake(); else allowSleep(); });
addEventListener('contextmenu', e => { if (mode !== 'idle' || (touch && e.target.closest('#timer'))) e.preventDefault(); });
const touch = matchMedia('(pointer: coarse)').matches;
function hint() {
  $('hint').textContent = inspects() ? (touch ? 'Tap to start inspection' : 'Press space to start inspection')
    : (touch ? 'Hold, then let go to start' : 'Hold space, then let go to start');
}
function inspectPenalty(now) { const s = (now - inspectAt) / 1000; return s > 17 ? 'dnf' : s > 15 ? 2 : 0; }
function frame() {
  const now = performance.now();
  if (mode === 'running') $('time').textContent = fmt(now - startAt);
  else if (inspectAt) {
    const p = inspectPenalty(now);
    $('time').textContent = p === 'dnf' ? 'DNF' : p ? '+2' : Math.ceil(15 - (now - inspectAt) / 1000);
  } else return;
  requestAnimationFrame(frame);
}
function press(now) {
  if (mode === 'running') {
    const ms = now - startAt;
    setMode('stopped');
    addSolve(Math.max(ms, 10), press.penalty);
    tell('stop', { solve: selected });
    $('time').textContent = label(selected);
    return;
  }
  if (mode !== 'idle' || !scramble()) return;
  pause();
  tell('armed');
  if (inspects() && !inspectAt) { inspectAt = now; armedInspect = true; setMode('stopped'); requestAnimationFrame(frame); return; }
  setMode('holding');
  if (!inspectAt) $('time').textContent = '0.00';
  holdTimer = setTimeout(() => setMode('ready'), HOLD);
}
function release(now) {
  clearTimeout(holdTimer);
  if (mode === 'ready') {
    press.penalty = inspectAt ? inspectPenalty(now) : 0;
    inspectAt = 0; startAt = now; setMode('running'); tell('start', { at: now }); requestAnimationFrame(frame);
  } else if (mode === 'holding') { setMode('idle'); if (!inspectAt) { showSolve(); tell('cancel'); } }
  else if (mode === 'stopped') setMode('idle');
}
function cancel() { clearTimeout(holdTimer); inspectAt = 0; setMode('idle'); showSolve(); tell('cancel'); }

const typing = e => e.target.matches && e.target.matches('input:not([type=checkbox]):not([type=range]), select');
const onTimer = () => document.body.dataset.tab === 'timer' && !$('sync-box').open;
addEventListener('keydown', e => {
  if (!onTimer()) return;
  if (mode === 'running') { e.preventDefault(); if (!e.repeat) { press(performance.now()); press.key = e.code; } return; }
  if (e.code === 'Escape') { if (!$('scramble-form').hidden) editing(false); else if (inspectAt || mode !== 'idle') cancel(); return; }
  if (e.code !== 'Space' || typing(e)) return;
  e.preventDefault(); // space always means the timer, never a focused button (Enter still presses those)
  if (!e.repeat) { if (document.activeElement) document.activeElement.blur(); press.key = 'Space'; press(performance.now()); }
});
addEventListener('keyup', e => {
  if (!onTimer()) return;
  if (e.code === 'Space' && !typing(e)) e.preventDefault();
  if (e.code === press.key) { press.key = null; release(performance.now()); }
});
addEventListener('blur', () => { press.key = null; if (mode === 'holding' || mode === 'ready') cancel(); else if (mode === 'stopped') setMode('idle'); });
// Touch or mouse: the timer area starts it, anywhere stops it
addEventListener('pointerdown', e => {
  if (e.button) return;
  if (mode === 'running' || (e.target.closest('#timer') && !e.target.closest('button'))) { press.key = 'pointer'; press(performance.now()); }
});
addEventListener('pointerup', () => { if (press.key === 'pointer') { press.key = null; release(performance.now()); } });
addEventListener('pointercancel', () => { if (press.key === 'pointer') { press.key = null; mode === 'stopped' ? setMode('idle') : cancel(); } });

/* ---------- predicted solve ---------- */
let pred = null, now = 0, playing = false, lastFrame = 0, shownStep = null;
const isRotation = m => 'xyz'.includes(m[0]);
function loadPrediction(method) {
  pause();
  pred = null;
  $('predict').hidden = !selected; $('predict-empty').hidden = !!selected;
  if (!selected || !puzzle().predict) return;
  try { pred = Solver.predict(Cube.parse(selected.scramble), selected.ms / 1000, method); }
  catch (e) {
    console.error(e);
    $('predict').hidden = true; $('predict-empty').hidden = false;
    $('predict-empty').textContent = 'No prediction for this scramble.';
    return;
  }
  describe();
  $('methods').replaceChildren(...Object.entries(Solver.METHODS).map(([id, m]) => {
    const pct = Math.round(pred.chance[id] * 100);
    const bar = el('i'); bar.style.width = pct + '%';
    const b = el('button', { title: m.name, onclick: () => loadPrediction(id) }, el('b', { textContent: (pct || '<1') + '%' }), m.short, bar);
    b.setAttribute('aria-pressed', id === pred.method);
    return b;
  }));
  const timed = pred.phases.slice(1);
  $('track').replaceChildren(...timed.map(p => {
    const d = el('div', { className: 'g-' + p.group }), look = el('s'), len = p.end - p.start;
    d.style.width = len / pred.seconds * 100 + '%';
    look.style.width = p.pause / len * 100 + '%';
    d.append(look, el('u'));
    return d;
  }));
  $('scrub').min = 0; $('scrub').max = pred.seconds;
  let n = 0;
  $('phases').replaceChildren(...pred.phases.map((p, i) => {
    const moves = el('div', { className: 'm' }, ...p.moves.map(m => { const k = n++; return el('button', { textContent: m, onclick: () => { pause(); seek(pred.events[k].t1); } }); }));
    return el('li', { className: 'g-' + p.group }, el('div', {}, p.name, el('small', { textContent: p.detail })), moves,
      el('div', { className: 't', textContent: i ? (p.end - p.start).toFixed(2) : '' }));
  }));
  $('phases').scrollTop = 0;
  shownStep = null;
  seek(-pred.preroll);
}
function describe() {
  if (!pred) return;
  const skips = pred.skipped.length ? ` Lucky skip: ${pred.skipped.join(', ')}.` : '';
  $('verdict').textContent = (pred.implausible
    ? `${fmt(selected.ms)} would need ${pred.tps.toFixed(0)} turns a second, faster than anyone can turn, so don't take this one seriously.`
    : `${pred.methodName}, about ${pred.turns} turns at ${pred.tps.toFixed(1)} a second, with ${Math.round(pred.pauseShare * 100)}% of the time spent looking.${skips} A guess from your time and scramble, not a recording.`)
    + (selected.penalty === 'dnf' ? ' You marked this DNF; the replay assumes it got solved.' : '');
}
function seek(t) {
  now = Math.max(-pred.preroll, Math.min(pred.seconds, t));
  const ev = pred.events;
  let i = ev.findIndex(e => now < e.t1);
  if (i < 0) i = ev.length;
  const e = ev[i], active = e && now > e.t0;
  const part = active ? (now - e.t0) / (e.t1 - e.t0) : 0;
  replayCube.draw(pred.states[i], active ? e.move : null, part * part * (3 - 2 * part));
  $('replay-time').textContent = fmt(Math.max(0, now) * 1000);
  $('scrub').value = Math.max(0, now);
  const step = active ? i : i - 1; // highlight the turn happening now, or the last one finished
  if (step !== shownStep) {
    shownStep = step;
    $('replay-move').textContent = step >= 0 ? ev[step].move : '';
    $('phases').querySelectorAll('.m button').forEach((b, k) => b.classList.toggle('on', k === step));
    const phase = step >= 0 ? ev[step].phase : -1;
    [...$('phases').children].forEach((li, k) => {
      li.classList.toggle('now', k === phase);
      if (k === phase) {
        const box = $('phases');
        if (li.offsetTop < box.scrollTop || li.offsetTop + li.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = li.offsetTop - 40;
      }
    });
  }
  $('step-back').disabled = i === 0 && !active;
  $('step-forward').disabled = i >= ev.length;
}
function tick(ts) {
  if (!playing) return;
  const dt = Math.min(0.1, (ts - lastFrame) / 1000);
  lastFrame = ts;
  seek(now + dt * +$('speed').value);
  if (now >= pred.seconds) pause(); else requestAnimationFrame(tick);
}
function play() {
  if (now >= pred.seconds) seek(-pred.preroll);
  playing = true; $('play').textContent = 'Pause'; lastFrame = performance.now(); requestAnimationFrame(tick);
}
function pause() { playing = false; $('play').textContent = 'Play'; }
$('play').onclick = () => playing ? pause() : play();
$('scrub').oninput = e => { pause(); seek(+e.target.value); };
$('step-forward').onclick = () => { pause(); const e = pred.events.find(e => now < e.t1 - 1e-9); if (e) seek(e.t1); };
$('step-back').onclick = () => { pause(); const p = pred.events.filter(e => e.t1 < now - 1e-9).pop(); seek(p ? p.t1 : -pred.preroll); };
$('speed').onchange = e => e.target.blur();

/* ---------- go ---------- */
openPuzzle();
select(session().solves.at(-1) || null);
setTimeout(Solver.warmUp, 200); // build the solver tables before the first solve ends
