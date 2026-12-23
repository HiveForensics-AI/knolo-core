import assert from 'node:assert/strict';
import test from 'node:test';
import { diversifyAndDedupe } from '../dist/quality/diversify.js';

test('diversifyAndDedupe rejects exotic/non-plain options, inherited options, and invalid sim callbacks', () => {
  const hits = [
    { blockId: 1, score: 10, text: 'alpha beta gamma' },
    { blockId: 2, score: 9, text: 'delta epsilon zeta' },
  ];
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), { k: 2 });
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), { k: 2 }),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, { k: 2 });
  })();
  const revoked = Proxy.revocable({ k: 2 }, {});
  revoked.revoke();

  for (const badOpts of [
    null,
    undefined,
    [],
    new Date(),
    strippedError,
    tagSpoofedError,
    argsObj,
    revoked.proxy,
    Object.create({ k: 2 }),
  ]) {
    assert.throws(() => diversifyAndDedupe(hits, badOpts), /plain object/i);
  }

  assert.throws(() => diversifyAndDedupe(hits, { k: 2, sim: 'not-a-fn' }), TypeError);

  // Inherited k on a null-rooted prototype must be ignored (returns empty).
  const nullProto = Object.assign(Object.create(null), { k: 5 });
  assert.deepEqual(diversifyAndDedupe(hits, Object.create(nullProto)), []);
});

test('diversifyAndDedupe skips sparse prototype holes, non-finite scores, near-duplicate bypasses, and guards array mutation', () => {
  const localProto = Object.create(Array.prototype);
  localProto[1] = { blockId: 99, score: 100, text: 'leaked hole' };
  const sparseHits = Object.setPrototypeOf(
    [
      { blockId: 1, score: 5, text: 'unique alpha content here' },
      ,
      { blockId: 2, score: Number.NaN, text: 'nan score' },
      { blockId: 3, score: Number.POSITIVE_INFINITY, text: 'inf score' },
      { blockId: 4, score: 4.5, text: 'unique alpha content here' },
      { blockId: 5, score: 3, text: 'completely different topic text' },
    ],
    localProto
  );

  const kept = diversifyAndDedupe(sparseHits, { k: 5, simThreshold: 0.9 });
  assert.deepEqual(
    kept.map((h) => h.blockId),
    [1, 5]
  );

  // Non-finite or negative k returns [] cleanly.
  assert.deepEqual(diversifyAndDedupe([{ blockId: 1, score: 1, text: 'a' }], { k: -0 }), []);
  assert.deepEqual(diversifyAndDedupe([{ blockId: 1, score: 1, text: 'a' }], { k: Number.NaN }), []);

  // Mid-iteration hits array mutation throws TypeError.
  const mutHits = [
    { blockId: 1, score: 2, text: 'first' },
    { blockId: 2, score: 1, text: 'second' },
  ];
  Object.defineProperty(mutHits, 1, {
    enumerable: true,
    get() {
      mutHits.length = 1;
      return { blockId: 2, score: 1, text: 'second' };
    },
  });
  assert.throws(() => diversifyAndDedupe(mutHits, { k: 2 }), /mutated/i);
});
