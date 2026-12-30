import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HOLDOUT_COUNT,
  generateHoldout,
  generateNegative,
} from '../src/holdout.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('kar-semantics holdout generators validate tokenizer contract, reject exotics/URL/proxies/sparse/-0, and match exact holdout count', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const revArr = Proxy.revocable([], {});
    revArr.revoke();
    const hugeSparse = new Array(10_000_000);
    const negZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    const rejected = Promise.reject(new Error('nope'));
    rejected.catch(() => {});
    const strippedRej = Object.assign(Object.setPrototypeOf(rejected, null), {
      term: 'alpha',
    });
    const strippedErr = Object.assign(
      Object.setPrototypeOf(new Error('x'), null),
      { term: 'alpha' }
    );
    const strippedWr = Object.assign(
      Object.setPrototypeOf(new WeakRef({}), null),
      { term: 'alpha' }
    );
    const strippedFr = Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      { term: 'alpha' }
    );
    const strippedUrlNull = Object.assign(
      Object.setPrototypeOf(new URL('https://example.com'), null),
      { term: 'alpha' }
    );
    const strippedUrlObj = Object.assign(
      Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
      { term: 'alpha' }
    );
    const strippedParams = Object.assign(
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      { term: 'alpha' }
    );
    const exoticDate = Object.assign(new Date(), { term: 'alpha' });
    const inheritedTerm = Object.create({ term: 'alpha' });
    const throwingTerm = {};
    Object.defineProperty(throwingTerm, 'term', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });

    for (const fn of [generateHoldout, generateNegative]) {
      assert.throws(() => fn(null), TypeError);
      assert.throws(() => fn(() => 'not-array'), TypeError);
      assert.throws(() => fn(() => revArr.proxy), TypeError);
      assert.throws(() => fn(() => hugeSparse), TypeError);
      assert.throws(() => fn(() => negZeroLen), TypeError);
      assert.throws(() => fn(() => [{ term: 99 }]), TypeError);
      assert.throws(() => fn(() => [exoticDate]), TypeError);
      assert.throws(() => fn(() => [strippedErr]), TypeError);
      assert.throws(() => fn(() => [strippedWr]), TypeError);
      assert.throws(() => fn(() => [strippedFr]), TypeError);
      assert.throws(() => fn(() => [strippedRej]), TypeError);
      assert.throws(() => fn(() => [strippedUrlNull]), TypeError);
      assert.throws(() => fn(() => [strippedUrlObj]), TypeError);
      assert.throws(() => fn(() => [strippedParams]), TypeError);
      assert.throws(() => fn(() => [inheritedTerm]), TypeError);
      assert.throws(() => fn(() => [throwingTerm]), TypeError);
    }

    const holdout = generateHoldout(tokenize);
    assert.equal(holdout.length, HOLDOUT_COUNT);

    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
