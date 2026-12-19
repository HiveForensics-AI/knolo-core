import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeBase64,
  encodeBase64,
  validRelativePath,
} from '../dist/composition/codec.js';

test('decodeBase64 requires canonical padded base64 and rejects non-zero trailing pad bits', () => {
  const bytes = Uint8Array.from([0, 1, 2, 255]);
  const encoded = encodeBase64(bytes);
  assert.deepEqual(decodeBase64(encoded, 'sig'), bytes);

  // Unpadded base64 must be rejected.
  assert.throws(() => decodeBase64('AA', 'sig'), /must be base64/);
  assert.throws(() => decodeBase64('AAA', 'sig'), /must be base64/);

  // Non-canonical trailing pad bits ('AB==' decodes to [0x00] just like 'AA==').
  assert.throws(() => decodeBase64('AB==', 'sig'), /canonical base64/);
});

test('validRelativePath rejects ASCII control characters while accepting normal relative paths', () => {
  assert.equal(validRelativePath('docs/readme.md'), true);
  assert.equal(validRelativePath('docs/a\nb.md'), false);
  assert.equal(validRelativePath('docs/a\rb.md'), false);
  assert.equal(validRelativePath('docs/a\tb.md'), false);
  assert.equal(validRelativePath('docs/a\u007fb.md'), false);
});
