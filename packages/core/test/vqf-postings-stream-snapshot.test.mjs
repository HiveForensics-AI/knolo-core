import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeVqfLexicalIndex,
  encodeVqfLexicalIndex,
} from '../dist/compression/vqf1/postings.js';

test('encodeVqfLexicalIndex snapshots stream.term and document.positions in a single pass', () => {
  let termReads = 0;
  let positionsReads = 0;
  const stream = {
    termId: 1,
    get term() {
      termReads++;
      return termReads === 1 ? 'alpha' : 123;
    },
    documents: [
      {
        blockId: 0,
        get positions() {
          positionsReads++;
          return positionsReads === 1 ? [3, 1] : 'corrupted';
        },
      },
    ],
  };

  const encoded = encodeVqfLexicalIndex([stream]);
  assert.equal(termReads, 1);
  assert.equal(positionsReads, 1);

  const decoded = decodeVqfLexicalIndex(encoded.bytes);
  assert.deepEqual(decoded.streams, [
    {
      termId: 1,
      term: 'alpha',
      documents: [{ blockId: 0, positions: [1, 3] }],
    },
  ]);
});

test('encodeVqfLexicalIndex snapshots positions via own indices without invoking Symbol.iterator', () => {
  const positions = [4, 2];
  Object.defineProperty(positions, Symbol.iterator, {
    value() {
      throw new Error('Symbol.iterator must not be invoked');
    },
  });

  const encoded = encodeVqfLexicalIndex([
    {
      termId: 1,
      term: 'alpha',
      documents: [{ blockId: 0, positions }],
    },
  ]);
  const decoded = decodeVqfLexicalIndex(encoded.bytes);
  assert.deepEqual(decoded.streams[0].documents[0].positions, [2, 4]);
});

test('encodeVqfLexicalIndex rejects sparse arrays for streams, documents, and positions', () => {
  const sparseStreams = [];
  sparseStreams[1] = {
    termId: 1,
    term: 'alpha',
    documents: [{ blockId: 0, positions: [0] }],
  };
  assert.throws(
    () => encodeVqfLexicalIndex(sparseStreams),
    /Expected VQF lexical streams/
  );

  const sparseDocs = [];
  sparseDocs[1] = { blockId: 0, positions: [0] };
  assert.throws(
    () =>
      encodeVqfLexicalIndex([
        { termId: 1, term: 'alpha', documents: sparseDocs },
      ]),
    /Expected VQF posting documents/
  );

  const sparsePositions = [];
  sparsePositions[1] = 2;
  assert.throws(
    () =>
      encodeVqfLexicalIndex([
        {
          termId: 1,
          term: 'alpha',
          documents: [{ blockId: 0, positions: sparsePositions }],
        },
      ]),
    /Expected VQF posting positions/
  );
});

test('encodeVqfLexicalIndex requires plain objects with own fields for streams and documents', () => {
  const inheritedStream = Object.create({
    termId: 1,
    term: 'alpha',
    documents: [{ blockId: 0, positions: [0] }],
  });
  assert.throws(
    () => encodeVqfLexicalIndex([inheritedStream]),
    /Expected VQF lexical stream/
  );

  const customProtoStream = Object.setPrototypeOf(
    {
      termId: 1,
      term: 'alpha',
      documents: [{ blockId: 0, positions: [0] }],
    },
    { extra: true }
  );
  assert.throws(
    () => encodeVqfLexicalIndex([customProtoStream]),
    /Expected VQF lexical stream/
  );

  const inheritedDoc = Object.create({ blockId: 0, positions: [0] });
  assert.throws(
    () =>
      encodeVqfLexicalIndex([
        { termId: 1, term: 'alpha', documents: [inheritedDoc] },
      ]),
    /Expected VQF posting document/
  );

  const nullProtoStream = Object.assign(Object.create(null), {
    termId: 1,
    term: 'alpha',
    documents: [
      Object.assign(Object.create(null), { blockId: 0, positions: [0] }),
    ],
  });
  const encoded = encodeVqfLexicalIndex([nullProtoStream]);
  assert.equal(decodeVqfLexicalIndex(encoded.bytes).streams.length, 1);
});

test('encodeVqfLexicalIndex rejects negative zero blockId and position', () => {
  assert.throws(
    () =>
      encodeVqfLexicalIndex([
        {
          termId: 1,
          term: 'alpha',
          documents: [{ blockId: -0, positions: [0] }],
        },
      ]),
    (error) =>
      error instanceof RangeError &&
      error.message === 'Invalid VQF posting block id.'
  );

  assert.throws(
    () =>
      encodeVqfLexicalIndex([
        {
          termId: 1,
          term: 'alpha',
          documents: [{ blockId: 0, positions: [-0] }],
        },
      ]),
    (error) =>
      error instanceof RangeError &&
      error.message === 'Invalid VQF posting position.'
  );
});
