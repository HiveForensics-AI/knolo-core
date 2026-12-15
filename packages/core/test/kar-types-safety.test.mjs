import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FRONTIERS,
  KarError,
  PROFILES,
} from '../dist/experimental/kar/types.js';

test('KAR FRONTIERS and PROFILES constants are frozen against runtime mutation', () => {
  assert.equal(Object.isFrozen(FRONTIERS), true);
  assert.equal(Object.isFrozen(PROFILES), true);

  assert.throws(() => {
    FRONTIERS.push('F_EVIL');
  }, TypeError);
  assert.throws(() => {
    PROFILES.push('forged-profile');
  }, TypeError);

  assert.deepEqual(FRONTIERS, ['F_S', 'F_O', 'F_Q', 'F_T', 'F_A']);
  assert.equal(PROFILES.includes('forged-profile'), false);
});

test('KarError defensively clones its errors list and guards non-array error arguments', () => {
  const issues = [{ code: 'KAR_PLAN_INVALID', path: 'plan', message: 'bad' }];
  const err = new KarError('KAR_PLAN_INVALID', 'bad plan', issues);
  issues.push({ code: 'EXTRA', path: 'extra', message: 'mutated' });
  assert.equal(err.errors.length, 1);

  const errNull = new KarError('KAR_PLAN_INVALID', 'bad plan', null);
  assert.deepEqual(errNull.errors, []);
});
