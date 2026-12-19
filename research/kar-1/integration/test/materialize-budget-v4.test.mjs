import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { materializeScenario } from '../materialize.mjs';
import { SCENARIOS } from '../scenarios.mjs';

test('v4: wide relation records repeated across a dense array exhaust the shared budget fast', () => {
  const bigRel = {};
  for (let i = 0; i < 50_000; i += 1) bigRel['k' + i] = i;
  const base = SCENARIOS[0];
  const spec = { ...base, relations: new Array(50_000).fill(bigRel) };
  const started = performance.now();
  assert.throws(() => materializeScenario(spec), RangeError);
  assert.ok(performance.now() - started < 200, 'must fail fast');
});

test('v4: cross-realm plain floors object is accepted', () => {
  const base = SCENARIOS[0];
  const floors = vm.runInNewContext('({ F_O: 1 })');
  assert.doesNotThrow(() => materializeScenario({ ...base, floors }));
});
