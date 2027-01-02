import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createLegacyLexicalPostingsReader,
  encodeLegacyLexicalPostings,
  toOffsetLexicalPostings,
} from '../dist/compression/vqf1/lexical_postings.js';

test('offset postings starting with an empty document list round-trip without dropping subsequent terms', () => {
  const streams = [
    { termId: 1, documents: [] },
    { termId: 2, documents: [{ blockId: 0, positions: [0] }] },
  ];
  const encoded = encodeLegacyLexicalPostings(streams);
  assert.deepEqual([...encoded], [1, 0, 2, 1, 1, 0, 0]);

  const reader = createLegacyLexicalPostingsReader(encoded);
  assert.deepEqual([...reader.termIds()], [1, 2]);
  assert.deepEqual([...reader.read(1)], []);
  assert.deepEqual(
    [...reader.read(2)],
    [{ blockId: 0, positions: [0], termFrequency: 1 }]
  );
  assert.equal(toOffsetLexicalPostings(encoded), encoded);
});

test('offset postings with only empty document lists do not fail as truncated raw streams', () => {
  const single = encodeLegacyLexicalPostings([{ termId: 1, documents: [] }]);
  assert.deepEqual([...single], [1, 0]);
  const singleReader = createLegacyLexicalPostingsReader(single);
  assert.deepEqual([...singleReader.termIds()], [1]);
  assert.deepEqual([...singleReader.read(1)], []);
  assert.equal(toOffsetLexicalPostings(single), single);

  const pair = encodeLegacyLexicalPostings([
    { termId: 1, documents: [] },
    { termId: 2, documents: [] },
  ]);
  assert.deepEqual([...pair], [1, 0, 2, 0]);
  const pairReader = createLegacyLexicalPostingsReader(pair);
  assert.deepEqual([...pairReader.termIds()], [1, 2]);
  assert.deepEqual([...pairReader.read(1)], []);
  assert.deepEqual([...pairReader.read(2)], []);
  assert.equal(toOffsetLexicalPostings(pair), pair);
});

test('offset postings whose first document has empty positions round-trip cleanly', () => {
  const singleDoc = encodeLegacyLexicalPostings([
    { termId: 1, documents: [{ blockId: 0, positions: [] }] },
  ]);
  assert.deepEqual([...singleDoc], [1, 1, 0, 0]);
  const singleReader = createLegacyLexicalPostingsReader(singleDoc);
  assert.deepEqual([...singleReader.termIds()], [1]);
  assert.deepEqual(
    [...singleReader.read(1)],
    [{ blockId: 0, positions: [], termFrequency: 0 }]
  );
  assert.equal(toOffsetLexicalPostings(singleDoc), singleDoc);

  const twoDocs = encodeLegacyLexicalPostings([
    {
      termId: 1,
      documents: [
        { blockId: 0, positions: [] },
        { blockId: 1, positions: [0] },
      ],
    },
  ]);
  assert.deepEqual([...twoDocs], [1, 1, 0, 2, 1, 0, 0]);
  const twoReader = createLegacyLexicalPostingsReader(twoDocs);
  assert.deepEqual(
    [...twoReader.read(1)],
    [
      { blockId: 0, positions: [], termFrequency: 0 },
      { blockId: 1, positions: [0], termFrequency: 1 },
    ]
  );
  assert.equal(toOffsetLexicalPostings(twoDocs), twoDocs);
});

