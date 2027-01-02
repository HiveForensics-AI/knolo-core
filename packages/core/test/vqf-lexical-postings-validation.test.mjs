import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createLegacyLexicalPostingsReader,
  encodeLegacyLexicalPostings,
} from '../dist/compression/vqf1/lexical_postings.js';

test('createLegacyLexicalPostingsReader validates Uint32Array via intrinsic slots, accepts cross-realm arrays, and validates options', () => {
  const encoded = encodeLegacyLexicalPostings([
    { termId: 1, documents: [{ blockId: 0, positions: [0, 3] }] },
  ]);

  // Cross-realm Uint32Array must be accepted cleanly.
  const crossRealm = vm.runInNewContext(
    `new Uint32Array([${Array.from(encoded).join(',')}])`
  );
  const crossReader = createLegacyLexicalPostingsReader(crossRealm);
  assert.deepEqual(
    [...crossReader.read(1)],
    [{ blockId: 0, positions: [0, 3], termFrequency: 2 }]
  );

  // Forged Uint32Array prototype and detached ArrayBuffer must be rejected.
  const forged = Object.create(Uint32Array.prototype);
  assert.throws(
    () => createLegacyLexicalPostingsReader(forged),
    /Expected V4 postings/i
  );
  const ab = new ArrayBuffer(16);
  const detached = new Uint32Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => createLegacyLexicalPostingsReader(detached),
    /Expected V4 postings/i
  );

  // Non-plain options, non-boolean offsetBlockIds/positions, and inherited options fail closed.
  assert.throws(
    () => createLegacyLexicalPostingsReader(encoded, null),
    TypeError
  );
  assert.throws(
    () =>
      createLegacyLexicalPostingsReader(encoded, { offsetBlockIds: 'false' }),
    TypeError
  );
  assert.throws(
    () =>
      createLegacyLexicalPostingsReader(
        encoded,
        Object.create({ offsetBlockIds: false })
      ),
    TypeError
  );

  const reader = createLegacyLexicalPostingsReader(encoded);
  assert.throws(() => reader.read(1, null), TypeError);
  assert.throws(() => reader.read(1, { positions: 'false' }), TypeError);
  assert.throws(
    () => reader.read(1, Object.create({ positions: false })),
    TypeError
  );
});

test('encodeLegacyLexicalPostings rejects sparse/non-array inputs, non-plain options, and -0 ids/positions', () => {
  assert.throws(() => encodeLegacyLexicalPostings(null), TypeError);
  assert.throws(() => encodeLegacyLexicalPostings([], null), TypeError);
  assert.throws(
    () => encodeLegacyLexicalPostings([], { offsetBlockIds: 0 }),
    TypeError
  );

  const sparseStreams = new Array(1);
  assert.throws(() => encodeLegacyLexicalPostings(sparseStreams), TypeError);

  assert.throws(
    () =>
      encodeLegacyLexicalPostings([
        { termId: 1, documents: [{ blockId: -0, positions: [0] }] },
      ]),
    RangeError
  );
  assert.throws(
    () =>
      encodeLegacyLexicalPostings([
        { termId: 1, documents: [{ blockId: 0, positions: [-0] }] },
      ]),
    RangeError
  );

  const sparsePositions = new Array(1);
  assert.throws(
    () =>
      encodeLegacyLexicalPostings([
        { termId: 1, documents: [{ blockId: 0, positions: sparsePositions }] },
      ]),
    TypeError
  );
});
