import assert from 'node:assert/strict';
import test from 'node:test';
import { runRuleProducer } from '../dist/experimental/kar/authoring/rules.js';

test('runRuleProducer fails closed on null, non-plain, and exotic built-in inputs and limits', () => {
  for (const bad of [
    null,
    undefined,
    'bad',
    [],
    Object.setPrototypeOf(new Date(), Object.prototype),
    Object.setPrototypeOf(new Map(), Object.prototype),
    Object.create({ pack: {} }),
  ]) {
    const res = runRuleProducer(bad);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_PRODUCER_INPUT');
  }

  const exoticLimits = Object.setPrototypeOf(new Set(), Object.prototype);
  const badLim = runRuleProducer({ pack: {}, limits: exoticLimits });
  assert.equal(badLim.ok, false);
  assert.equal(badLim.diagnostics[0].code, 'CEG_PRODUCER_INPUT');
});
