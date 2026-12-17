import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { migrateV4ToV5, mountPack, query } from '../dist/index.js';
import { mountPack as mountNodePack } from '../dist/node.js';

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

for (const [entry, mount] of [
  ['runtime', mountPack],
  ['node', mountNodePack],
]) {
  test(`${entry} mountPack reads only the selected Buffer range`, async () => {
    const expected = await mount({ src: pack });
    const actual = await mount({ src: framedPack() });
    assert.deepEqual(actual.blocks, expected.blocks);
    assert.deepEqual(actual.claimGraph, expected.claimGraph);
    const hits = query(actual, 'alpha');
    assert.ok(hits.length > 0);
    assert.deepEqual(hits, query(expected, 'alpha'));
  });
}

test('migration of a Buffer range preserves claims, image bytes and receipt', async () => {
  const expected = await migrateV4ToV5(pack);
  const actual = await migrateV4ToV5(framedPack());
  assert.deepEqual(actual.image, expected.image);
  assert.deepEqual(actual.receipt, expected.receipt);
});
