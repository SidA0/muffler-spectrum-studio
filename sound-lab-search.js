/* Experimental, seeded geometry search. The supplied acoustic model remains the
   single source of attenuation estimates for both the editor and this search. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SoundLabSearch = api;
})(typeof window !== 'undefined' ? window : null, function () {
  const area = diameter => Math.PI * (diameter / 1000) ** 2 / 4;
  function random(seed) {
    let state = seed >>> 0;
    return () => {
      state += 0x6D2B79F5;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function search({ bins, params, reference, goal, seed, count = 4, maxLength = 1100, maxShell = 190, model, trials = 1200 }) {
    if (!Array.isArray(bins) || !bins.length || !(reference > 0 && reference < 180) || !(goal > 0 && goal < 180)) throw Error('Load a spectrum and enter a matching dBC reading and sound goal first.');
    if (!Number.isSafeInteger(seed) || seed < 0 || seed > 4294967295) throw Error('Seed must be a whole number from 0 to 4294967295.');
    if (!Number.isInteger(count) || count < 2 || count > 6) throw Error('Choose 2 to 6 options.');
    if (!(maxLength >= 300 && maxLength <= 1500) || !(maxShell >= 85 && maxShell <= 400)) throw Error('Search limits must be 300–1500 mm packed length and 85–400 mm shell ID.');
    if (Math.max(85, params.core + 2 * params.wall + 2 * params.wool + 12) > maxShell) throw Error('The current core and barrier leave no room within the search shell limit. Increase it or reduce the core.');
    const rnd = random(seed), between = (a, b) => a + rnd() * (b - a);
    const all = [], modes = ['both', 'quarter', 'helmholtz'];
    // The packed perforated muffler and the entered gas/flow assumptions are
    // present in every trial. Only package and side-branch geometry varies.
    for (let i = 0; i < trials; i++) {
      const mode = modes[i % modes.length], p = { ...params };
      p.length = Math.round(between(300, maxLength) / 10) * 10;
      p.shell = Math.round(between(Math.max(85, p.core + 2 * p.wall + 2 * p.wool + 12), maxShell));
      p.open = Math.round(between(15, 50));
      p.hole = Math.round(between(1.5, 6) * 10) / 10;
      p.fill = Math.round(between(0.55, 0.9) * 100) / 100;
      p.qOn = mode !== 'helmholtz';
      p.hOn = mode !== 'quarter';
      if (p.qOn) {
        p.qId = Math.round(between(12, 40));
        p.qLength = Math.round(between(100, 1500) / 5) * 5;
        p.qQ = Math.round(between(3, 16) * 2) / 2;
      }
      if (p.hOn) {
        p.hNeck = Math.round(between(8, 40));
        p.hNeckLength = Math.round(between(25, 450) / 5) * 5;
        p.hCavity = Math.round(between(65, 180));
        p.hCavityLength = Math.round(between(80, 550) / 5) * 5;
        p.hQ = Math.round(between(3, 16) * 2) / 2;
      }
      const m = model(bins, p);
      const cavityLiters = p.hOn ? area(p.hCavity) * p.hCavityLength : 0;
      // Penalize excess level strongly, then prefer a smaller package and
      // fewer branches among options that reach the goal.
      const gap = m.output - goal;
      const score = Math.max(0, gap) * 20 + Math.max(0, -gap) * 0.35
        + p.length / 500 + p.shell / 100 + cavityLiters * 0.35
        + (p.qOn ? p.qLength / 1000 + 0.4 : 0)
        + (p.hOn ? p.hNeckLength / 1000 + 0.4 : 0);
      all.push({ params: p, output: m.output, cut: m.overallCut, qHz: p.qOn ? m.qF : null,
        hHz: p.hOn ? m.hF : null, cavityLiters, mode, score });
    }
    all.sort((a, b) => a.score - b.score || a.output - b.output);
    const chosen = [];
    const distinct = a => chosen.every(b => {
      if (a.mode !== b.mode) return true;
      const length = Math.abs(a.params.length - b.params.length) / Math.max(a.params.length, b.params.length);
      const q = a.qHz && b.qHz ? Math.abs(a.qHz - b.qHz) / Math.max(a.qHz, b.qHz) : 0;
      const h = a.hHz && b.hHz ? Math.abs(a.hHz - b.hHz) / Math.max(a.hHz, b.hHz) : 0;
      return length > 0.12 || q > 0.18 || h > 0.18;
    });
    for (const mode of modes.slice(0, Math.min(count, modes.length))) {
      const candidate = all.find(item => item.mode === mode && distinct(item));
      if (candidate) chosen.push(candidate);
    }
    for (const candidate of all) {
      if (chosen.includes(candidate)) continue;
      if (distinct(candidate)) chosen.push(candidate);
      if (chosen.length === count) break;
    }
    chosen.sort((a, b) => a.score - b.score || a.output - b.output);
    return chosen.map((item, index) => ({ ...item, rank: index + 1, meetsGoal: item.output <= goal }));
  }
  return { random, search };
});
