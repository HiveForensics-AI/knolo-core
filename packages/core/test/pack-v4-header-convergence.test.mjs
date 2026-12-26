import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  inspectPackV4,
  mountPackFromBuffer,
  parsePackV4,
} from '../dist/index.js';

function toArrayBuffer(bytes) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

test('serializePackV4 converges when decimal section offsets cascade past 4 attempts', async () => {
  const docId = 'a'.repeat(8494);
  const text = `hello ${'.'.repeat(27000)}`;
  const bytes = await buildPack(
    [{ id: docId, heading: 'h', text }],
    { format: 4, graph: { enabled: false } }
  );

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLength = dv.getUint32(12, true);
  const buf = toArrayBuffer(bytes);

  const inspected = inspectPackV4(buf);
  assert.equal(inspected.sections[0]?.name, 'metadata');
  assert.equal(inspected.sections[0]?.offset, headerLength);
  assert.ok(headerLength >= 10000, `expected headerLength >= 10000, got ${headerLength}`);

  const parsed = parsePackV4(buf);
  assert.equal(parsed.blocks.length, 1);
  assert.equal(parsed.blocks[0], text);
  assert.equal(parsed.docIds[0], docId);

  const mounted = mountPackFromBuffer(buf);
  assert.equal(mounted.blocks.length, 1);
  assert.equal(mounted.docIds[0], docId);
});

test('serializePackV4 stays valid across neighboring 4-to-5-digit header boundaries', async () => {
  const text = `hello ${'.'.repeat(27000)}`;
  for (let len = 8490; len <= 8498; len += 1) {
    const bytes = await buildPack(
      [{ id: 'a'.repeat(len), heading: 'h', text }],
      { format: 4, graph: { enabled: false } }
    );
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const headerLength = dv.getUint32(12, true);
    const buf = toArrayBuffer(bytes);

    const inspected = inspectPackV4(buf);
    assert.equal(inspected.sections[0]?.name, 'metadata');
    assert.equal(inspected.sections[0]?.offset, headerLength);

    const mounted = mountPackFromBuffer(buf);
    assert.equal(mounted.blocks.length, 1);
  }
});
