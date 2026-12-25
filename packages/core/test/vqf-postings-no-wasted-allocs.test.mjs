import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createLegacyLexicalPostingsReader,
  encodeLegacyLexicalPostings,
} from '../dist/compression/vqf1/lexical_postings.js';
import {
  createVqfLexicalPostingsReader,
  decodeVqfLexicalIndex,
  encodeVqfLexicalIndex,
} from '../dist/compression/vqf1/postings.js';
import { encodeString } from '../dist/compression/vqf1/table_utils.js';

function legacyStatsExpected(streams) {
  const v4PostingsBytes = encodeLegacyLexicalPostings(
    streams.map((s) => ({ termId: s.termId, documents: s.documents }))
  ).byteLength;
  const v4LexiconBytes = encodeString(
    JSON.stringify(streams.map((s) => [s.term, s.termId])),
    512 * 1024 * 1024
  ).length;
  return { v4PostingsBytes, v4LexiconBytes };
}

test('v4PostingsBytes and v4LexiconBytes match legacy encoder across empty, escaped, Unicode, and large-id terms', () => {
  // Empty index
  const emptyEncoded = encodeVqfLexicalIndex([]);
  assert.deepEqual(
    {
      v4PostingsBytes: emptyEncoded.statistics.v4PostingsBytes,
      v4LexiconBytes: emptyEncoded.statistics.v4LexiconBytes,
    },
    legacyStatsExpected([])
  );
  const emptyDecoded = decodeVqfLexicalIndex(emptyEncoded.bytes);
  assert.equal(emptyDecoded.statistics.v4PostingsBytes, 0);
  assert.equal(emptyDecoded.statistics.v4LexiconBytes, 2);

  // Rich Unicode + JSON escape characters + varied termId digit counts
  const streams = [
    {
      termId: 1,
      term: 'plain',
      documents: [
        { blockId: 0, positions: [0, 2, 5] },
        { blockId: 4, positions: [1] },
      ],
    },
    {
      termId: 9,
      term: 'quote"and\\slash',
      documents: [{ blockId: 1, positions: [0] }],
    },
    {
      termId: 10,
      term: 'ctrl:\b\f\n\r\t\u0000\u001f',
      documents: [{ blockId: 2, positions: [3, 7] }],
    },
    {
      termId: 999,
      term: 'café_λ_日本語',
      documents: [{ blockId: 0, positions: [4] }],
    },
    {
      termId: 1234567,
      term: 'rocket_🚀_pair',
      documents: [],
    },
    {
      termId: 0xffffffff,
      term: 'max_u32_id',
      documents: [{ blockId: 10, positions: [0, 1] }],
    },
  ];

  const expected = legacyStatsExpected(streams);
  const encoded = encodeVqfLexicalIndex(streams);
  assert.equal(encoded.statistics.v4PostingsBytes, expected.v4PostingsBytes);
  assert.equal(encoded.statistics.v4LexiconBytes, expected.v4LexiconBytes);

  const decoded = decodeVqfLexicalIndex(encoded.bytes);
  assert.equal(decoded.statistics.v4PostingsBytes, expected.v4PostingsBytes);
  assert.equal(decoded.statistics.v4LexiconBytes, expected.v4LexiconBytes);
});

test('range validation for v4PostingsBytes and maxBytes for v4LexiconBytes remain enforced', () => {
  assert.throws(
    () =>
      encodeVqfLexicalIndex([
        { termId: 0x1_0000_0000, term: 'overflow_term', documents: [] },
      ]),
    RangeError
  );
  assert.throws(
    () =>
      encodeVqfLexicalIndex([
        {
          termId: 1,
          term: 'overflow_block',
          documents: [{ blockId: 0xffffffff, positions: [0] }],
        },
      ]),
    RangeError
  );
  assert.throws(
    () =>
      encodeVqfLexicalIndex([
        {
          termId: 1,
          term: 'overflow_pos',
          documents: [{ blockId: 0, positions: [0xffffffff] }],
        },
      ]),
    RangeError
  );
  assert.throws(
    () =>
      encodeVqfLexicalIndex(
        [{ termId: 1, term: 'abcdefghij', documents: [] }],
        { limits: { maxBytes: 12 } }
      ),
    RangeError
  );
});

