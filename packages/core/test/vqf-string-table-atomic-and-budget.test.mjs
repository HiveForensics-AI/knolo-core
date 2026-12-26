import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfByteReader } from '../dist/compression/vqf1/byte_reader.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import { VqfStringTable } from '../dist/compression/vqf1/string_table.js';

test('VqfStringTable.writeValue is atomic when VqfByteWriter lacks capacity', () => {
  const many = Array.from(
    { length: 130 },
    (_, i) => `entry-${i.toString().padStart(3, '0')}`
  ).flatMap((s) => [s, s, s]);
  const table = VqfStringTable.build(many);

  // Inline value exceeding remaining capacity must leave writer untouched.
  const writerInline = new VqfByteWriter(4);
  writerInline.writeByte(0xaa);
  assert.throws(
    () => table.writeValue('longer-inline-value', writerInline),
    /byte buffer limit/
  );
  assert.equal(writerInline.length, 1);
  assert.deepEqual(writerInline.finish(), Uint8Array.of(0xaa));

  // Ordinal >= 128 needs 1 tag byte + 2 varint bytes = 3 bytes; 2 bytes remaining must fail atomically.
  const writerOrd = new VqfByteWriter(3);
  writerOrd.writeByte(0xbb);
  assert.throws(
    () => table.writeValue('entry-129', writerOrd),
    /byte buffer limit/
  );
  assert.equal(writerOrd.length, 1);
  assert.deepEqual(writerOrd.finish(), Uint8Array.of(0xbb));
});

test('VqfStringTable.writeValue and readValue allow inline stream strings longer than table maxBytes', () => {
  const table = VqfStringTable.build(['foo', 'foo', 'foo'], { maxBytes: 16 });
  const restored = VqfStringTable.decode(table.encode(), { maxBytes: 16 });
  const inlineValue = 'this-inline-stream-string-exceeds-16-bytes';

  const writer = new VqfByteWriter(256);
  restored.writeValue('foo', writer);
  restored.writeValue(inlineValue, writer);

  const reader = new VqfByteReader(writer.finish(), 256);
  assert.equal(restored.readValue(reader), 'foo');
  assert.equal(restored.readValue(reader), inlineValue);
  reader.assertFinished();
});
