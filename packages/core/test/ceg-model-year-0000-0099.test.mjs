import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLimits } from '../dist/experimental/kar/authoring/constants.js';
import { interpretCegSource, isRealDate } from '../dist/experimental/kar/authoring/model.js';

const DEFAULT_CEG_LIMITS = resolveLimits();

function makeSource(validFrom, validUntil) {
  return {
    format: 'ceg-source-1',
    concepts: {
      contract: { label: 'Enterprise contract' },
      cancel: { label: 'Cancellation' },
    },
    relations: [
      { from: 'contract', type: 'prohibits', to: 'cancel' },
    ],
    evidence: {
      clause: { source: 'contract.md', namespace: 'legal' },
    },
    bindings: [
      {
        evidence: 'clause',
        concept: 'contract',
        ...(validFrom !== undefined ? { validFrom } : {}),
        ...(validUntil !== undefined ? { validUntil } : {}),
      },
    ],
  };
}

test('isRealDate and interpretCegSource accept valid 0000-0099 dates including leap day 0000-02-29', () => {
  assert.equal(isRealDate('0000-01-01'), true);
  assert.equal(isRealDate('0000-02-29'), true);
  assert.equal(isRealDate('0026-02-28'), true);
  assert.equal(isRealDate('0099-12-31'), true);

  const resZero = interpretCegSource(makeSource('0000-01-01', '0000-02-29'), DEFAULT_CEG_LIMITS);
  assert.equal(resZero.ok, true);
  assert.equal(resZero.source.bindings[0].validFrom, '0000-01-01');
  assert.equal(resZero.source.bindings[0].validUntil, '0000-02-29');

  const resSpan = interpretCegSource(makeSource('0026-02-28', '0099-12-31'), DEFAULT_CEG_LIMITS);
  assert.equal(resSpan.ok, true);
  assert.equal(resSpan.source.bindings[0].validFrom, '0026-02-28');
  assert.equal(resSpan.source.bindings[0].validUntil, '0099-12-31');
});

test('isRealDate and interpretCegSource reject impossible dates in years 0000-0099', () => {
  for (const badDate of ['0000-02-30', '0001-02-29', '0026-02-29', '0000-00-01', '0000-01-00']) {
    assert.equal(isRealDate(badDate), false, `expected isRealDate(${badDate}) to be false`);
    const res = interpretCegSource(makeSource(badDate, undefined), DEFAULT_CEG_LIMITS);
    assert.equal(res.ok, false, `expected ${badDate} to fail`);
    assert.ok(
      res.diagnostics.some((d) => d.code === 'CEG_INVALID_VALIDITY'),
      `expected CEG_INVALID_VALIDITY for ${badDate}`,
    );
  }
});
