import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MEMBER_KINDS,
  ROLES,
  ROLE_FOR_KIND,
} from '../dist/composition/constants.js';

test('ROLE_FOR_KIND is a frozen null-prototype dictionary without Object.prototype lookups', () => {
  assert.equal(Object.getPrototypeOf(ROLE_FOR_KIND), null);
  assert.equal(Object.isFrozen(ROLE_FOR_KIND), true);

  const protoKeys = new Set([
    ...Object.getOwnPropertyNames(Object.prototype),
    '__proto__',
  ]);
  for (const protoKey of protoKeys) {
    assert.equal(protoKey in ROLE_FOR_KIND, false);
    assert.equal(ROLE_FOR_KIND[protoKey], undefined);
  }
});

test('ROLE_FOR_KIND preserves all own member-kind mappings and rejects mutation', () => {
  assert.deepEqual(Object.keys(ROLE_FOR_KIND), [...MEMBER_KINDS]);
  for (const kind of MEMBER_KINDS) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(ROLE_FOR_KIND, kind),
      true
    );
    assert.equal(ROLES.includes(ROLE_FOR_KIND[kind]), true);
  }
  assert.throws(() => {
    ROLE_FOR_KIND['v5-image'] = 'nested';
  }, TypeError);
});