test('VqfLexicalPostingsReader.read fast path matches legacy reader, omits empty-position docs, and isolates returned arrays', () => {
  const streams = [
    {
      termId: 1,
      term: 'alpha',
      documents: [
        { blockId: 0, positions: [0, 3, 9] },
        { blockId: 2, positions: [] },
        { blockId: 5, positions: [1, 4] },
      ],
    },
    {
      termId: 2,
      term: 'beta',
      documents: [
        { blockId: 1, positions: [2] },
        { blockId: 3, positions: [0, 1, 2, 3] },
      ],
    },
  ];

  const encoded = encodeVqfLexicalIndex(streams, { phraseFactoring: false });
  const vqfReader = createVqfLexicalPostingsReader(encoded.bytes);
  const legacyReader = createLegacyLexicalPostingsReader(
    encodeLegacyLexicalPostings(
      streams.map((s) => ({
        termId: s.termId,
        documents: s.documents.filter((d) => d.positions.length > 0),
      }))
    )
  );

  // positions: true (default) — empty-position doc (blockId: 2) must be omitted
  const alphaRead = [...vqfReader.read(1)];
  assert.deepEqual(alphaRead, [...legacyReader.read(1)]);
  assert.equal(alphaRead.length, 2);
  assert.equal(vqfReader.stats().documentsVisited, 2);
  assert.equal(vqfReader.stats().positionsCopied, 5);

  // Mutating returned positions must not affect subsequent reads
  alphaRead[0].positions.push(999);
  const alphaReadAgain = [...vqfReader.read(1)];
  assert.deepEqual(alphaReadAgain[0].positions, [0, 3, 9]);

  // positions: false
  vqfReader.resetQueryStats();
  const betaNoPos = [...vqfReader.read(2, { positions: false })];
  assert.deepEqual(betaNoPos, [...legacyReader.read(2, { positions: false })]);
  assert.equal(vqfReader.stats().documentsVisited, 2);
  assert.equal(vqfReader.stats().positionsCopied, 0);
});

test('phrase-factored VQF index preserves exact statistics and read parity', () => {
  const streams = [
    { termId: 1, term: 'new', documents: [] },
    { termId: 2, term: 'york', documents: [] },
    { termId: 3, term: 'city', documents: [] },
    { termId: 4, term: 'solo', documents: [] },
  ];
  for (let d = 0; d < 20; d++) {
    streams[0].documents.push({ blockId: d, positions: [0, 10] });
    streams[1].documents.push({ blockId: d, positions: [1, 11] });
    streams[2].documents.push({ blockId: d, positions: [2, 12] });
    if (d % 2 === 0) streams[3].documents.push({ blockId: d, positions: [5] });
  }

  const expected = legacyStatsExpected(streams);
  const encoded = encodeVqfLexicalIndex(streams, {
    profile: 'max',
    phraseFactoring: true,
  });
  assert.equal(encoded.statistics.v4PostingsBytes, expected.v4PostingsBytes);
  assert.equal(encoded.statistics.v4LexiconBytes, expected.v4LexiconBytes);

  const decoded = decodeVqfLexicalIndex(encoded.bytes);
  assert.equal(decoded.statistics.v4PostingsBytes, expected.v4PostingsBytes);
  assert.equal(decoded.statistics.v4LexiconBytes, expected.v4LexiconBytes);

  const reader = createVqfLexicalPostingsReader(encoded.bytes);
  for (const stream of streams) {
    assert.deepEqual(
      [...reader.read(stream.termId)].map((p) => ({
        blockId: p.blockId,
        positions: p.positions,
      })),
      stream.documents
    );
  }
});
