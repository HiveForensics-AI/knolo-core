import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import {
  decodeFrontCodedPage,
  encodeLexiconPages,
  lookupLexiconTerm,
} from '../dist/compression/vqf1/lexicon.js';

test('decodeFrontCodedPage rejects non-canonical shared prefix lengths', () => {
  const writer = new VqfByteWriter();
  const first = new TextEncoder().encode('alpha');
  const second = new TextEncoder().encode('alphabet');
  writer.writeUVarint(first.length);
  writer.writeBytes(first);
  // True shared prefix length is 5, not 0.
  writer.writeUVarint(0);
  writer.writeUVarint(second.length);
  writer.writeBytes(second);

  assert.throws(
    () => decodeFrontCodedPage(writer.finish(), { pageSize: 2 }),
    /Non-canonical VQF lexicon shared prefix/
  );
});

test('lookupLexiconTerm rejects out-of-bounds directory entries and preserves valid lookups', () => {
  const encoded = encodeLexiconPages(['alpha', 'alphabet', 'beta'], {
    pageSize: 2,
  });
  assert.equal(lookupLexiconTerm(encoded, 'alphabet'), 1);
  assert.equal(lookupLexiconTerm(encoded, 'beta'), 2);
  assert.equal(lookupLexiconTerm(encoded, 'missing'), undefined);

  assert.throws(
    () =>
      lookupLexiconTerm(
        {
          ...encoded,
          directory: [
            { ...encoded.directory[0], offset: 0, length: 999_999 },
            ...encoded.directory.slice(1),
          ],
        },
        'alpha'
      ),
    /out of bounds/
  );
  assert.throws(
    () =>
      lookupLexiconTerm(
        {
          ...encoded,
          directory: [
            { ...encoded.directory[0], offset: -1, length: 4 },
            ...encoded.directory.slice(1),
          ],
        },
        'alpha'
      ),
    /out of bounds/
  );
});
