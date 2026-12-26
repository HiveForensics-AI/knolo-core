import assert from 'node:assert/strict';
import test from 'node:test';
import { CORTEX_ANSWER_STATUSES, CORTEX_MODES } from '../dist/cortex/index.js';

test('CORTEX_MODES and CORTEX_ANSWER_STATUSES are frozen against runtime validation bypass', () => {
  assert.equal(Object.isFrozen(CORTEX_MODES), true);
  assert.equal(Object.isFrozen(CORTEX_ANSWER_STATUSES), true);

  assert.throws(() => {
    CORTEX_MODES.push('forged_mode');
  }, TypeError);
  assert.throws(() => {
    CORTEX_ANSWER_STATUSES.push('FORGED_STATUS');
  }, TypeError);

  assert.equal(CORTEX_MODES.includes('forged_mode'), false);
  assert.equal(CORTEX_ANSWER_STATUSES.includes('FORGED_STATUS'), false);
});
