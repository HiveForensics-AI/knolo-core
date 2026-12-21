import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  decodeFrontCodedPage,
  encodeFrontCodedPage,
} from '../dist/compression/vqf1/lexicon.js';

test('decodeFrontCodedPage rejects forged/detached Uint8Array, enforces maxBytes via internal slots, and accepts cross-realm bytes', () => {
  const terms = ['alpha', 'alpine', 'beta', 'delta'];
  const encoded = encodeFrontCodedPage(terms, 1024);

  // Forged Uint8Array prototype must fail closed.
  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  assert.throws(
    () => decodeFrontCodedPage(forged, { pageSize: 16 }),
    /lexicon page bytes/i
  );

  // Detached Uint8Array must fail closed.
  const ab = encoded.buffer.slice(0);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => decodeFrontCodedPage(detached, { pageSize: 16 }),
    /lexicon page bytes/i
  );

  // Cross-realm Uint8Array decodes cleanly.
  const cross = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(encoded),
  });
  assert.equal(cross instanceof Uint8Array, false);
  assert.deepEqual(decodeFrontCodedPage(cross, { pageSize: 16 }), terms);

  // Shadowed length/buffer on a real Uint8Array cannot bypass maxBytes limit.
  const shadowed = new Uint8Array(encoded);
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
  assert.throws(
    () => decodeFrontCodedPage(shadowed, { pageSize: 16, maxBytes: 4 }),
    RangeError
  );
  assert.deepEqual(
    decodeFrontCodedPage(shadowed, { pageSize: 16, maxBytes: 1024 }),
    terms
  );
});
