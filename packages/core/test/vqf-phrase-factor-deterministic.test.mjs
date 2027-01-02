import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { encodeVqfLexicalIndex } from '../dist/compression/vqf1/postings.js';

test('VQF1 phrase factoring breaks ties deterministically without localeCompare', () => {
  const source = readFileSync(
    new URL('../src/compression/vqf1/phrase_factor.ts', import.meta.url),
    'utf8'
  );
  assert.equal(source.includes('.localeCompare('), false);

  const docs = (positions) =>
    Array.from({ length: 8 }, (_, blockId) => ({ blockId, positions }));

  const streams = [
    { termId: 1, term: 'alpha', documents: docs([0, 4]) },
    { termId: 2, term: 'beta', documents: docs([1, 5]) },
    { termId: 3, term: 'gamma', documents: docs([2, 6]) },
    { termId: 4, term: 'delta', documents: docs([3, 7]) },
  ];

  const options = {
    minPhraseLength: 2,
    maxPhraseLength: 4,
    minPhraseFrequency: 2,
    maxPhraseFanoutPerTerm: 6,
    minPhraseGainBytes: 1,
  };

  const first = encodeVqfLexicalIndex(streams, { phraseFactoring: options });
  const second = encodeVqfLexicalIndex(streams, {
    phraseFactoring: options,
  });

  assert.ok(first.statistics.phraseCount >= 1);
  assert.deepEqual(first.bytes, second.bytes);
  assert.deepEqual(first.statistics, second.statistics);
});
