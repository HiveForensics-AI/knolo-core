import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MEMBER_KINDS,
  ROLES,
  ROLE_FOR_KIND,
} from '../dist/composition/constants.js';

test('ROLE_FOR_KIND is a frozen null-prototype dictionary immune to Object.prototype lookups and pollution', () => {
  assert.equal(Object.getPrototypeOf(ROLE_FOR_KIND), null);
  assert.equal(Object.isFrozen(ROLE_FOR_KIND), true);

  for (const protoKey of [
    'toString',
    'constructor',
    'valueOf',
    'hasOwnProperty',
    '__proto__',
  ]) {
    assert.equal(protoKey in ROLE_FOR_KIND, false);
    assert.equal(ROLE_FOR_KIND[protoKey], undefined);
  }

  const pollutedKey = '__knolo_w15_proto_pollution_probe__';
  Object.defineProperty(Object.prototype, pollutedKey, {
    value: 'dependency',
    configurable: true,
    writable: true,
  });
  try {
    assert.equal(pollutedKey in ROLE_FOR_KIND, false);
    assert.equal(ROLE_FOR_KIND[pollutedKey], undefined);
  } finally {
    delete Object.prototype[pollutedKey];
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
