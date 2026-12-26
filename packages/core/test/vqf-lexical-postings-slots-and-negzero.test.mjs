import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createLegacyLexicalPostingsReader,
  encodeLegacyLexicalPostings,
} from '../dist/compression/vqf1/lexical_postings.js';

test('VQF lexical postings accepts cross-realm Uint32Array and rejects forged/detached views and -0 positions', () => {
  const encoded = encodeLegacyLexicalPostings([
    { termId: 1, documents: [{ blockId: 0, positions: [0, 3] }] },
  ]);
  const cross = vm.runInNewContext('new Uint32Array(arr)', {
    arr: [...encoded],
  });
  const reader = createLegacyLexicalPostingsReader(cross);
  assert.deepEqual(
    [...reader.read(1)],
    [{ blockId: 0, positions: [0, 3], termFrequency: 2 }]
  );

  const forged = Object.create(Uint32Array.prototype);
  assert.throws(
    () => createLegacyLexicalPostingsReader(forged),
    /Expected V4 postings/
  );

  const buf = new ArrayBuffer(16);
  const detached = new Uint32Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(
    () => createLegacyLexicalPostingsReader(detached),
    /Expected V4 postings/
  );

  assert.throws(
    () =>
      encodeLegacyLexicalPostings([
        { termId: 1, documents: [{ blockId: 0, positions: [-0] }] },
      ]),
    RangeError
  );
});
