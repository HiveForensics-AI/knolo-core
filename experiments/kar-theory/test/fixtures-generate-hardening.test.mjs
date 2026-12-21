import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GENERATOR_VERSION,
  PER_SCENARIO,
  SCENARIOS,
  SEED,
  generateInstances,
  roughTokens,
} from '../fixtures/generate.mjs';

test('SCENARIOS is frozen and cannot be mutated to corrupt generateInstances', () => {
  assert.equal(Object.isFrozen(SCENARIOS), true);
  assert.throws(() => {
    SCENARIOS.push('Z');
  }, TypeError);
  assert.throws(() => {
    SCENARIOS[0] = 'Z';
  }, TypeError);
  assert.equal(SCENARIOS.length, 11);
});

test('roughTokens validates input type, rejects revoked Proxies/boxed Strings, and enforces length cap', () => {
  assert.deepEqual(roughTokens('Café customer-cancel 30 days!'), [
    'cafe',
    'customer-cancel',
    '30',
    'days',
  ]);
  assert.deepEqual(roughTokens('   '), []);

  for (const bad of [
    null,
    undefined,
    123,
    true,
    {},
    [],
    Symbol('x'),
    new String('abc'),
  ]) {
    assert.throws(() => roughTokens(bad), TypeError);
  }
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(() => roughTokens(revoked.proxy), TypeError);

  const oversized = 'a'.repeat(1_000_001);
  assert.throws(() => roughTokens(oversized), RangeError);
});

test('generateInstances is deterministic and immune to Object.prototype pollution', () => {
  const key = '__karTheoryFixtureProtoPollutionTest__';
  Object.defineProperty(Object.prototype, key, {
    value: () => {
      throw new Error('prototype polluted');
    },
    configurable: true,
    writable: true,
  });
  try {
    const first = generateInstances();
    const second = generateInstances();
    assert.equal(first.length, SCENARIOS.length * PER_SCENARIO);
    assert.equal(first.length, 220);
    assert.equal(first[0].seed, SEED);
    assert.equal(first[0].generator, GENERATOR_VERSION);
    assert.deepEqual(first, second);
  } finally {
    delete Object.prototype[key];
  }
});
