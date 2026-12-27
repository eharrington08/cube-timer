/* Turns a recorded solve into advice. Input is how much the picture changed over time, so this
   knows when you were turning and when you stopped. It does not know which moves you made. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined';
  const typicalTps = node ? require('./solver.js').typicalTps : root.Solver.typicalTps;

  const sum = a => a.reduce((x, y) => x + y, 0);
  const at = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  const r2 = x => Math.round(x * 100) / 100;

  /* samples: [{ t, m, b }]  t = seconds since the timer started (negative while holding space),
     m = average change since the last frame (0-255), b = brightness (0-255) */
  function analyse(samples, seconds, sense = 0.5) {
    const run = samples.filter(s => s.t >= 0 && s.t <= seconds);
    const fail = why => ({ ok: false, why, pauses: [], look: 0, motion: [] });
    if (seconds < 3) return fail('That solve was too short to read.');
    if (run.length < seconds * 8) return fail('The camera sent too few pictures. Close other apps that use it, or add light.');
    const gap = run.reduce((g, s, i) => Math.max(g, s.t - (i ? run[i - 1].t : 0)), seconds - run[run.length - 1].t);
    if (gap > 1.5) return fail('The camera cut out during the solve.');
    if (sum(run.map(s => s.b)) / run.length < 28) return fail('The picture is too dark to see your hands.');

    // median of three kills single odd frames, then a short average smooths the rest
    const mid = run.map((s, i) => [run[Math.max(0, i - 1)].m, s.m, run[Math.min(run.length - 1, i + 1)].m].sort((a, b) => a - b)[1]);
    let lo = 0, hi = 0, total = 0;
    const smooth = run.map(s => {
      while (hi < run.length && run[hi].t <= s.t + 0.08) total += mid[hi++];
      while (run[lo].t < s.t - 0.08) total -= mid[lo++];
      return total / (hi - lo);
    });
    // The still level comes from the moment before the start, when both hands are off the cube
    const before = samples.filter(s => s.t < 0 && s.t > -0.6).map(s => s.m).sort((a, b) => a - b);
    const sorted = smooth.slice().sort((a, b) => a - b);
    const still = Math.min(at(sorted, 0.1), before.length > 3 ? at(before, 0.5) : Infinity), busy = at(sorted, 0.75);
    if (busy - still < 1) return fail('Hardly anything moved inside the frame. Point the camera at your hands.');
    const cut = still + (busy - still) * (0.08 + 0.34 * sense);

    const raw = [];
    smooth.forEach((m, i) => {
      if (m >= cut) return;
      const from = i ? (run[i - 1].t + run[i].t) / 2 : 0, to = i + 1 < run.length ? (run[i].t + run[i + 1].t) / 2 : seconds;
      const last = raw[raw.length - 1];
      if (last && from - last[1] < 0.1) last[1] = to; else raw.push([from, to]);
    });
    // reaching for the cube and slapping the timer aren't thinking time
    const pauses = raw.filter(([a, b]) => b - a >= 0.3 && a > 0.05 && b < seconds - 0.15).map(p => p.map(r2));
    const bins = Math.min(200, Math.max(40, Math.round(seconds * 8))), motion = new Array(bins).fill(0);
    smooth.forEach((m, i) => { const k = Math.min(bins - 1, Math.floor(run[i].t / seconds * bins)); motion[k] = Math.max(motion[k], Math.min(99, Math.round((m - still) / (busy - still) * 60))); });
    return { ok: true, pauses, look: r2(sum(pauses.map(([a, b]) => b - a))), motion: motion.map(m => Math.max(0, m)) };
  }

  /* ---------- stages. `share` is a rule of thumb for how a balanced solve divides up ---------- */
  const PLANS = {
    cfop: [['cross', 'Cross', 0.13], ['f2l', 'Pair 1', 0.13], ['f2l', 'Pair 2', 0.13], ['f2l', 'Pair 3', 0.13], ['f2l', 'Pair 4', 0.13], ['oll', 'OLL', 0.15], ['pll', 'PLL', 0.20]],
    four: [['cross', 'Cross', 0.13], ['f2l', 'First two layers', 0.50], ['oll', 'Yellow face', 0.17], ['pll', 'Last layer', 0.20]],
  };
  const stagesOf = plan => PLANS[plan].map(([group, name, share]) => ({ group, name, share }));
  const planFor = seconds => seconds > 60 ? 'four' : 'cfop';

  // A stage normally ends just before a pause, because the pause is spent finding the next thing
  function guessMarks(plan, seconds, pauses) {
    const marks = [];
    let share = 0;
    for (const s of stagesOf(plan).slice(0, -1)) {
      share += s.share;
      const want = share * seconds, from = marks.length ? marks[marks.length - 1] + 0.02 * seconds : 0;
      const near = pauses.map(p => p[0]).filter(t => t > from && Math.abs(t - want) < 0.07 * seconds).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
      marks.push(r2(near == null ? Math.max(want, from) : near));
    }
    return marks;
  }
  // Move one mark and push the others along so they stay in order
  function setMark(marks, i, t, seconds) {
    const v = r2(Math.max(0, Math.min(seconds, t)));
    return marks.map((m, k) => k === i ? v : k < i ? Math.min(m, v) : Math.max(m, v));
  }
  function splits(plan, marks, seconds, pauses) {
    return stagesOf(plan).map((s, i) => {
      const from = i ? marks[i - 1] : 0, to = i < marks.length ? marks[i] : seconds;
      const look = sum(pauses.map(([a, b]) => Math.max(0, Math.min(b, to) - Math.max(a, from))));
      return { ...s, from, to, time: to - from, look };
    });
  }

  /* ---------- advice ---------- */
  const TIP = {
    cross: { text: 'Use inspection to plan the whole cross, then do it without looking so your eyes can find the first pair.' },
    f2l: { text: 'Turn slower and look for the next pair while your hands finish this one.', set: 'f2l', link: 'Practise F2L pairs' },
    oll: { text: 'Drill OLL until you know the case at a glance.', set: 'oll', link: 'Practise OLL' },
    pll: { text: 'Drill PLL, and check two sides to name the case before you stop turning.', set: 'pll', link: 'Practise PLL' },
  };
  const s1 = x => x.toFixed(1) + 's';
  const usualLook = sec => Math.min(0.55, Math.max(0.06, 0.06 + 0.17 * Math.log(Math.max(sec, 5) / 5)));

  function advise(cam, seconds, staged) {
    if (!cam.ok) return [];
    const tips = [], share = cam.look / seconds, usual = usualLook(seconds), pauses = cam.pauses;
    const parts = staged && cam.confirmed ? splits(cam.plan, cam.marks, seconds, pauses) : null;
    const whole = Math.max(0.5, seconds * 0.04);

    if (parts) {
      const groups = {};
      for (const p of parts) { const g = groups[p.group] || (groups[p.group] = { time: 0, look: 0, share: 0, from: p.from, name: p.group === 'f2l' ? 'F2L' : p.name }); g.time += p.time; g.look += p.look; g.share += p.share; }
      for (const id in groups) {
        const g = groups[id], over = g.time - g.share * seconds;
        if (over > whole) tips.push({ lost: over, at: g.from, title: `${g.name} took ${s1(g.time)}, about ${s1(over)} more than in a balanced ${s1(seconds)} solve`, text: g.look > 0.4 * g.time ? `You were stopped for ${s1(g.look)} of it. ${TIP[id].text}` : 'You were turning for most of it, so work on a shorter solution or smoother fingers here.', ...pick(id) });
      }
    }
    const longest = pauses.slice().sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0];
    if (longest && longest[1] - longest[0] > Math.max(0.6, seconds * 0.035)) {
      const d = longest[1] - longest[0], mid = (longest[0] + longest[1]) / 2, p = parts && parts.find(x => mid >= x.from && mid <= x.to);
      const early = p && longest[0] - p.from < 0.35;
      const same = p ? tips.findIndex(t => t.group === p.group) : -1; // one tip per stage: keep whichever cost more
      if (same >= 0 && tips[same].lost < d) tips.splice(same, 1);
      if (!(p && tips.some(t => t.group === p.group))) tips.push({ lost: d - 0.3, at: longest[0], title: `Longest stop: ${s1(d)}` + (p ? (early ? ` before ${p.name}` : ` during ${p.name}`) : ` at ${s1(longest[0])}`),
        text: p ? TIP[p.group].text : 'Watch this moment and see what you were searching for. That is the thing to practise.', ...(p ? pick(p.group) : {}) });
    }
    if (share > usual + 0.08) tips.push({ lost: (share - usual) * seconds * 0.8, at: pauses[0][0], title: `You were stopped for ${Math.round(share * 100)}% of the solve, in ${pauses.length} ${pauses.length === 1 ? 'pause' : 'pauses'}`,
      text: `Around ${Math.round(usual * 100)}% is common at this speed. Try a few solves turning at half speed without ever stopping; it usually costs less time than it feels like.` });
    else if (seconds > 12 && share < usual - 0.1) tips.push({ lost: (usual - share) * seconds * 0.4, at: 0, title: `You hardly stopped: ${Math.round(share * 100)}% of the solve`,
      text: `Your looking ahead is good, so time will come from fewer or faster turns. Solvers at ${s1(seconds)} usually make about ${typicalTps(seconds).toFixed(1)} turns a second.` });
    tips.sort((a, b) => b.lost - a.lost);
    if (!tips.length) tips.push({ lost: 0, at: 0, title: 'Nothing stands out', text: 'Your time was spread evenly and no stop was long. Record a few more solves to see if a pattern shows up.' });
    return tips.slice(0, 3);
  }
  const pick = id => ({ group: id, set: TIP[id].set, link: TIP[id].link });

  // One solve is noisy; the same weakness over several is worth more
  function trend(solves) {
    const done = solves.filter(s => s.cam && s.cam.ok && s.cam.confirmed).slice(-8);
    if (done.length < 3) return null;
    const over = {};
    for (const s of done) for (const p of splits(s.cam.plan, s.cam.marks, s.ms / 1000, s.cam.pauses)) over[p.group] = (over[p.group] || 0) + (p.time / (s.ms / 1000) - p.share) / done.length;
    const worst = Object.keys(over).reduce((a, b) => over[b] > over[a] ? b : a);
    if (over[worst] < 0.03) return { group: null, count: done.length, text: `Your last ${done.length} recorded solves are well balanced.` };
    const name = { cross: 'the cross', f2l: 'F2L', oll: 'OLL', pll: 'PLL' }[worst];
    return { count: done.length, ...pick(worst), text: `Over your last ${done.length} recorded solves, ${name} is where you lose most: about ${Math.round(over[worst] * 100)}% more of each solve than a balanced one.` };
  }

  const api = { analyse, stagesOf, planFor, guessMarks, setMark, splits, advise, trend, PLANS };
  if (node) module.exports = api; else root.Coach = api;
})(this);
