import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createVqfLexicalPostingsReader,
  decodeVqfLexicalIndex,
  encodeVqfLexicalIndex,
} from '../dist/compression/vqf1/postings.js';

test('VQF lexical postings decode/reader reject forged/detached Uint8Array and accept cross-realm bytes via internal slots', () => {
  const encoded = encodeVqfLexicalIndex([
    {
      termId: 1,
      term: 'alpha',
      documents: [{ blockId: 0, positions: [0, 2] }],
    },
    {
      termId: 2,
      term: 'beta',
      documents: [{ blockId: 1, positions: [1] }],
    },
  ]);

  // Forged Uint8Array prototype must fail closed.
  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  assert.throws(() => decodeVqfLexicalIndex(forged), /lexical-index bytes/i);
  assert.throws(
    () => createVqfLexicalPostingsReader(forged),
    /lexical-index bytes/i
  );

  // Detached Uint8Array must fail closed.
  const ab = encoded.bytes.buffer.slice(0);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => decodeVqfLexicalIndex(detached), /lexical-index bytes/i);
  assert.throws(
    () => createVqfLexicalPostingsReader(detached),
    /lexical-index bytes/i
  );

  // Cross-realm Uint8Array decodes and constructs a working reader cleanly.
  const cross = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(encoded.bytes),
  });
  assert.equal(cross instanceof Uint8Array, false);
  const decoded = decodeVqfLexicalIndex(cross);
  assert.equal(decoded.streams.length, 2);
  const reader = createVqfLexicalPostingsReader(cross);
  assert.deepEqual([...reader.termIds()], [1, 2]);
});
