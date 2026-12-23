import assert from 'node:assert/strict';
import test from 'node:test';
import {
  VQF_PHRASE_PROFILE_DEFAULTS,
  mergePhrasePositions,
  resolveVqfPhraseOptions,
} from '../dist/compression/vqf1/phrase_factor.js';

test('VQF_PHRASE_PROFILE_DEFAULTS is deep-frozen and immutable', () => {
  assert.equal(Object.isFrozen(VQF_PHRASE_PROFILE_DEFAULTS), true);
  assert.equal(Object.isFrozen(VQF_PHRASE_PROFILE_DEFAULTS.fast), true);
  assert.equal(Object.isFrozen(VQF_PHRASE_PROFILE_DEFAULTS.balanced), true);
  assert.equal(Object.isFrozen(VQF_PHRASE_PROFILE_DEFAULTS.max), true);
  assert.throws(() => {
    VQF_PHRASE_PROFILE_DEFAULTS.fast.minPhraseLength = 99;
  }, TypeError);
});

test('resolveVqfPhraseOptions rejects prototype profile keys, null/non-plain phraseFactoring, exotic options, and TOCTOU double-reads', () => {
  // Prototype keys on VQF_PHRASE_PROFILE_DEFAULTS must throw RangeError.
  for (const badProfile of [
    'toString',
    'constructor',
    '__proto__',
    'valueOf',
    123,
  ]) {
    assert.throws(
      () => resolveVqfPhraseOptions({ profile: badProfile }),
      RangeError
    );
  }

  // null and non-boolean/non-plain phraseFactoring must throw TypeError (not silently enable factoring!).
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.defineProperty(
    Object.setPrototypeOf(new Error('x'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return arguments;
  })();
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  for (const bad of [
    null,
    [],
    new Date(),
    strippedError,
    tagSpoofedError,
    argsObj,
    revoked.proxy,
    Object.create({ minPhraseLength: 3 }),
  ]) {
    assert.throws(() => resolveVqfPhraseOptions(bad), /plain object/i);
    assert.throws(
      () => resolveVqfPhraseOptions({ profile: 'fast', phraseFactoring: bad }),
      TypeError
    );
  }
  assert.throws(
    () =>
      resolveVqfPhraseOptions({ profile: 'fast', phraseFactoring: 'false' }),
    TypeError
  );
  assert.throws(
    () => resolveVqfPhraseOptions({ profile: 'fast', phraseFactoring: 0 }),
    TypeError
  );

  // Single-read getter on phraseFactoring must be evaluated exactly once.
  let reads = 0;
  const singleReadOpts = { profile: 'fast' };
  Object.defineProperty(singleReadOpts, 'phraseFactoring', {
    enumerable: true,
    get() {
      reads += 1;
      return { minPhraseLength: 3 };
    },
  });
  const resolved = resolveVqfPhraseOptions(singleReadOpts);
  assert.equal(reads, 1);
  assert.equal(resolved.enabled, true);
  assert.equal(resolved.parameters.minPhraseLength, 3);

  // Custom prototype whose parent is null must be rejected; true null-prototype override remains accepted.
  const nullProto = Object.assign(Object.create(null), { minPhraseLength: 99 });
  const inheritedOverride = Object.create(nullProto);
  assert.throws(
    () =>
      resolveVqfPhraseOptions({
        profile: 'fast',
        phraseFactoring: inheritedOverride,
      }),
    /plain object/i
  );
  const resolvedNullProto = resolveVqfPhraseOptions({
    profile: 'fast',
    phraseFactoring: Object.create(null),
  });
  assert.equal(resolvedNullProto.parameters.minPhraseLength, 2);
});

test('mergePhrasePositions rejects NaN, float, string, and -0 phrase indices and offsets', () => {
  const phrases = [
    {
      termIds: [1, 2],
      termOrdinals: [0, 1],
      documents: [{ blockId: 0, positions: [10] }],
    },
  ];

  for (const badOffset of [NaN, Infinity, -Infinity, 0.5, -0, -1, 2, '0']) {
    assert.throws(
      () =>
        mergePhrasePositions([], phrases, [
          { phraseIndex: 0, offsets: [badOffset] },
        ]),
      /offset is out of range/i,
      `expected rejection for offset=${String(badOffset)}`
    );
  }

  for (const badIdx of [NaN, 0.5, -0, -1, 1, '0']) {
    assert.throws(
      () =>
        mergePhrasePositions([], phrases, [
          { phraseIndex: badIdx, offsets: [0] },
        ]),
      /reference is out of range/i,
      `expected rejection for phraseIndex=${String(badIdx)}`
    );
  }

  assert.deepEqual(
    mergePhrasePositions([], phrases, [{ phraseIndex: 0, offsets: [1] }]),
    [{ blockId: 0, positions: [11] }]
  );
});
