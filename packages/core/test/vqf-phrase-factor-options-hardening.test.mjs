import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveVqfPhraseOptions } from '../dist/compression/vqf1/phrase_factor.js';

test('resolveVqfPhraseOptions rejects prototype profile keys and non-plain options or phraseFactoring', () => {
  assert.throws(
    () => resolveVqfPhraseOptions({ profile: 'toString' }),
    RangeError
  );
  assert.throws(
    () => resolveVqfPhraseOptions({ profile: 'constructor' }),
    RangeError
  );
  assert.throws(() => resolveVqfPhraseOptions(null), TypeError);
  assert.throws(() => resolveVqfPhraseOptions([]), TypeError);
  assert.throws(
    () => resolveVqfPhraseOptions({ phraseFactoring: [] }),
    TypeError
  );
  assert.throws(
    () => resolveVqfPhraseOptions({ phraseFactoring: null }),
    TypeError
  );
  assert.throws(
    () => resolveVqfPhraseOptions({ phraseFactoring: 'yes' }),
    TypeError
  );
  const ok = resolveVqfPhraseOptions({
    profile: 'balanced',
    phraseFactoring: { minPhraseLength: 3 },
  });
  assert.equal(ok.enabled, true);
  assert.equal(ok.parameters.minPhraseLength, 3);
});
