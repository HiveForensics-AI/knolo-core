import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildPack } from '../dist/index.js';
import { CortexError } from '../dist/cortex/index.js';
import { mountCortexImage } from '../dist/cortex/retrieve.js';

test('mountCortexImage accepts cross-realm bytes, copies via internal slots, and rejects forged/detached binary inputs with CortexError', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Intrinsic binary slot check for Cortex.' },
  ]);

  // Cross-realm Uint8Array and ArrayBuffer mount cleanly.
  const crossU8 = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(pack),
  });
  assert.equal(crossU8 instanceof Uint8Array, false);
  const mountedU8 = mountCortexImage(crossU8);
  assert.equal(mountedU8.image.kind, 'v4-pack');

  const crossAb = vm.runInNewContext('Uint8Array.from(src).buffer', {
    src: Array.from(pack),
  });
  assert.equal(crossAb instanceof ArrayBuffer, false);
  const mountedAb = mountCortexImage(crossAb);
  assert.equal(mountedAb.image.kind, 'v4-pack');

  // Forged prototypes that pass instanceof must throw CortexError('CORTEX_IMAGE_INVALID').
  for (const forged of [
    Object.create(Uint8Array.prototype),
    Object.create(ArrayBuffer.prototype),
  ]) {
    assert.throws(
      () => mountCortexImage(forged),
      (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
    );
  }

  // Detached ArrayBuffer and detached Uint8Array must throw CortexError('CORTEX_IMAGE_INVALID').
  const ab = pack.buffer.slice(0);
  const detachedU8 = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => mountCortexImage(ab),
    (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
  );
  assert.throws(
    () => mountCortexImage(detachedU8),
    (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
  );

  // Shadowed buffer/byteLength/Symbol.iterator on a real Uint8Array must copy via internal slots.
  const shadowed = new Uint8Array(pack);
  let iterCalls = 0;
  Object.defineProperty(shadowed, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(shadowed, 'byteLength', {
    get() {
      return 0;
    },
  });
  Object.defineProperty(shadowed, Symbol.iterator, {
    value() {
      iterCalls += 1;
      throw new Error('custom iterator should not be called');
    },
  });
  const mountedShadowed = mountCortexImage(shadowed);
  assert.equal(iterCalls, 0);
  assert.equal(mountedShadowed.image.kind, 'v4-pack');
});
