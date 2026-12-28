import assert from 'node:assert/strict';
import test from 'node:test';
import { mountPackFromBuffer } from '../dist/index.js';

function legacyPack(meta) {
  const json = new TextEncoder().encode(JSON.stringify(meta));
  const bytes = new Uint8Array(Math.max(16, 4 + json.length));
  new DataView(bytes.buffer).setUint32(0, json.length, true);
  bytes.set(json, 4);
  return bytes.buffer;
}

test('mountPackFromBuffer rejects a version that cannot be stringified', () => {
  const buffer = legacyPack({ version: { toString: 1, valueOf: 1 } });
  assert.throws(() => mountPackFromBuffer(buffer), {
    name: 'Error',
    message: 'Unsupported legacy pack version: [unprintable].',
  });
});
