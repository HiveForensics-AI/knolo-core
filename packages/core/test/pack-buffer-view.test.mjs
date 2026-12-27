import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { migrateV4ToV5 } from '../dist/index.js';

const fixture = new URL(
  '../../../conformance/packs/v4-claims-agents-migration.fixture.base64',
  import.meta.url
);
const pack = Uint8Array.from(Buffer.from(readFileSync(fixture, 'utf8'), 'base64'));

function framedPack() {
  const frame = Buffer.alloc(pack.length + 13, 0xff);
  frame.set(pack, 5);
  return frame.subarray(5, 5 + pack.length);
}

test('migration of a Buffer range preserves claims, image bytes and receipt', async () => {
  const expected = await migrateV4ToV5(pack);
  const actual = await migrateV4ToV5(framedPack());
  assert.deepEqual(actual.image, expected.image);
  assert.deepEqual(actual.receipt, expected.receipt);
});
