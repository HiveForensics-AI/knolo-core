import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
import {
  DEV_COUNT,
  HOLDOUT_COUNT,
  generateDevelopment,
  generateHoldout,
  generateNegative,
} from '../src/corpus.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('corpus generators reject non-function tokenizers, sparse/revoked/mutLen arrays, and exotic/inherited tokens', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const revoked = Proxy.revocable([], {});
    revoked.revoke();
    const sparse = new Array(10_000_000);
    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const xrRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );
    const strippedTokens = [
      Object.assign(Object.setPrototypeOf(new Error('e'), null), { term: 'a' }),
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), null),
        { term: 'a' }
      ),
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), {
        term: 'a',
      }),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        { term: 'a' }
      ),
      Object.assign(Object.setPrototypeOf(rejected, null), { term: 'a' }),
      Object.assign(xrRejected, { term: 'a' }),
      Object.create({ term: 'inherited' }),
    ];
    const throwingToken = {};
    Object.defineProperty(throwingToken, 'term', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    const makeMutLen = () => {
      let reads = 0;
      return new Proxy([], {
        get(target, prop, receiver) {
          if (prop === 'length') {
            reads += 1;
            return reads === 1 ? 0 : -0;
          }
          return Reflect.get(target, prop, receiver);
        },
      });
    };

    for (const fn of [generateDevelopment, generateHoldout, generateNegative]) {
      assert.throws(() => fn(null), TypeError);
      assert.throws(() => fn(() => 'bad'), TypeError);
      assert.throws(() => fn(() => [{ term: 42 }]), TypeError);
      assert.throws(() => fn(() => revoked.proxy), TypeError);
      const t0 = performance.now();
      assert.throws(() => fn(() => sparse), TypeError);
      assert.ok(performance.now() - t0 < 200);
      assert.throws(() => fn(() => makeMutLen()), TypeError);
      assert.throws(() => fn(() => [throwingToken]), TypeError);
      for (const badTok of strippedTokens) {
        assert.throws(() => fn(() => [badTok]), TypeError);
      }
    }
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('generateDevelopment, generateHoldout, and generateNegative succeed with token-boundary phrase checks', () => {
  const dev = generateDevelopment(tokenize);
  assert.equal(dev.length, DEV_COUNT);
  const holdout = generateHoldout(tokenize);
  assert.equal(holdout.length, HOLDOUT_COUNT);
  const neg = generateNegative(tokenize);
  assert.ok(Array.isArray(neg) && neg.length > 0);
});
