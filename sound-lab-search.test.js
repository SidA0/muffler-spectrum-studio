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

test('seeded search repeats exactly and different seeds explore different geometry', () => {
  const a = search({ ...input, seed: 2027 });
  assert.deepEqual(a, search({ ...input, seed: 2027 }));
  assert.notDeepEqual(a, search({ ...input, seed: 2028 }));
});

test('every option has a packed muffler and at least one branch', () => {
  const options = search({ ...input, seed: 5 });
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

test('rejects an unusable reference, seed, or package limit', () => {
  assert.throws(() => search({ ...input, reference: 0, seed: 1 }), /matching dBC/);
  assert.throws(() => search({ ...input, seed: 1.5 }), /whole number/);
  assert.throws(() => search({ ...input, params: { ...params, core: 190 }, seed: 1 }), /no room/);
});
