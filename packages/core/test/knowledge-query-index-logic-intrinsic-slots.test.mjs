import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
} from '../dist/index.js';

test('deserializeKnowledgeQueryIndexV1 rejects forged Uint8Array prototypes and copies via internal slots', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('intrinsic slot index test'),
        meta: {},
      },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);
  const raw = serializeKnowledgeQueryIndexV1(index);

  // Forged prototype object passes instanceof Uint8Array but must fail intrinsic brand check.
  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  assert.throws(
    () => deserializeKnowledgeQueryIndexV1(forged),
    /Uint8Array|Malformed/i
  );

  // Shadowed buffer/byteOffset/byteLength/Symbol.iterator must not bypass internal slots.
  const shadowed = new Uint8Array(raw);
  let iteratorCalls = 0;
  Object.defineProperty(shadowed, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(shadowed, 'byteOffset', {
    get() {
      return 99999;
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

  const decoded = deserializeKnowledgeQueryIndexV1(shadowed);
  assert.equal(iteratorCalls, 0);
  assert.equal(decoded.indexRoot, index.indexRoot);

  // Detached buffer with shadowed live buffer property must still be rejected.
  const ab = new ArrayBuffer(raw.byteLength);
  const detached = new Uint8Array(ab);
  detached.set(raw);
  structuredClone(ab, { transfer: [ab] });
  Object.defineProperty(detached, 'buffer', {
    get() {
      return raw.buffer;
    },
  });
  assert.throws(
    () => deserializeKnowledgeQueryIndexV1(detached),
    /Uint8Array|Malformed/i
  );
});
