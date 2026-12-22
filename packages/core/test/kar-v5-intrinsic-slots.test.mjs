import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { imageBytes, openKarImage } from '../dist/experimental/kar/v5.js';

test('KAR v5 imageBytes/openKarImage accepts cross-realm bytes and rejects forged/detached/inherited inputs', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('kar v5 intrinsic slots'),
        meta: { source: 'doc.md' },
      },
    ],
  });

  // Cross-realm Uint8Array and ArrayBuffer must work cleanly.
  const crossU8 = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(image.bytes),
  });
  assert.equal(crossU8 instanceof Uint8Array, false);
  assert.equal(openKarImage(crossU8).stateRoot, image.stateRoot);

  const crossAb = vm.runInNewContext('Uint8Array.from(src).buffer', {
    src: Array.from(image.bytes),
  });
  assert.equal(crossAb instanceof ArrayBuffer, false);
  assert.equal(openKarImage(crossAb).stateRoot, image.stateRoot);

  // Forged prototypes, detached buffers, and inherited fields must fail closed.
  assert.throws(
    () => imageBytes(Object.create(Uint8Array.prototype)),
    /KAR image input/i
  );
  assert.throws(
    () => imageBytes(Object.create(ArrayBuffer.prototype)),
    /KAR image input/i
  );
  assert.throws(() => imageBytes(Object.create(image)), /KAR image input/i);

  const ab = image.bytes.buffer.slice(0);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => imageBytes(ab), /KAR image input/i);

  // Shadowed buffer/byteLength/Symbol.iterator on a real Uint8Array must copy via internal slots.
  const shadowed = new Uint8Array(image.bytes);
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
  const copied = imageBytes(shadowed);
  assert.equal(iterCalls, 0);
  assert.deepEqual(copied, image.bytes);
});
