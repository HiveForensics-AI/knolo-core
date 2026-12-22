import assert from 'node:assert/strict';
import test from 'node:test';
import { diversifyAndDedupe } from '../dist/quality/diversify.js';

test('diversifyAndDedupe filters NaN scores, enforces dedupe without fallback reversal, and normalizes options', () => {
  // Non-finite scores must not outrank finite scores or be returned.
  const withNaN = diversifyAndDedupe(
    [
      { blockId: 0, score: Number.NaN, text: 'alpha bravo charlie delta' },
      { blockId: 1, score: 10, text: 'echo foxtrot golf hotel' },
    ],
    { k: 2 }
  );
  assert.deepEqual(
    withNaN.map((h) => h.blockId),
    [1]
  );

  // Directional containment sim must not bypass dedupe via pool[0] fallback and reversed sim(x, pick).
  const directional = diversifyAndDedupe(
    [
      { blockId: 1, score: 10, text: 'alpha bravo charlie delta echo' },
      { blockId: 2, score: 9, text: 'alpha bravo' },
    ],
    {
      k: 2,
      simThreshold: 0.9,
      sim: (cand, kept) => (kept.text.includes(cand.text) ? 1.0 : 0.2),
    }
  );
  assert.deepEqual(
    directional.map((h) => h.blockId),
    [1]
  );

  // Fractional k must floor cleanly (k: 1.5 -> at most 1 result).
  const fractionalK = diversifyAndDedupe(
    [
      { blockId: 1, score: 10, text: 'one two three four five' },
      { blockId: 2, score: 9, text: 'six seven eight nine ten' },
    ],
    { k: 1.5 }
  );
  assert.equal(fractionalK.length, 1);

  // NaN simThreshold must fall back to default 0.92 instead of disabling dedupe.
  const dupText = 'identical clause text with enough words for five gram shingles';
  const nanThreshold = diversifyAndDedupe(
    [
      { blockId: 1, score: 10, text: dupText },
      { blockId: 2, score: 9, text: dupText },
    ],
    { k: 2, simThreshold: Number.NaN }
  );
  assert.equal(nanThreshold.length, 1);

  // simThreshold <= 0 must still keep the first hit when kept is empty.
  const zeroThreshold = diversifyAndDedupe(
    [{ blockId: 1, score: 10, text: 'alpha bravo charlie' }],
    { k: 1, simThreshold: 0 }
  );
  assert.equal(zeroThreshold.length, 1);
});
