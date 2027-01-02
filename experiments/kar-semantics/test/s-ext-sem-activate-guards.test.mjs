import assert from 'node:assert/strict';
import test from 'node:test';
import { activate } from '../src/activate.mjs';
import { selfTestSemantics } from '../src/selftest.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('kar-semantics activate validates arguments, rejects non-boolean/inherited flags, sorts by code unit, and passes selfTestSemantics', async () => {
  await selfTestSemantics(tokenize);

  assert.throws(() => activate(null, {}, tokenize), TypeError);
  assert.throws(() => activate('q', {}, null), TypeError);
  assert.throws(() => activate('q', {}, tokenize, null), TypeError);
  assert.throws(
    () => activate('q', {}, tokenize, { aliases: 'yes' }),
    TypeError
  );
  assert.throws(
    () => activate('q', {}, tokenize, Object.create({ typed: false })),
    TypeError
  );

  const artifact = {
    claims: [
      null,
      { id: 'b-claim', aliases: ['cancel', 42], evidenceIds: ['b-doc'] },
      { id: 'A-claim', aliases: ['cancel'], evidenceIds: ['A-doc'] },
    ],
    edges: [
      null,
      { from: 'b-claim', to: 'concept:terminate', relation: 'prohibits' },
      { from: 'A-claim', to: 'concept:terminate', relation: 'prohibits' },
    ],
  };

  const out = activate('cancel', artifact, tokenize);
  assert.deepEqual(out.seeds, ['A-claim', 'b-claim']);
  assert.deepEqual(out.frontiers.opposition, ['A-doc', 'b-doc']);
});

test('kar-semantics activate rejects revoked Proxies, exotic flags/artifacts, sparse 10M arrays, -0 lengths, and throwing getters', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const revObj = Proxy.revocable({}, {});
    revObj.revoke();
    const revArr = Proxy.revocable([], {});
    revArr.revoke();
    const rejected = Promise.reject(new Error('nope'));
    rejected.catch(() => {});
    const strippedRej = Object.setPrototypeOf(rejected, null);
    const strippedErr = Object.setPrototypeOf(new Error('x'), null);
    const strippedWr = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedFr = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );

    for (const bad of [
      new Date(),
      new Map(),
      new Set(),
      strippedErr,
      strippedWr,
      strippedFr,
      strippedRej,
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      revObj.proxy,
      [],
    ]) {
      assert.throws(() => activate('q', {}, tokenize, bad), TypeError);
      assert.throws(() => activate('q', bad, tokenize, {}), TypeError);
    }

    const hugeSparse = new Array(10_000_000);
    assert.throws(
      () => activate('q', { claims: hugeSparse, edges: [] }, tokenize),
      TypeError
    );
    assert.throws(
      () => activate('q', { claims: [], edges: hugeSparse }, tokenize),
      TypeError
    );
    assert.throws(() => activate('q', {}, () => hugeSparse), TypeError);
    assert.throws(() => activate('q', {}, () => revArr.proxy), TypeError);

    const negZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => activate('q', { claims: negZeroLen, edges: [] }, tokenize),
      TypeError
    );

    const throwingFlags = {};
    Object.defineProperty(throwingFlags, 'aliases', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(() => activate('q', {}, tokenize, throwingFlags), TypeError);

    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
