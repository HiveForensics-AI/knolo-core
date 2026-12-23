import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createLegacyLexicalPostingsReader,
  encodeLegacyLexicalPostings,
} from '../dist/compression/vqf1/lexical_postings.js';

test('encodeLegacyLexicalPostings rejects coerced non-number blockIds, negative zero, and sparse arrays', () => {
  for (const badBlockId of [null, false, true, -0, '0']) {
    assert.throws(
      () =>
        encodeLegacyLexicalPostings([
          { termId: 1, documents: [{ blockId: badBlockId, positions: [0] }] },
        ]),
      RangeError
    );
  }

  assert.throws(
    () =>
      encodeLegacyLexicalPostings([
        { termId: 1, documents: [{ blockId: 0, positions: [-0] }] },
      ]),
    RangeError
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparseStreams = [, { termId: 1, documents: [] }];
  assert.throws(() => encodeLegacyLexicalPostings(sparseStreams), Error);

  // eslint-disable-next-line no-sparse-arrays
  const sparseDocs = [, { blockId: 0, positions: [0] }];
  assert.throws(
    () => encodeLegacyLexicalPostings([{ termId: 1, documents: sparseDocs }]),
    Error
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparsePositions = [0, , 2];
  assert.throws(
    () =>
      encodeLegacyLexicalPostings([
        {
          termId: 1,
          documents: [{ blockId: 0, positions: sparsePositions }],
        },
      ]),
    Error
  );
});

test('V4 lexical postings helpers validate options and ignore prototype-inherited option flags', () => {
  const encoded = encodeLegacyLexicalPostings([
    { termId: 7, documents: [{ blockId: 0, positions: [2, 5] }] },
  ]);
  const reader = createLegacyLexicalPostingsReader(encoded);

  assert.throws(() => encodeLegacyLexicalPostings([], null), TypeError);
  assert.throws(
    () => encodeLegacyLexicalPostings([], { offsetBlockIds: 'false' }),
    TypeError
  );
  assert.throws(
    () => createLegacyLexicalPostingsReader(encoded, null),
    TypeError
  );
  assert.throws(
    () => createLegacyLexicalPostingsReader(encoded, { offsetBlockIds: 0 }),
    TypeError
  );
  assert.throws(() => reader.read(7, null), TypeError);
  assert.throws(() => reader.read(7, { positions: 'false' }), TypeError);
  assert.equal(reader.stats().postingListsRead, 0);

  const inheritedEncodeOpts = Object.create({ offsetBlockIds: false });
  const inheritedReadOpts = Object.create({ positions: false });
  const withInheritedEnc = encodeLegacyLexicalPostings(
    [{ termId: 7, documents: [{ blockId: 0, positions: [2] }] }],
    inheritedEncodeOpts
  );
  const r = createLegacyLexicalPostingsReader(
    withInheritedEnc,
    inheritedEncodeOpts
  );
  const rows = [...r.read(7, inheritedReadOpts)];
  assert.deepEqual(rows, [{ blockId: 0, positions: [2], termFrequency: 1 }]);
});
