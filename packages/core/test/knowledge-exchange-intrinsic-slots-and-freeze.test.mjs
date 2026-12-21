import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1,
  createKnowledgeImageV5,
  decodeKnowledgeExchangeOfferV1,
  describeKnowledgeExchangeArtifactV1,
} from '../dist/index.js';

const IMAGE = createKnowledgeImageV5({
  actor: 'exchange-slots-test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode('hello exchange'),
      meta: { scope: 'docs', path: 'docs/hello.md' },
    },
  ],
  events: [],
}).bytes;

test('KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1 is frozen at runtime', () => {
  assert.equal(Object.isFrozen(KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1), true);
  assert.ok(KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1.includes('verified'));
  assert.throws(() => {
    KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1.push('forged');
  }, TypeError);
});

test('knowledge_exchange_v1 rejects forged Uint8Array/ArrayBuffer prototypes and uses intrinsic TypedArray slots without Symbol.iterator', () => {
  const forgedU8 = Object.create(Uint8Array.prototype);
  Object.defineProperty(forgedU8, 'buffer', { value: IMAGE.buffer });
  Object.defineProperty(forgedU8, Symbol.iterator, {
    value: function* () {
      yield* IMAGE;
    },
  });
  assert.throws(
    () => describeKnowledgeExchangeArtifactV1(forgedU8),
    /artifact bytes are required/i
  );

  const forgedAb = Object.create(ArrayBuffer.prototype);
  assert.throws(
    () => decodeKnowledgeExchangeOfferV1(forgedAb),
    /must be|required|bytes|malformed/i
  );

  const padded = new Uint8Array(IMAGE.byteLength + 16);
  padded.fill(0x55);
  padded.set(IMAGE, 8);
  let iteratorCalled = false;

  class SpoofedExchangeBytes extends Uint8Array {
    get buffer() {
      return new ArrayBuffer(0);
    }
    get byteOffset() {
      return 0;
    }
    get byteLength() {
      return 4;
    }
    *[Symbol.iterator]() {
      iteratorCalled = true;
      yield 0;
    }
  }

  const spoofed = new SpoofedExchangeBytes(padded.buffer, 8, IMAGE.byteLength);
  const described = describeKnowledgeExchangeArtifactV1(spoofed);
  assert.equal(iteratorCalled, false);
  assert.equal(described.sizeBytes, IMAGE.byteLength);
});
