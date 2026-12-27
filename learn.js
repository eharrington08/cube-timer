'use strict';
/* Learn tab. Wrapped so its names don't collide with app.js (classic scripts share one scope). */
(() => {
  const { STAGES } = Trainer;
  const SETS = { ll: 'OLL and PLL, in order', oll: 'OLL only', pll: 'PLL only', f2l: 'F2L pairs', pairs: 'Full F2L' };
  const STORE = 'cube-timer-learn-v1';
  let saved = { set: 'll', start: { ll: 'auto', f2l: 'auto' }, ll: Trainer.fresh(), f2l: Trainer.fresh(), pairTimes: [] };
  try { saved = Object.assign(saved, JSON.parse(localStorage.getItem(STORE))); } catch (e) { notice('Your learning progress could not be read.'); }
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch (e) { notice('This browser is not saving your progress.'); } };

  const path = () => saved.set === 'f2l' ? 'f2l' : 'll';
  const progress = () => saved[path()];
  const cube = new CubeView($('learn-cube'));
  let card = null, state = 'ready', startedAt = 0, seconds = null; // state: ready, solving, answered

  /* ---------- level, from the timer tab ---------- */
  function level() {
    const t = data.sessions.filter(s => puzzleOf(s).id === '333').flatMap(s => s.solves).filter(s => s.penalty !== 'dnf').sort((a, b) => b.at - a.at).slice(0, 12).map(s => s.ms / 1000).sort((a, b) => a - b);
    return t.length < 5 ? null : t[t.length >> 1];
  }
  const autoStage = () => Trainer.startStage(path(), level());
  const fits = s => !['oll', 'pll'].includes(saved.set) || s.cases.some(c => c.set === saved.set);
  const picked = () => saved.start[path()] !== 'auto' && fits(STAGES[path()][saved.start[path()]]);
  const stage = () => picked() ? +saved.start[path()] : autoStage();
  const list = () => Trainer.queue(path(), stage(), ['oll', 'pll'].includes(saved.set) ? saved.set : null);

  /* ---------- side panel ---------- */
  function drawPath() {
    $('learn-sets').replaceChildren(...Object.entries(SETS).map(([id, text]) => {
      const b = el('button', { textContent: text, onclick: () => { saved.set = id; save(); deal(); } });
      b.setAttribute('aria-pressed', id === saved.set);
      return b;
    }));
    const pairs = saved.set === 'pairs';
    $('path-panel').hidden = pairs; $('pairs-stats').hidden = !pairs;
    if (pairs) {
      const t = saved.pairTimes, last5 = t.slice(-5);
      $('pairs-stats').textContent = t.length
        ? `${t.length} timed. Best ${Math.min(...t).toFixed(2)}, last ${t.at(-1).toFixed(2)}` + (last5.length === 5 ? `, mean of last five ${(last5.reduce((a, b) => a + b) / 5).toFixed(2)}.` : '.')
        : 'Scramble, do the cross shown, then time yourself solving all four pairs.';
      return;
    }
    const sec = level(), auto = autoStage();
    $('learn-start').replaceChildren(new Option(fits(STAGES[path()][auto]) ? 'Auto: ' + STAGES[path()][auto].name : 'Auto', 'auto'),
      ...STAGES[path()].map((s, i) => fits(s) ? new Option(s.name, i) : '').filter(Boolean));
    $('learn-start').value = saved.start[path()];
    if ($('learn-start').selectedIndex < 0) $('learn-start').value = 'auto'; // a stage picked in the other set
    $('learn-why').textContent = picked() ? 'You picked this. Choose Auto to go by your solve times.'
      : sec == null ? 'Starting with the most useful cases. After five timed solves this adjusts to your speed.'
        : `Your recent solves are around ${sec.toFixed(0)}s, so new cases start here.`;
    const open = new Set([...$('stages').querySelectorAll('details[open]')].map(d => d.dataset.name));
    const current = card && card.case;
    $('stages').replaceChildren(...STAGES[path()].map(s => {
      const cases = s.cases.filter(c => !['oll', 'pll'].includes(saved.set) || c.set === saved.set);
      if (!cases.length) return '';
      const chips = cases.map(c => {
        const p = progress().cards[c.id];
        const b = el('button', { textContent: shortName(c), className: !p ? '' : Trainer.isLearned(progress(), c.id) ? 'learned' : 'learning', onclick: () => deal(c) });
        b.title = c.name + (p ? `, practised ${p.seen}×, missed ${p.missed}×` : ', not started');
        if (c === current) b.setAttribute('aria-current', 'true');
        return b;
      });
      const learned = cases.filter(c => Trainer.isLearned(progress(), c.id)).length;
      const d = el('details', { open: open.has(s.name) || cases.includes(current) },
        el('summary', {}, s.name, el('b', { textContent: `${learned} of ${cases.length}` })),
        el('p', { textContent: s.why[0].toUpperCase() + s.why.slice(1) + '.' }), el('div', { className: 'chips' }, ...chips));
      d.dataset.name = s.name;
      return el('li', {}, d);
    }).filter(Boolean));
  }
  const shortName = c => c.name.replace(' to yellow cross', '').replace(/ perm$/, '').replace(/^OLL (\d+) \((.+)\)$/, '$2').replace(/^OLL /, '');
  $('learn-start').onchange = e => { saved.start[path()] = e.target.value; e.target.blur(); save(); deal(); };

  /* ---------- cards ---------- */
  function deal(chosen) {
    stop();
    const pairs = saved.set === 'pairs';
    card = pairs ? Trainer.dealPairs() : Trainer.deal(chosen || Trainer.next(progress(), list()));
    state = 'ready'; seconds = null;
    $('setup').textContent = (pairs ? card.scramble : card.setup).join(' ');
    $('setup-title').textContent = pairs ? 'Scramble, then do the cross' : 'Scramble';
    $('setup-cross').hidden = !pairs;
    if (pairs) $('setup-cross').replaceChildren(el('span', { textContent: 'Cross' }), card.cross.join(' ') || 'already done');
    const view = pairs ? 'pll' : card.case.view;
    $('diagram').replaceChildren(...(['f2l'].includes(view) || pairs ? [] : [diagram(Trainer.mask(card.state, view))]));
    buildAnswer();
    drawPath();
    const isNew = !pairs && !progress().cards[card.case.id];
    if (isNew) reveal(); // first meeting: teach it straight away
    draw();
  }
  function draw() {
    const pairs = saved.set === 'pairs', shown = state === 'answered', isNew = !pairs && !progress().cards[card.case.id];
    $('learn-answer').hidden = !shown;
    $('learn-show').hidden = shown || state === 'solving';
    $('learn-go').textContent = (state === 'solving' ? 'Stop' : 'Start') + (matchMedia('(pointer: coarse)').matches ? '' : ' (space)');
    $('learn-go').hidden = shown && !isNew;
    $('learn-clock').textContent = seconds == null ? '0.00' : seconds.toFixed(2);
    $('learn-hint').textContent = state === 'solving' ? (pairs ? 'Solve all four pairs.' : 'Do the algorithm.')
      : shown ? (pairs ? 'Compare your pairs with these.' : isNew ? 'New case. Learn it here, then try it on your cube.' : 'Did you get it without looking?')
        : pairs ? 'Look for your first pair, then press start.' : { eo: 'Which algorithm makes the yellow cross?', oll: 'Which OLL is this?', pll: 'Which PLL is this?', f2l: 'How do you solve the front-right pair?' }[card.case.view];
    $('grades').hidden = pairs; $('pairs-next').hidden = !pairs;
  }
  function reveal() { state = 'answered'; draw(); }
  function go() {
    if (state === 'solving') {
      seconds = (performance.now() - startedAt) / 1000;
      if (saved.set === 'pairs') { saved.pairTimes = saved.pairTimes.concat(+seconds.toFixed(2)).slice(-500); save(); drawPath(); }
      reveal();
    } else if (!$('learn-go').hidden) { pausePlayer(); seek(0); state = 'solving'; startedAt = performance.now(); draw(); requestAnimationFrame(clock); }
  }
  function clock() {
    if (state !== 'solving') return;
    $('learn-clock').textContent = ((performance.now() - startedAt) / 1000).toFixed(2);
    requestAnimationFrame(clock);
  }
  function stop() { state = 'ready'; pausePlayer(); }
  function mark(good) {
    if (state !== 'answered' || saved.set === 'pairs') return;
    // "fast" depends on how quickly you normally turn
    const allowed = 1.5 + 1.6 * card.answer.length / Solver.typicalTps(level() || 45);
    Trainer.grade(progress(), card.case.id, good, seconds != null && seconds <= allowed);
    save(); deal();
  }
  $('learn-go').onclick = go;
  $('learn-show').onclick = reveal;
  $('grade-good').onclick = () => mark(true);
  $('grade-bad').onclick = () => mark(false);
  $('grade-known').onclick = () => { Trainer.markKnown(progress(), card.case.id); save(); deal(); };
  $('pairs-again').onclick = () => deal();

  /* Last layer from above, with the side stickers round the edge */
  function diagram(s) {
    const box = el('div', { className: 'diagram' });
    const put = (i, r, c) => { const n = el('span', { className: 'c' + s[i] }); n.style.gridArea = `${r} / ${c}`; box.append(n); };
    for (let i = 0; i < 9; i++) put(i, 2 + ((i / 3) | 0), 2 + i % 3);
    for (let i = 0; i < 3; i++) { put(47 - i, 1, 2 + i); put(11 - i, 2 + i, 5); put(18 + i, 5, 2 + i); put(36 + i, 2 + i, 1); }
    return box;
  }

  /* ---------- answer and its player ---------- */
  let states = [], chips = [], pos = 0, running = false, tickAt = 0;
  function buildAnswer() {
    const rows = [];
    if (saved.set === 'pairs') {
      $('case-name').textContent = 'One good way';
      $('case-note').textContent = `${card.turns} turns for four pairs. Yours can differ and still be good.`;
      card.phases.forEach((p, i) => rows.push([`Pair ${i + 1}`, p.moves]));
    } else {
      const c = card.case;
      $('case-name').textContent = c.name;
      $('case-note').textContent = c.note + (c.chance ? `. Comes up in about 1 in ${Math.round(1 / c.chance)} solves.` : '.');
      if (card.pre.length) rows.push(['Line it up', card.pre]);
      rows.push([rows.length ? 'Then' : '', c.alg]);
      if (card.post.length) rows.push(['Final turn', card.post]);
    }
    chips = [];
    $('case-moves').replaceChildren(...rows.map(([name, moves]) => el('div', {}, name ? el('small', { textContent: name }) : '', ...moves.map(m => {
      const k = chips.length + 1, b = el('button', { textContent: m, onclick: () => { pausePlayer(); seek(k); } });
      chips.push(b);
      return b;
    }))));
    // F2L pictures keep the grey mask; the others show the real cube so you can check your scramble
    const see = s => saved.set === 'f2l' ? Trainer.mask(s, 'f2l') : s;
    let s = card.state;
    states = [see(s)].concat(card.answer.map(m => see(s = Cube.apply(s, [m]))));
    seek(0);
  }
  function seek(p) { // p = turns done, fractions are mid-turn
    pos = Math.max(0, Math.min(card.answer.length, p));
    const i = Math.floor(pos), part = pos - i;
    cube.draw(states[i], part ? card.answer[i] : null, part * part * (3 - 2 * part));
    const on = part ? i : i - 1;
    chips.forEach((c, k) => c.classList.toggle('on', k === on));
    $('alg-back').disabled = pos === 0; $('alg-forward').disabled = pos >= card.answer.length;
  }
  function tick(ts) {
    if (!running) return;
    seek(pos + Math.min(0.1, Math.max(0, ts - tickAt) / 1000) * 2.2);
    tickAt = ts;
    if (pos >= card.answer.length) pausePlayer(); else requestAnimationFrame(tick);
  }
  function pausePlayer() { running = false; $('alg-play').textContent = 'Watch it'; }
  $('alg-play').onclick = () => {
    if (running) return pausePlayer();
    if (pos >= card.answer.length) seek(0);
    running = true; tickAt = performance.now(); $('alg-play').textContent = 'Pause'; requestAnimationFrame(tick);
  };
  $('alg-back').onclick = () => { pausePlayer(); seek(Math.ceil(pos) - 1); };
  $('alg-forward').onclick = () => { pausePlayer(); seek(Math.floor(pos) + 1); };

  /* ---------- keys and tabs ---------- */
  addEventListener('keydown', e => {
    if (document.body.dataset.tab !== 'learn' || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { if (document.activeElement) document.activeElement.blur(); go(); } }
    else if (!e.repeat && e.key === '1') mark(false);
    else if (!e.repeat && e.key === '2') mark(true);
  });
  addEventListener('keyup', e => { if (e.code === 'Space' && document.body.dataset.tab === 'learn' && !typing(e)) e.preventDefault(); });
  function show(tab) {
    cancel(); pause(); // drop any armed timer or inspection, and stop the replay
    document.body.dataset.tab = tab;
    document.querySelectorAll('[data-go]').forEach(b => b.dataset.go === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    if (tab === 'learn') { if (card) { stop(); drawPath(); draw(); } else deal(); if (saved.set !== 'pairs' && !progress().cards[card.case.id]) reveal(); }
    else if (card) stop();
    try { history.replaceState(null, '', tab === 'learn' ? '#learn' : location.pathname + location.search); } catch (e) { /* some browsers refuse this for local files */ }
  }
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { b.blur(); show(b.dataset.go); });
  window.openLearn = set => { saved.set = set; save(); show('learn'); deal(); }; // used by the camera coach
  if (location.hash === '#learn') show('learn');
})();
