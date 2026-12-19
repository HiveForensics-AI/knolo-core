import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, parsePackV4 } from '../dist/index.js';

test('V4 parse throws on invalid UTF-8 in ASCII header field', async () => {
  const bytes = await buildPack([{ text: 'hello world' }], { format: 4 });
  const mutated = new Uint8Array(bytes);
  mutated[32] = 0xff;
  assert.throws(
    () => parsePackV4(mutated.buffer.slice(0)),
    (err) => err instanceof TypeError
  );
});
