import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
} from '../dist/index.js';

test('describeKnowledgeExchangeArtifactV1 rejects forged Uint8Array/ArrayBuffer prototypes and copies via internal slots', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('exchange intrinsic slot test'),
        meta: {},
      },
    ],
  });
  const expected = describeKnowledgeExchangeArtifactV1(image.bytes);

  // Forged prototypes that pass instanceof must fail closed.
  const forgedU8 = Object.create(Uint8Array.prototype);
  assert.equal(forgedU8 instanceof Uint8Array, true);
  assert.throws(() => describeKnowledgeExchangeArtifactV1(forgedU8));

  const forgedAb = Object.create(ArrayBuffer.prototype);
  assert.equal(forgedAb instanceof ArrayBuffer, true);
  assert.throws(() => describeKnowledgeExchangeArtifactV1(forgedAb));

  // Shadowed buffer/byteOffset/byteLength/Symbol.iterator on a real Uint8Array must not break or hijack copying.
  const shadowed = new Uint8Array(image.bytes);
  let iteratorCalls = 0;
  Object.defineProperty(shadowed, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(shadowed, 'byteOffset', {
    get() {
      return 999999;
    },
  });
  Object.defineProperty(shadowed, 'byteLength', {
    get() {
      return 0;
    },
  });
  Object.defineProperty(shadowed, Symbol.iterator, {
    value() {
      iteratorCalls += 1;
      throw new Error('custom iterator should not be called');
    },
  });

  const actual = describeKnowledgeExchangeArtifactV1(shadowed);
  assert.equal(iteratorCalls, 0);
  assert.equal(actual.stateRoot, expected.stateRoot);

  // Detached Uint8Array with shadowed live buffer getter must be rejected.
  const ab = new ArrayBuffer(image.bytes.byteLength);
  const detached = new Uint8Array(ab);
  detached.set(image.bytes);
  structuredClone(ab, { transfer: [ab] });
  Object.defineProperty(detached, 'buffer', {
    get() {
      return image.bytes.buffer;
    },
  });
  assert.throws(() => describeKnowledgeExchangeArtifactV1(detached));
});
