import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AVAILABILITIES,
  INCLUSIONS,
  MEMBER_KINDS,
  OBJECT_KINDS,
  ROLE_FOR_KIND,
  ROLES,
  STATEMENTS,
} from '../dist/composition/constants.js';

test('composition validation tables are frozen so consumers cannot mutate shared validators', () => {
  for (const table of [
    MEMBER_KINDS,
    ROLES,
    ROLE_FOR_KIND,
    STATEMENTS,
    INCLUSIONS,
    AVAILABILITIES,
    OBJECT_KINDS,
  ]) {
    assert.equal(Object.isFrozen(table), true);
  }

  assert.throws(() => MEMBER_KINDS.push('evil'), TypeError);
  assert.throws(() => {
    ROLE_FOR_KIND.excerpt = 'evil';
  }, TypeError);
  assert.equal(MEMBER_KINDS.includes('evil'), false);
  assert.equal(ROLE_FOR_KIND.excerpt, 'excerpt');
});

test('composition constants keep their values', () => {
  assert.deepEqual([...STATEMENTS], ['mount', 'used', 'cited']);
  assert.equal(OBJECT_KINDS.includes('source'), true);
});
