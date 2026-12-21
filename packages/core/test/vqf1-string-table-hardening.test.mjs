import test from 'node:test';
import assert from 'node:assert/strict';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import { VqfStringTable } from '../dist/compression/vqf1/string_table.js';

test('VqfStringTable.build rejects raw strings and non-iterables', () => {
  assert.throws(
    () => VqfStringTable.build('abc'),
    /Expected an iterable of strings/
  );
  assert.throws(
    () => VqfStringTable.build(null),
    /Expected an iterable of strings/
  );
  assert.throws(() => VqfStringTable.build([123]), /Expected VQF string/);
});

test('VqfStringTable.writeValue is atomic when writer capacity is exceeded and validates reader/writer', () => {
  const table = VqfStringTable.build([
    'alpha-token',
    'alpha-token',
    'alpha-token',
  ]);
  const smallWriter = new VqfByteWriter(1);
  assert.throws(
    () => table.writeValue('alpha-token', smallWriter),
    /exceeds the byte buffer limit/
  );
  assert.equal(smallWriter.length, 0);

  const inlineWriter = new VqfByteWriter(3);
  assert.throws(
    () => table.writeValue('hello', inlineWriter),
    /exceeds the byte buffer limit/
  );
  assert.equal(inlineWriter.length, 0);

  assert.throws(() => table.writeValue('ok', {}), /Expected a VqfByteWriter/);
  assert.throws(() => table.readValue({}), /Expected a VqfByteReader/);
  assert.equal(table.ordinalOf(42), undefined);
});
