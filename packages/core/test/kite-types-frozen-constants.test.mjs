import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KITE_BOUNDS,
  KITE_CONDITION_KINDS,
  KITE_VERDICTS,
  KITE_WORLD_LABELS,
  KiteError,
  resolveKiteBounds,
} from '../dist/kite/index.js';
import { KITE_CHANGE_KINDS } from '../dist/kite/types.js';
import { isKiteVerdict } from '../dist/kite/derivation.js';

test('KITE runtime bound caps and validation allowlists are frozen against mutation', () => {
  for (const constant of [
    KITE_BOUNDS,
    KITE_CONDITION_KINDS,
    KITE_VERDICTS,
    KITE_WORLD_LABELS,
    KITE_CHANGE_KINDS,
  ]) {
    assert.equal(Object.isFrozen(constant), true);
  }

  assert.throws(() => {
    KITE_BOUNDS.maxVariants = 999999;
  }, TypeError);
  assert.throws(() => {
    KITE_VERDICTS.push('FORGED_VERDICT');
  }, TypeError);
  assert.throws(() => {
    KITE_CONDITION_KINDS.push('forged');
  }, TypeError);
  assert.throws(() => {
    KITE_WORLD_LABELS.push('FORGED_LABEL');
  }, TypeError);
  assert.throws(() => {
    KITE_CHANGE_KINDS.push('forged');
  }, TypeError);

  assert.equal(isKiteVerdict('FORGED_VERDICT'), false);
  assert.throws(
    () => resolveKiteBounds({ maxVariants: 2049 }),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );
});
