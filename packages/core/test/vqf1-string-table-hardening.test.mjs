import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { VqfByteReader } from '../dist/compression/vqf1/byte_reader.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import { VqfStringTable } from '../dist/compression/vqf1/string_table.js';

test('VqfStringTable.build rejects non-iterable input, non-string entries, and non-plain options', () => {
  for (const bad of [null, undefined, 42, {}]) {
    assert.throws(() => VqfStringTable.build(bad), TypeError);
  }
  assert.throws(() => VqfStringTable.build(['ok', 123]), TypeError);
  for (const badOpts of [null, [], new Date(), Object.setPrototypeOf(new Date(), null)]) {
    assert.throws(() => VqfStringTable.build(['alpha', 'alpha'], badOpts), TypeError);
  }
});

test('VqfStringTable.decode and decodeValue accept cross-realm Uint8Array and reject spoofed or detached buffers', () => {
  const table = VqfStringTable.build(['alpha-long', 'alpha-long', 'beta-long', 'beta-long']);
  const encodedTable = table.encode();
  const crossTableBytes = vm.runInNewContext('new Uint8Array(buf)', { buf: encodedTable });
  const decoded = VqfStringTable.decode(crossTableBytes);
  assert.deepEqual(decoded.strings, table.strings);

  const encodedVal = decoded.encodeValue('alpha-long');
  const crossValBytes = vm.runInNewContext('new Uint8Array(buf)', { buf: encodedVal });
  assert.equal(decoded.decodeValue(crossValBytes), 'alpha-long');

  const spoofed = Object.create(Uint8Array.prototype);
  assert.throws(() => VqfStringTable.decode(spoofed), TypeError);
  assert.throws(() => decoded.decodeValue(spoofed), TypeError);

  const ab = new ArrayBuffer(encodedTable.length);
  const view = new Uint8Array(ab);
  view.set(encodedTable);
  if (typeof ab.transfer === 'function') {
    ab.transfer();
    assert.throws(() => VqfStringTable.decode(view), TypeError);
    assert.throws(() => decoded.decodeValue(view), TypeError);
  }
});

test('VqfStringTable guards ordinalOf, writeValue, encodeValue, and readValue bounds', () => {
  const empty = VqfStringTable.build([]);
  assert.equal(empty.ordinalOf(123), undefined);
  assert.throws(() => empty.encodeValue(123), TypeError);
  assert.throws(() => empty.writeValue('x', {}), TypeError);
  assert.throws(() => empty.readValue({}), TypeError);

  // Tag 1 against empty table fails cleanly with RangeError
  const w = new VqfByteWriter(64);
  w.writeByte(1);
  w.writeUVarint(0);
  const r = new VqfByteReader(w.finish());
  assert.throws(() => empty.readValue(r), RangeError);
});
