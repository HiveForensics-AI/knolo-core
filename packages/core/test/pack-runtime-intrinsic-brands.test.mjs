import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPackFromBuffer } from '../dist/index.js';
import { toArrayBuffer } from '../dist/pack.runtime.js';

test('toArrayBuffer and mountPackFromBuffer reject forged ArrayBuffer/Uint8Array prototypes and ignore shadowed TypedArray getters', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Pack runtime intrinsic brands test.' },
  ]);

  // Forged prototypes that pass instanceof must fail closed.
  const forgedAb = Object.create(ArrayBuffer.prototype);
  assert.equal(forgedAb instanceof ArrayBuffer, true);
  assert.throws(() => toArrayBuffer(forgedAb), TypeError);
  assert.throws(() => mountPackFromBuffer(forgedAb), TypeError);

  const forgedU8 = Object.create(Uint8Array.prototype);
  assert.equal(forgedU8 instanceof Uint8Array, true);
  assert.throws(() => toArrayBuffer(forgedU8), TypeError);

  if (typeof SharedArrayBuffer !== 'undefined') {
    const forgedSab = Object.create(SharedArrayBuffer.prototype);
    assert.equal(forgedSab instanceof SharedArrayBuffer, true);
    assert.throws(() => toArrayBuffer(forgedSab), TypeError);
  }

  // Shadowed buffer/byteOffset/byteLength on a real Uint8Array must copy via internal slots.
  const sub = pack.subarray(0, pack.byteLength);
  Object.defineProperty(sub, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(sub, 'byteOffset', {
    get() {
      return 999999;
    },
  });
  Object.defineProperty(sub, 'byteLength', {
    get() {
      return 0;
    },
  });
  const ab = toArrayBuffer(sub);
  const mounted = mountPackFromBuffer(ab);
  assert.equal(mounted.blocks.length, 1);

  // Detached Uint8Array with shadowed live buffer getter must fail closed.
  const raw = pack.buffer.slice(0);
  const detached = new Uint8Array(raw);
  structuredClone(raw, { transfer: [raw] });
  Object.defineProperty(detached, 'buffer', {
    get() {
      return pack.buffer;
    },
  });
  assert.throws(() => toArrayBuffer(detached), /detached/i);
});
