import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveVqfPhraseOptions } from '../dist/compression/vqf1/phrase_factor.js';

const FULL_OVERRIDES = {
  minPhraseLength: 2,
  maxPhraseLength: 8,
  minPhraseFrequency: 4,
  maxPhraseFanoutPerTerm: 6,
  minPhraseGainBytes: 16,
};

test('resolveVqfPhraseOptions rejects prototype-inherited and non-string profiles', () => {
  for (const profile of [
    'toString',
    'valueOf',
    'constructor',
    'hasOwnProperty',
    '__proto__',
    null,
    123,
    true,
    Symbol('fast'),
    {
      toString() {
        throw new Error('should not coerce profile');
      },
    },
  ]) {
    assert.throws(
      () => resolveVqfPhraseOptions({ profile }),
      (err) =>
        err instanceof RangeError &&
        /Unsupported VQF compression profile/.test(err.message)
    );
    assert.throws(
      () =>
        resolveVqfPhraseOptions({
          profile,
          phraseFactoring: FULL_OVERRIDES,
        }),
      (err) =>
        err instanceof RangeError &&
        /Unsupported VQF compression profile/.test(err.message)
    );
  }
});

test('resolveVqfPhraseOptions rejects null, exotic built-ins, and custom-prototype options', () => {
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const tagSpoofedError = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
  });
  const strippedMap = Object.setPrototypeOf(new Map(), null);
  const customProto = Object.setPrototypeOf({ profile: 'balanced' }, {});
  const { proxy: revokedProxy, revoke } = Proxy.revocable({}, {});
  revoke();

  const exoticCases = [
    null,
    'fast',
    123,
    [],
    new Date(),
    new Map(),
    new Set(),
    new RegExp('a'),
    new Error('boom'),
    strippedError,
    tagSpoofedError,
    strippedMap,
    customProto,
    revokedProxy,
    new Uint8Array(4),
  ];

  for (const bad of exoticCases) {
    assert.throws(() => resolveVqfPhraseOptions(bad), TypeError);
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
});

test('resolveVqfPhraseOptions snapshots getters once and accepts null-prototype records', () => {
  let factoringReads = 0;
  let lengthReads = 0;
  const overrides = {
    get minPhraseLength() {
      lengthReads += 1;
      if (lengthReads > 1) throw new Error('repeated minPhraseLength read');
      return 3;
    },
  };
  const opts = {
    get phraseFactoring() {
      factoringReads += 1;
      if (factoringReads > 1) {
        throw new Error('repeated phraseFactoring read');
      }
      return overrides;
    },
  };

  const resolved = resolveVqfPhraseOptions(opts);
  assert.equal(factoringReads, 1);
  assert.equal(lengthReads, 1);
  assert.equal(resolved.enabled, true);
  assert.equal(resolved.profile, 'fast');
  assert.equal(resolved.parameters.minPhraseLength, 3);

  const nullProtoOverrides = Object.assign(Object.create(null), {
    minPhraseLength: 4,
    maxPhraseLength: 10,
  });
  const nullProtoOpts = Object.assign(Object.create(null), {
    profile: 'balanced',
    phraseFactoring: nullProtoOverrides,
  });
  const fromNullProto = resolveVqfPhraseOptions(nullProtoOpts);
  assert.equal(fromNullProto.enabled, true);
  assert.equal(fromNullProto.profile, 'balanced');
  assert.equal(fromNullProto.parameters.minPhraseLength, 4);
  assert.equal(fromNullProto.parameters.maxPhraseLength, 10);
});
