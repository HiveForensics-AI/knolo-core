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

test('KarError defensively clones dense validation issues and guards sparse or non-object error arguments', () => {
  const issues = [{ code: 'KAR_PLAN_INVALID', path: 'plan', message: 'bad' }];
  const err = new KarError('KAR_PLAN_INVALID', 'bad plan', issues);
  issues.push({ code: 'EXTRA', path: 'extra', message: 'mutated' });
  issues[0].message = 'tampered';
  assert.deepEqual(err.errors, [
    { code: 'KAR_PLAN_INVALID', path: 'plan', message: 'bad' },
  ]);

  const errNull = new KarError('KAR_PLAN_INVALID', 'bad plan', null);
  assert.deepEqual(errNull.errors, []);

  // Sparse arrays and non-object entries must not leave sparse holes or bogus empty objects
  const sparse = [];
  sparse[1] = { code: 'KAR_ANCHOR', path: 'anchor', message: 'missing' };
  const errSparse = new KarError('KAR_PLAN_INVALID', 'bad plan', sparse);
  assert.equal(errSparse.errors.length, 1);
  assert.equal(0 in errSparse.errors, true);
  assert.deepEqual(errSparse.errors, [
    { code: 'KAR_ANCHOR', path: 'anchor', message: 'missing' },
  ]);

  const errBadItems = new KarError('KAR_PLAN_INVALID', 'bad plan', [
    null,
    42,
    { code: 'OK', path: 'ok', message: 'kept' },
  ]);
  assert.deepEqual(errBadItems.errors, [
    { code: 'OK', path: 'ok', message: 'kept' },
  ]);
});
