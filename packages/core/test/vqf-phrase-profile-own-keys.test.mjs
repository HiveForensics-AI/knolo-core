import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveVqfPhraseOptions } from '../dist/compression/vqf1/phrase_factor.js';

test('resolveVqfPhraseOptions rejects Object.prototype profile keys and null phraseFactoring', () => {
  for (const profile of ['toString', 'constructor', 'valueOf', '__proto__']) {
    assert.throws(
      () =>
        resolveVqfPhraseOptions({
          profile,
          phraseFactoring: {
            minPhraseLength: 2,
            maxPhraseLength: 8,
            minPhraseFrequency: 4,
            maxPhraseFanoutPerTerm: 6,
            minPhraseGainBytes: 16,
          },
        }),
      /Unsupported VQF compression profile/
    );
  }

  for (const invalid of [null, [], 'yes', 1]) {
    assert.throws(
      () =>
        resolveVqfPhraseOptions({
          profile: 'fast',
          phraseFactoring: invalid,
        }),
      /Invalid VQF phrase factoring options/
    );
  }
});

test('resolveVqfPhraseOptions preserves fast, balanced, max, and explicit boolean/object options', () => {
  assert.equal(resolveVqfPhraseOptions().enabled, false);
  assert.equal(resolveVqfPhraseOptions({ profile: 'balanced' }).enabled, true);
  assert.equal(
    resolveVqfPhraseOptions({ profile: 'max', phraseFactoring: false }).enabled,
    false
  );
  const custom = resolveVqfPhraseOptions({
    profile: 'fast',
    phraseFactoring: { minPhraseLength: 3 },
  });
  assert.equal(custom.enabled, true);
  assert.equal(custom.parameters.minPhraseLength, 3);
});