test('multi-term offset postings whose first document has empty positions round-trip when not byte-identical to raw V4', () => {
  const trailingEmpty = [
    { termId: 1, documents: [{ blockId: 0, positions: [] }] },
    { termId: 2, documents: [] },
  ];
  const trailingEncoded = encodeLegacyLexicalPostings(trailingEmpty);
  assert.deepEqual([...trailingEncoded], [1, 1, 0, 0, 2, 0]);
  const trailingReader = createLegacyLexicalPostingsReader(trailingEncoded);
  assert.deepEqual([...trailingReader.termIds()], [1, 2]);
  assert.deepEqual(
    [...trailingReader.read(1)],
    [{ blockId: 0, positions: [], termFrequency: 0 }]
  );
  assert.deepEqual([...trailingReader.read(2)], []);
  assert.equal(toOffsetLexicalPostings(trailingEncoded), trailingEncoded);

  const cases = [
    [
      { termId: 1, documents: [{ blockId: 0, positions: [] }] },
      { termId: 2, documents: [{ blockId: 0, positions: [0] }] },
    ],
    [
      { termId: 1, documents: [{ blockId: 0, positions: [] }] },
      { termId: 2, documents: [{ blockId: 1, positions: [0] }] },
    ],
    [
      { termId: 1, documents: [{ blockId: 0, positions: [] }] },
      { termId: 2, documents: [{ blockId: 0, positions: [0, 5] }] },
    ],
  ];
  for (const streams of cases) {
    const encoded = encodeLegacyLexicalPostings(streams);
    const reader = createLegacyLexicalPostingsReader(encoded);
    assert.deepEqual([...reader.termIds()], [1, 2]);
    assert.deepEqual(
      [...reader.read(1)],
      [{ blockId: 0, positions: [], termFrequency: 0 }]
    );
    const expected = streams[1].documents.map((doc) => ({
      blockId: doc.blockId,
      positions: doc.positions,
      termFrequency: doc.positions.length,
    }));
    assert.deepEqual([...reader.read(2)], expected);
    assert.equal(toOffsetLexicalPostings(encoded), encoded);
  }
});

test('offset encodings that are byte-identical to valid raw V4 streams keep the legacy reading', () => {
  // [1, 1, 0, 2, 0, 0] matches term 1: [{ blockId: 0, positions: [0, 2] }]
  const sameTerm = Uint32Array.from([1, 1, 0, 2, 0, 0]);
  const sameReader = createLegacyLexicalPostingsReader(sameTerm);
  assert.deepEqual(
    [...sameReader.read(1)],
    [{ blockId: 0, positions: [0, 2], termFrequency: 2 }]
  );

  // [1, 1, 0, 0, 2, 6, 11, 0, 0] matches term 1: [{ b: 0, p: [0] }, { b: 1, p: [6, 11] }]
  const multiTerm = Uint32Array.from([1, 1, 0, 0, 2, 6, 11, 0, 0]);
  const multiReader = createLegacyLexicalPostingsReader(multiTerm);
  assert.deepEqual([...multiReader.termIds()], [1]);
  assert.deepEqual(
    [...multiReader.read(1)],
    [
      { blockId: 0, positions: [0], termFrequency: 1 },
      { blockId: 1, positions: [6, 11], termFrequency: 2 },
    ]
  );
});

