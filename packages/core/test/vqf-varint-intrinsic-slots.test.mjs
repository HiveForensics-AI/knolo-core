import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readUVarint } from '../dist/compression/vqf1/varint.js';

test('readUVarint rejects forged/detached Uint8Array, accepts cross-realm bytes, and reads via internal slots', () => {
  // Forged Uint8Array prototype must throw TypeError.
  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  assert.throws(() => readUVarint(forged, 0), TypeError);

  // Detached Uint8Array must throw TypeError.
  const ab = new ArrayBuffer(2);
  const detached = new Uint8Array(ab);
  detached.set([0xac, 0x02]);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => readUVarint(detached, 0), TypeError);

  // Cross-realm Uint8Array decodes cleanly.
  const cross = vm.runInNewContext('Uint8Array.of(0xac, 0x02)');
  assert.equal(cross instanceof Uint8Array, false);
  assert.deepEqual(readUVarint(cross, 0), { value: 300n, nextOffset: 2 });

  // Shadowed length/buffer/byteOffset on a real Uint8Array must still read authentic bytes via internal slots.
  const shadowed = Uint8Array.of(0xac, 0x02);
  Object.defineProperty(shadowed, 'length', {
    get() {
      return 0;
    },
  });
  Object.defineProperty(shadowed, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  assert.deepEqual(readUVarint(shadowed, 0), { value: 300n, nextOffset: 2 });
});
