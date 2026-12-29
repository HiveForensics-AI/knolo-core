import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  inspectKnowledgeImageV5,
  isKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../dist/index.js';

test('V5 image mount/inspect rejects numeric/non-binary/forged/detached inputs and accepts cross-realm bytes via internal slots', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('v5 image intrinsic slot test'),
        meta: { raw: Uint8Array.from([1, 2, 3]) },
      },
    ],
  });

  // Non-binary / numeric allocation traps / forged prototypes must fail closed.
  for (const bad of [
    100_000_000,
    16,
    'KNLOV5',
    null,
    undefined,
    {},
    [1, 2, 3],
    Object.create(Uint8Array.prototype),
    Object.create(ArrayBuffer.prototype),
  ]) {
    assert.throws(() => mountKnowledgeImageV5(bad), /V5 image bytes/i);
    assert.throws(() => inspectKnowledgeImageV5(bad), /V5 image bytes/i);
  }

  // Detached ArrayBuffer and detached Uint8Array must fail closed.
  const ab = image.bytes.buffer.slice(0);
  const detachedU8 = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => mountKnowledgeImageV5(ab), /V5 image bytes/i);
  assert.throws(() => mountKnowledgeImageV5(detachedU8), /V5 image bytes/i);

  // Cross-realm Uint8Array and ArrayBuffer mount and inspect cleanly.
  const crossU8 = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(image.bytes),
  });
  assert.equal(crossU8 instanceof Uint8Array, false);
  assert.equal(isKnowledgeImageV5(crossU8), true);
  assert.equal(mountKnowledgeImageV5(crossU8).stateRoot, image.stateRoot);
  assert.equal(inspectKnowledgeImageV5(crossU8).stateRoot, image.stateRoot);

  const crossAb = vm.runInNewContext('Uint8Array.from(src).buffer', {
    src: Array.from(image.bytes),
  });
  assert.equal(crossAb instanceof ArrayBuffer, false);
  assert.equal(mountKnowledgeImageV5(crossAb).stateRoot, image.stateRoot);

  // Shadowed buffer/byteLength/slice on a real Uint8Array still mount via internal slots.
  const shadowed = new Uint8Array(image.bytes);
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
  assert.equal(mountKnowledgeImageV5(shadowed).stateRoot, image.stateRoot);
});
