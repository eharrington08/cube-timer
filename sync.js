'use strict';
/* Keeps times the same on every device, through one file in the user's own private GitHub repository.
   The timer never waits for this: without a connection everything still works and is sent later. */
(() => {
  const KEY = 'cube-timer-sync-v1', REPO = 'cube-timer-data', FILE = 'times.json', API = 'https://api.github.com';
  const box = $('sync-box');
  let link = null; // { token, repo }
  try { link = JSON.parse(localStorage.getItem(KEY)); } catch { /* connect again */ }
  let sha = null, shared = null; // what GitHub had when we last looked
  let busy = false, again = false, timer = 0, state = '', failed = false, doneAt = 0;

  const oops = (text, stop) => Object.assign(new Error(text), { plain: true, stop });
  async function call(path, token, opts = {}) {
    let r;
    try {
      r = await fetch(API + path, { ...opts, cache: 'no-store', signal: AbortSignal.timeout(25000), headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28', ...opts.headers } });
    } catch { throw oops('Can\'t reach GitHub. Your times are saved here and will sync later.'); }
    if (r.status === 401) throw oops('GitHub no longer accepts this device\'s key. Disconnect, then connect with a new one.', true);
    if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw oops('GitHub asked for a break. Your times will sync later.');
    if (r.status >= 500) throw oops('GitHub is having trouble. Your times will sync later.');
    return r;
  }

  const free = () => mode === 'idle' && !inspectAt;
  function take(copy) {
    const { added, removed, edited } = Merge.absorb(data, copy);
    if (!added && !removed && !edited) return;
    save(true);
    if (selected ? removed && !data.sessions.some(x => x.solves.includes(selected)) : session().solves.length) select(session().solves.at(-1) || null);
    else { render(); if (edited && selected) { showSolve(); describe(); tell('refresh'); } }
  }
  async function round() {
    const { token, repo } = link, base = `/repos/${repo}`;
    for (let tries = 0; tries < 6; tries++) {
      if (tries) await new Promise(r => setTimeout(r, 300 * tries + Math.random() * 500));
      const list = await call(`${base}/contents/`, token);
      if (!list.ok && list.status !== 404) throw oops('This key can\'t open your times. Make a new one, following the steps.', true);
      const files = list.ok ? await list.json() : [], file = files.find(f => f.name === FILE);
      if (file && file.sha !== sha) {
        const blob = await call(`${base}/git/blobs/${file.sha}`, token, { headers: { Accept: 'application/vnd.github.raw+json' } });
        if (!blob.ok) continue;
        const text = await blob.text(), copy = Merge.unpack(text);
        if (!link || link.token !== token) return;
        if (!free()) { again = true; return; } // never disturb a solve; the end of it syncs again
        take(copy); sha = file.sha; shared = text;
      } else if (!file) { sha = null; shared = null; }
      const mine = Merge.pack(data);
      if (mine === shared) return true;
      const ascii = mine.replace(/[\u0080-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
      const put = await call(`${base}/contents/${FILE}`, token, { method: 'PUT', body: JSON.stringify({ message: 'Sync times', content: btoa(ascii), ...(sha ? { sha } : {}) }) });
      if (put.ok) { sha = (await put.json()).content.sha; shared = mine; return true; }
      if (put.status !== 409 && put.status !== 422) throw oops('This key can read your times but not save them. Make a new one with Contents set to "Read and write".', true);
      // another device saved first: look again, merge, retry
    }
    throw oops('Another device kept saving at the same time. This will try again soon.');
  }
  async function sync() {
    clearTimeout(timer);
    if (!link) return;
    if (busy || !free()) { again = true; return; }
    busy = true; again = false; draw();
    try { if (await round()) { doneAt = Date.now(); state = ''; failed = false; } }
    catch (e) {
      if (!e.plain) console.error(e);
      state = e.plain || /shared times|newer version/.test(e.message) ? e.message : 'Syncing failed. Your times are safe on this device.';
      failed = e.stop ? 'stop' : 'later';
    }
    busy = false; draw();
    if (again && free()) later(1500);
  }
  function later(ms) { if (!link || failed === 'stop') return; clearTimeout(timer); timer = setTimeout(sync, ms); }

  addEventListener('saved', () => later(2500));
  addEventListener('solve', e => { if (again && (e.detail.what === 'stop' || e.detail.what === 'cancel')) later(1500); });
  addEventListener('online', () => later(500));
  document.addEventListener('visibilitychange', () => { later(document.hidden ? 0 : 300); });
  setInterval(() => { if (!document.hidden && !busy) later(0); }, 45000);

  /* ---------- the Sync window ---------- */
  function draw() {
    $('sync-open').textContent = !link ? 'Sync devices' : failed ? 'Sync problem' : busy && !doneAt ? 'Syncing…' : 'Synced';
    $('sync-setup').hidden = !!link; $('sync-on').hidden = !link;
    if (link) $('sync-state').textContent = state || (busy ? 'Syncing…' : doneAt ? `Up to date at ${new Date(doneAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'Waiting to sync.');
    $('sync-now').disabled = busy;
  }
  $('sync-open').onclick = e => { e.currentTarget.blur(); $('sync-error').textContent = ''; draw(); box.showModal(); };
  $('sync-close').onclick = () => box.close();
  $('sync-now').onclick = () => { failed = false; sync(); };
  $('sync-off').onclick = () => {
    if (!confirm('Stop syncing on this device? Its times stay here, and the shared copy stays on GitHub.')) return;
    link = null; sha = shared = null; state = ''; failed = false; doneAt = 0; clearTimeout(timer);
    localStorage.removeItem(KEY); draw();
  };
  $('sync-form').onsubmit = async e => {
    e.preventDefault();
    const token = $('sync-key').value.trim(), say = t => { $('sync-error').textContent = t; };
    if (!/^github_pat_\w+$/.test(token)) return say('That isn\'t the right kind of key. It should start with github_pat_.');
    $('sync-connect').disabled = true; say('Connecting…');
    try {
      const me = await call('/user', token).catch(err => { throw err.stop ? oops('GitHub didn\'t accept that key. Copy it again, or make a new one.') : err; });
      if (!me.ok) throw oops('GitHub didn\'t accept that key. Copy it again, or make a new one.');
      const repo = (await me.json()).login + '/' + REPO, r = await call(`/repos/${repo}`, token);
      if (!r.ok) throw oops(`This key can't see ${REPO}. Make a new one and pick that repository in step 2.`);
      if (!(await r.json()).private) throw oops(`${REPO} is public, so anyone could read your times. Make it private on GitHub first.`);
      link = { token, repo }; localStorage.setItem(KEY, JSON.stringify(link));
      $('sync-key').value = ''; say(''); failed = false; state = '';
      sync();
    } catch (err) { say(err.plain ? err.message : 'Could not connect.'); if (!err.plain) console.error(err); }
    $('sync-connect').disabled = false; draw();
  };
  draw(); later(0);
})();