test('truncated legacy v3 and pre-v3 streams are rejected instead of parsed as padded offset streams', () => {
  const truncated = [
    Uint32Array.from([1, 0, 0]),
    Uint32Array.from([1, 0, 0, 0]),
    Uint32Array.from([0, 1, 0, 0]),
    Uint32Array.from([0, 1, 0, 0, 0]),
    Uint32Array.from([0, 0, 1, 0, 0, 0]),
    Uint32Array.from([1, 1, 0, 0, 0, 2, 2, 0, 0]),
    Uint32Array.from([1, 1, 0, 0, 2, 0, 0]),
    Uint32Array.from([1, 0, 0, 0, 0, 2, 1, 0, 0]),
    Uint32Array.from([1, 0, 0, 0, 0, 2, 0, 0]),
    Uint32Array.from([1, 0, 0, 2, 0]),
  ];
  for (const stream of truncated) {
    assert.throws(
      () => createLegacyLexicalPostingsReader(stream),
      /Truncated V4 postings\./
    );
  }

  for (const stream of [
    Uint32Array.from([1, 0, 0, 0]),
    Uint32Array.from([1, 0, 0, 0, 3, 1, 0, 0, 2, 3, 0, 0]),
  ]) {
    assert.throws(
      () =>
        createLegacyLexicalPostingsReader(stream, {
          offsetBlockIds: false,
        }),
      /Truncated V4 postings\./
    );
  }

  // Matches raw pre-v3 reading (single doc blockId 0 with positions [0, 2, 1])
  // rather than misreading encodedBid=0 as an offset doc with empty positions.
  const rawPreV3 = createLegacyLexicalPostingsReader(
    Uint32Array.from([1, 0, 0, 2, 1, 0, 0]),
    { offsetBlockIds: false }
  );
  assert.deepEqual([...rawPreV3.termIds()], [1]);
  assert.deepEqual(
    [...rawPreV3.read(1)],
    [{ blockId: 0, positions: [0, 2, 1], termFrequency: 3 }]
  );

  // offsetBlockIds: false with an empty-doc term must keep validator and reader aligned.
  const emptyDocTail = createLegacyLexicalPostingsReader(
    Uint32Array.from([1, 2, 0, 0, 2, 0]),
    { offsetBlockIds: false }
  );
  assert.deepEqual([...emptyDocTail.termIds()], [1, 2]);
  assert.deepEqual(
    [...emptyDocTail.read(1)],
    [{ blockId: 2, positions: [], termFrequency: 0 }]
  );
  assert.deepEqual([...emptyDocTail.read(2)], []);
  const emptyDocMulti = encodeLegacyLexicalPostings(
    [
      { termId: 1, documents: [{ blockId: 2, positions: [] }] },
      { termId: 2, documents: [] },
      { termId: 3, documents: [{ blockId: 2, positions: [0] }] },
    ],
    { offsetBlockIds: false }
  );
  const emptyDocMultiReader = createLegacyLexicalPostingsReader(emptyDocMulti, {
    offsetBlockIds: false,
  });
  assert.deepEqual([...emptyDocMultiReader.termIds()], [1, 2, 3]);
  assert.deepEqual(
    [...emptyDocMultiReader.read(1)],
    [{ blockId: 2, positions: [], termFrequency: 0 }]
  );
  assert.deepEqual([...emptyDocMultiReader.read(2)], []);
  assert.deepEqual(
    [...emptyDocMultiReader.read(3)],
    [{ blockId: 2, positions: [0], termFrequency: 1 }]
  );
});

test('offsetBlockIds: false handles multi-doc and multi-term offset streams with empty first-doc positions', () => {
  const multiDoc = encodeLegacyLexicalPostings(
    [
      {
        termId: 7,
        documents: [
          { blockId: 4, positions: [] },
          { blockId: 5, positions: [0] },
        ],
      },
    ],
    { offsetBlockIds: false }
  );
  const multiDocReader = createLegacyLexicalPostingsReader(multiDoc, {
    offsetBlockIds: false,
  });
  assert.deepEqual(
    [...multiDocReader.read(7)],
    [
      { blockId: 4, positions: [], termFrequency: 0 },
      { blockId: 5, positions: [0], termFrequency: 1 },
    ]
  );

  const multiTerm = encodeLegacyLexicalPostings(
    [
      { termId: 7, documents: [{ blockId: 4, positions: [] }] },
      { termId: 8, documents: [{ blockId: 4, positions: [1] }] },
    ],
    { offsetBlockIds: false }
  );
  const multiTermReader = createLegacyLexicalPostingsReader(multiTerm, {
    offsetBlockIds: false,
  });
  assert.deepEqual([...multiTermReader.termIds()], [7, 8]);
  assert.deepEqual(
    [...multiTermReader.read(7)],
    [{ blockId: 4, positions: [], termFrequency: 0 }]
  );
  assert.deepEqual(
    [...multiTermReader.read(8)],
    [{ blockId: 4, positions: [1], termFrequency: 1 }]
  );
});
