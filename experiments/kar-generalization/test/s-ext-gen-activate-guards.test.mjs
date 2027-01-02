import assert from 'node:assert/strict';
import test from 'node:test';
import { activate } from '../src/activate.mjs';

const simpleTokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('activate validates inputs, rejects invalid modes/inherited flags, and sorts deterministically by code unit', () => {
  assert.throws(() => activate(null, {}, simpleTokenize), TypeError);
  assert.throws(() => activate('q', {}, null), TypeError);
  assert.throws(() => activate('q', {}, simpleTokenize, null), TypeError);
  assert.throws(
    () => activate('q', {}, simpleTokenize, { mode: 'bogus' }),
    /Invalid activate mode/
  );
  assert.throws(
    () => activate('q', {}, simpleTokenize, { mode: Symbol('bad') }),
    /Invalid activate mode/
  );
  assert.throws(
    () => activate('q', {}, simpleTokenize, { paraphrases: 'yes' }),
    TypeError
  );

  const inheritedFlags = Object.create({ mode: 'action-only' });
  assert.throws(
    () => activate('q', {}, simpleTokenize, inheritedFlags),
    TypeError
  );

  const artifact = {
    claims: [
      null,
      {
        id: 'c2',
        relation: 'prohibits',
        entityAliases: ['room', 123],
        actionAliases: ['cancel'],
        evidenceIds: ['b-doc'],
      },
      {
        id: 'c1',
        relation: 'prohibits',
        entityAliases: ['room'],
        actionAliases: ['cancel'],
        evidenceIds: ['A-doc'],
      },
    ],
  };
  const out = activate('cancel room', artifact, simpleTokenize);
  assert.deepEqual(out.frontiers.opposition, ['A-doc', 'b-doc']);
});

test('activate rejects revoked Proxies, exotic flags/artifacts, sparse 10M arrays, -0 lengths, and throwing getters', async () => {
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
    const strippedUrlNull = Object.setPrototypeOf(
      new URL('https://example.com'),
      null
    );
    const strippedUrlObj = Object.setPrototypeOf(
      new URL('https://example.com'),
      Object.prototype
    );
    const strippedParams = Object.setPrototypeOf(
      new URLSearchParams('a=1'),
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
      strippedUrlNull,
      strippedUrlObj,
      strippedParams,
      revObj.proxy,
      [],
    ]) {
      assert.throws(() => activate('q', {}, simpleTokenize, bad), TypeError);
      assert.throws(() => activate('q', bad, simpleTokenize, {}), TypeError);
    }

    const hugeSparse = new Array(10_000_000);
    assert.throws(
      () => activate('q', { claims: hugeSparse }, simpleTokenize),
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
      () => activate('q', { claims: negZeroLen }, simpleTokenize),
      TypeError
    );

    const throwingFlags = {};
    Object.defineProperty(throwingFlags, 'mode', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(
      () => activate('q', {}, simpleTokenize, throwingFlags),
      TypeError
    );

    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
