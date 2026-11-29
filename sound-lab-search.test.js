const test = require('node:test');
const assert = require('node:assert/strict');
const { search } = require('./sound-lab-search.js');

const params = { temp: 250, inlet: 49, outlet: 49, core: 49, shell: 124,
  length: 520, wall: 1.5, open: 30, hole: 3, wool: 3, fill: 0.7,
  packingPeak: 14, qOn: true, qId: 22, qLength: 300, qQ: 8,
  hOn: true, hNeck: 22, hNeckLength: 210, hCavity: 127,
  hCavityLength: 300, hQ: 8 };
const model = (_bins, p) => {
  const cut = p.length / 100 + p.open / 20 + (p.qOn ? 2 : 0) + (p.hOn ? 1 : 0);
  return { output: 121.1 - cut, overallCut: cut,
    qF: 30000 / p.qLength, hF: 10000 / p.hNeckLength };
};
const input = { bins: [{ frequency: 100, energy: 1 }], params,
  reference: 121.1, goal: 110, count: 4, model };

test('seeded search repeats exactly and different seeds explore different geometry', async () => {
  const a = await search({ ...input, seed: 2027, trials: 120 });
  assert.deepEqual(a, await search({ ...input, seed: 2027, trials: 120 }));
  assert.notDeepEqual(a, await search({ ...input, seed: 2028, trials: 120 }));
});

test('every option has a packed muffler and at least one separate branch', async () => {
  const options = await search({ ...input, seed: 5, trials: 240 });
  assert.equal(options.length, 4);
  assert.ok(options.some(x => x.mode === 'quarter'));
  assert.ok(options.some(x => x.mode === 'helmholtz'));
  assert.ok(options.some(x => x.mode === 'both'));
  for (const item of options) {
    assert.ok(item.params.length >= 300 && item.params.shell >= 85);
    assert.ok(item.params.qOn || item.params.hOn);
    assert.ok(Number.isFinite(item.output));
  }
});

test('resonator bounds constrain every generated branch geometry', async () => {
  const limits = { qIdMin: 25, qIdMax: 25, qLengthMin: 400, qLengthMax: 400,
    hNeckMin: 12, hNeckMax: 12, hNeckLengthMin: 60, hNeckLengthMax: 60,
    hCavityMin: 100, hCavityMax: 100, hCavityLengthMin: 240, hCavityLengthMax: 240,
    hVolumeMax: 2 };
  const options = await search({ ...input, seed: 7, limits, trials: 240 });
  for (const item of options) {
    if (item.params.qOn) assert.equal(item.params.qLength, 400);
    if (item.params.qOn) assert.equal(item.params.qId, 25);
    if (item.params.hOn) assert.deepEqual([item.params.hNeck,item.params.hNeckLength,item.params.hCavity,item.params.hCavityLength],[12,60,100,240]);
    if (item.params.hOn) assert.ok(item.cavityLiters <= limits.hVolumeMax);
  }
});

test('progress reports monotonically improving modeled level and supports stopping', async () => {
  const updates=[];
  await search({ ...input, seed: 2, trials: 80, batchSize: 10, onProgress: value => updates.push(value) });
  assert.equal(updates.at(-1).evaluated, 80);
  for (let i=1;i<updates.length;i++) assert.ok(updates[i].bestOutput <= updates[i-1].bestOutput);
  const controller=new AbortController();
  await assert.rejects(search({ ...input, seed: 2, trials: 80, batchSize: 10, signal: controller.signal,
    onProgress: () => controller.abort() }), /Search stopped/);
});

test('rejects an unusable reference, seed, package limit, or reversed branch bounds', async () => {
  await assert.rejects(search({ ...input, reference: 0, seed: 1 }), /matching dBC/);
  await assert.rejects(search({ ...input, seed: 1.5 }), /whole number/);
  await assert.rejects(search({ ...input, params: { ...params, core: 190 }, seed: 1 }), /no room/);
  await assert.rejects(search({ ...input, limits: { qLengthMin: 800, qLengthMax: 200 }, seed: 1 }), /quarter-wave effective length/);
  await assert.rejects(search({ ...input, limits: { hVolumeMax: 0.01 }, seed: 1 }), /maximum cavity volume/);
});
