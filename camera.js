'use strict';
/* Camera coach: films a solve, measures when you were turning, and reviews it with you.
   It only listens to the timer's "solve" events, so nothing here can delay or break the timer. */
(() => {
  const board = $('camera-board'), live = $('cam-live'), video = $('cam-video');
  const W = 64, H = 48, BOX = 0.7; // motion is measured inside the middle 70% of the picture
  const lens = document.createElement('canvas'); lens.width = W; lens.height = H;
  const ctx = lens.getContext('2d', { willReadFrequently: true });
  let stream = null, starting = false, sampling = false;
  let take = null;  // being filmed: { recorder, chunks, filmAt, startAt, samples }
  let last = null;  // newest finished film, kept in memory only: { solve, url, offset, samples }
  let head = 0, stage = 0; // playhead in solve seconds, and which stage end is being marked

  /* ---------- camera on and off ---------- */
  const WHY = {
    NotAllowedError: 'The browser blocked the camera. Allow it for this page, then tick the box again.',
    NotFoundError: 'No camera was found on this device.',
    NotReadableError: 'Another app is using the camera. Close it, then try again.',
    OverconstrainedError: 'That camera is no longer available.',
  };
  async function turnOn(deviceId) {
    if (starting) return;
    starting = true;
    try {
      if (!navigator.mediaDevices || !window.MediaRecorder) throw Object.assign(new Error(), { plain: 'This browser can\'t record from a camera on this page.' });
      const next = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 }, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
      if (!$('camera').checked) { next.getTracks().forEach(t => t.stop()); return; } // unticked while the browser was asking
      release();
      stream = next;
      stream.getVideoTracks()[0].addEventListener('ended', () => { if (stream === next) { turnOff(); notice('The camera was disconnected.'); } });
      live.srcObject = stream;
      await live.play().catch(() => {});
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'), now = stream.getVideoTracks()[0].getSettings().deviceId;
      $('cam-pick').replaceChildren(...cams.map((d, i) => new Option(d.label || 'Camera ' + (i + 1), d.deviceId, false, d.deviceId === now)));
      $('cam-pick').hidden = cams.length < 2;
      if (!sampling) { sampling = true; nextPicture(); }
    } catch (e) {
      if (!stream) $('camera').checked = false;
      notice(e.plain || WHY[e.name] || 'The camera could not be started.');
    } finally { starting = false; draw(); }
  }
  function release() { drop(); stopSampling(); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; live.srcObject = null; }
  function turnOff() { release(); $('camera').checked = false; draw(); }
  $('camera').onchange = e => { e.target.blur(); if (e.target.checked) turnOn(); else turnOff(); };
  $('cam-pick').onchange = e => { e.target.blur(); turnOn(e.target.value); };

  /* ---------- filming ---------- */
  let before = null, frameAt = -1;
  let waiting = 0;
  const perPicture = !!live.requestVideoFrameCallback;
  const nextPicture = () => { waiting = perPicture ? live.requestVideoFrameCallback(sample) : requestAnimationFrame(sample); };
  const stopSampling = () => { if (perPicture) live.cancelVideoFrameCallback(waiting); else cancelAnimationFrame(waiting); sampling = false; };
  function sample() {
    if (!stream) { sampling = false; return; }
    nextPicture();
    if (!take) { before = null; return; }
    if (live.currentTime === frameAt || !live.videoWidth) return;
    frameAt = live.currentTime;
    const now = performance.now(), w = live.videoWidth * BOX, h = live.videoHeight * BOX;
    ctx.drawImage(live, (live.videoWidth - w) / 2, (live.videoHeight - h) / 2, w, h, 0, 0, W, H);
    const px = ctx.getImageData(0, 0, W, H).data, grey = new Uint8Array(W * H);
    let change = 0, light = 0;
    for (let i = 0; i < grey.length; i++) {
      const g = grey[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8;
      light += g;
      if (before) change += Math.abs(g - before[i]);
    }
    // The browser can hand over the same picture twice, which would look like stillness. Real pictures
    // always differ a little, so an identical one only counts once nothing new has come for a while.
    const prev = take.samples[take.samples.length - 1];
    if (before && !change && prev && now - prev.at < 100) return;
    if (before) take.samples.push({ at: now, m: change / grey.length, b: light / grey.length });
    before = grey;
  }
  function arm() {
    if (!stream || take || puzzle().noInspection) return;
    if (live.paused) live.play().catch(() => {}); // browsers may pause it while another tab is showing
    const types = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    if (/Apple/.test(navigator.vendor)) types.reverse(); // Safari plays its own mp4 more reliably
    const type = types.find(t => MediaRecorder.isTypeSupported(t));
    const t = take = { chunks: [], samples: [], filmAt: null, startAt: null };
    try {
      t.recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 2e6 });
      t.recorder.onstart = () => { t.filmAt = performance.now(); };
      t.recorder.ondataavailable = e => { if (e.data.size) t.chunks.push(e.data); };
      t.recorder.start();
    } catch (e) { console.error(e); t.recorder = null; } // still measure motion without a film
  }
  function drop() { const t = take; take = null; if (t && t.recorder && t.recorder.state !== 'inactive') { t.recorder.onstop = null; t.recorder.stop(); } }
  function finish(solve) {
    const t = take;
    if (!t || t.startAt == null) return drop();
    take = null;
    const samples = t.samples.map(s => ({ t: (s.at - t.startAt) / 1000, m: s.m, b: s.b }));
    if (last && last.url) URL.revokeObjectURL(last.url);
    const mine = last = { solve, samples, url: null, offset: 0 };
    measure(solve);
    draw();
    if (!t.recorder || t.recorder.state === 'inactive') { mine.failed = true; return draw(); }
    t.recorder.onstop = () => {
      if (last !== mine || !t.chunks.length || t.filmAt == null) return;
      mine.url = URL.createObjectURL(new Blob(t.chunks, { type: t.recorder.mimeType }));
      mine.offset = (t.startAt - t.filmAt) / 1000;
      mine.ext = t.recorder.mimeType.includes('mp4') ? 'mp4' : 'webm';
      draw();
    };
    setTimeout(() => { if (t.recorder.state !== 'inactive') t.recorder.stop(); }, 300);
  }

  /* ---------- results, stored with the solve (numbers only, never the film) ---------- */
  const staged = () => puzzle().id === '333' || puzzle().id === '333oh';
  const secs = s => s.ms / 1000;
  function measure(solve) {
    const old = solve.cam, a = Coach.analyse(last.samples, secs(solve), data.camSense == null ? 0.5 : data.camSense);
    const plan = old && old.plan || Coach.planFor(secs(solve));
    solve.cam = { ...a, plan, confirmed: !!(old && old.confirmed), marks: old && old.confirmed ? old.marks : Coach.guessMarks(plan, secs(solve), a.pauses) };
    solve.edited = Date.now(); save();
  }
  const film = () => last && last.solve === selected && last.url ? last : null;

  addEventListener('solve', e => {
    const { what, at, solve } = e.detail;
    if (what === 'armed') arm();
    else if (what === 'start' && take) take.startAt = at;
    else if (what === 'stop') finish(solve);
    else if (what === 'cancel') drop();
    else if (what === 'refresh') draw();
    else if (what === 'select') { head = 0; stage = 0; draw(); }
  });

  /* ---------- review ---------- */
  function draw() {
    const cam = selected && selected.cam, blind = puzzle().noInspection;
    $('camera').disabled = !!blind;
    board.hidden = blind || !(stream || cam);
    if (board.hidden) { video.pause(); return; }
    $('cam-setup').hidden = !stream;
    $('cam-review').hidden = !cam; $('cam-empty').hidden = !!cam;
    if (!cam) { video.pause(); return; }
    const f = film();
    if (f ? video.dataset.url !== f.url : video.dataset.url) loadFilm(f);
    $('cam-film').hidden = !f;
    $('cam-gone').hidden = !!f;
    $('cam-gone').textContent = last && last.solve === selected ? (last.failed ? 'The film could not be saved, but the measurements worked.' : 'Saving the film…') : 'Films are kept only until your next recorded solve. The measurements stay.';
    $('cam-bad').hidden = cam.ok; $('cam-good').hidden = !cam.ok;
    if (!cam.ok) { $('cam-bad').textContent = cam.why + ' No advice for this one.'; return; }
    const n = cam.pauses.length;
    $('cam-sum').textContent = `Stopped for ${cam.look.toFixed(1)}s of ${fmt(selected.ms)}, in ${n} ${n === 1 ? 'pause' : 'pauses'}.`;
    $('cam-sense').disabled = !(last && last.solve === selected);
    $('cam-sense').value = data.camSense == null ? 0.5 : data.camSense;
    drawStrip(cam); drawStages(cam); drawAdvice(cam); setHead(head);
  }
  const pc = t => (t / secs(selected) * 100).toFixed(2) + '%';
  function drawStrip(cam) {
    const bars = el('div', { className: 'cam-bars' }, ...cam.motion.map(m => { const b = el('i'); b.style.height = Math.max(3, m) + '%'; return b; }));
    const stops = cam.pauses.map(([a, b]) => { const s = el('div', { className: 'cam-stop', title: `Stopped for ${(b - a).toFixed(1)}s` }); s.style.left = pc(a); s.style.width = pc(b - a); return s; });
    const marks = staged() ? cam.marks.map((t, i) => { const m = el('div', { className: 'cam-mark' + (i === stage ? ' on' : '') }); m.style.left = pc(t); return m; }) : [];
    $('cam-strip').replaceChildren(bars, ...stops, ...marks, el('div', { id: 'cam-head' }));
    $('cam-strip').classList.toggle('guess', !cam.confirmed);
  }
  function drawStages(cam) {
    $('cam-stages').hidden = !staged();
    if (!staged()) return;
    const parts = Coach.splits(cam.plan, cam.marks, secs(selected), cam.pauses);
    stage = Math.min(stage, cam.marks.length - 1);
    $('cam-plan').value = cam.plan;
    $('cam-guess').textContent = cam.confirmed ? 'Stage times you confirmed:' : 'These stage ends are only guesses. Fix them, then confirm to get advice for each stage.';
    $('cam-parts').replaceChildren(...parts.map((p, i) => {
      const end = i < cam.marks.length;
      const b = el('button', { onclick: () => { if (end) stage = i; seek(end ? p.to : p.from); draw(); } }, el('span', { textContent: p.name }), el('b', { textContent: p.time.toFixed(1) + 's' }), el('small', { textContent: p.look >= 0.05 ? p.look.toFixed(1) + 's stopped' : 'no stops' }));
      b.className = 'g-' + p.group; b.setAttribute('aria-pressed', end && i === stage);
      return b;
    }));
    $('cam-set').textContent = `${parts[stage].name} ends here`;
    $('cam-skip').textContent = `No ${parts[stage].name}`;
    $('cam-confirm').hidden = cam.confirmed;
  }
  function drawAdvice(cam) {
    const tips = Coach.advise(cam, secs(selected), staged());
    $('cam-advice').replaceChildren(...tips.map(t => {
      const row = el('div', { className: 'row' }, el('button', { textContent: 'Show me', onclick: () => { seek(Math.max(0, t.at - 0.6)); if (film()) video.play(); } }));
      if (t.set) row.append(el('button', { textContent: t.link, onclick: () => openLearn(t.set) }));
      return el('li', {}, el('h3', { textContent: t.title }), el('p', { textContent: t.text }), t.lost ? row : '');
    }));
    const tr = staged() ? Coach.trend(session().solves) : null;
    $('cam-trend').hidden = !tr;
    if (tr) $('cam-trend').textContent = tr.text;
  }
  function edit(change) { change(selected.cam); selected.edited = Date.now(); save(); draw(); }
  $('cam-set').onclick = () => edit(c => { c.marks = Coach.setMark(c.marks, stage, head, secs(selected)); stage = Math.min(stage + 1, c.marks.length - 1); });
  $('cam-skip').onclick = () => edit(c => { c.marks = Coach.setMark(c.marks, stage, stage ? c.marks[stage - 1] : 0, secs(selected)); stage = Math.min(stage + 1, c.marks.length - 1); });
  $('cam-confirm').onclick = () => edit(c => { c.confirmed = true; });
  $('cam-plan').onchange = e => { e.target.blur(); stage = 0; edit(c => { c.plan = e.target.value; c.confirmed = false; c.marks = Coach.guessMarks(c.plan, secs(selected), c.pauses); }); };
  $('cam-sense').onchange = e => { e.target.blur(); data.camSense = +e.target.value; measure(selected); draw(); };

  /* ---------- film playback, in solve time ---------- */
  let filmReady = false;
  function loadFilm(f) {
    video.pause(); filmReady = false;
    if (!f) { delete video.dataset.url; video.removeAttribute('src'); video.load(); return; }
    video.dataset.url = f.url; video.src = f.url;
    $('cam-save').href = f.url; $('cam-save').download = `solve ${fmt(f.solve.ms).replace(':', '-')}.${f.ext}`;
    // Freshly recorded films don't know their own length until something seeks past the end
    video.onloadedmetadata = () => {
      const ready = () => { if (filmReady || video.dataset.url !== f.url) return; filmReady = true; video.ondurationchange = null; video.playbackRate = +$('cam-speed').value; seek(head); };
      if (isFinite(video.duration)) return ready();
      video.ondurationchange = () => { if (isFinite(video.duration)) ready(); };
      video.currentTime = 1e7;
      setTimeout(ready, 1500); // some browsers never report a length; seeking still works
    };
  }
  function setHead(t) {
    head = Math.max(0, Math.min(secs(selected), t));
    const h = $('cam-head'); if (h) h.style.left = pc(head);
    $('cam-time').textContent = fmt(head * 1000);
    $('cam-strip').setAttribute('aria-valuenow', head.toFixed(2)); $('cam-strip').setAttribute('aria-valuemax', secs(selected).toFixed(2));
  }
  function seek(t) { setHead(t); const f = film(); if (f && filmReady) video.currentTime = Math.max(0, head + f.offset); }
  function follow() {
    const f = film();
    if (!f || video.paused) return;
    setHead(video.currentTime - f.offset);
    if (head >= secs(selected)) video.pause(); else requestAnimationFrame(follow);
  }
  video.onplay = () => { $('cam-play').textContent = 'Pause'; requestAnimationFrame(follow); };
  video.onpause = () => { $('cam-play').textContent = 'Play'; };
  $('cam-play').onclick = () => { if (!video.paused) return video.pause(); if (head >= secs(selected) - 0.05) seek(0); video.play(); };
  $('cam-speed').onchange = e => { e.target.blur(); video.playbackRate = +e.target.value; };
  $('cam-back').onclick = () => { video.pause(); seek(head - 0.1); };
  $('cam-forward').onclick = () => { video.pause(); seek(head + 0.1); };
  const strip = $('cam-strip'), point = e => { const r = strip.getBoundingClientRect(); seek((e.clientX - r.left) / r.width * secs(selected)); };
  strip.onpointerdown = e => { video.pause(); strip.setPointerCapture(e.pointerId); point(e); };
  strip.onpointermove = e => { if (strip.hasPointerCapture(e.pointerId)) point(e); };
  strip.onkeydown = e => { const d = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key]; if (d) { e.preventDefault(); video.pause(); seek(head + d); } };
  draw();
})();
