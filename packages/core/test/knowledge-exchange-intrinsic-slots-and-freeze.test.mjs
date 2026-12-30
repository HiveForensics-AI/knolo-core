import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  decodeKnowledgeExchangeOfferV1,
  describeKnowledgeExchangeArtifactV1,
} from '../dist/index.js';

function makeExoticsWithFields(fields = {}) {
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const xrRejected = vm.runInNewContext(
    'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
  );
  const factories = [
    () => new Error('e'),
    () => new TypeError('t'),
    () => new DOMException('d'),
    () => new Date(),
    () => /abc/,
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
    () => new ArrayBuffer(8),
    () => new Uint8Array(4),
    () => new DataView(new ArrayBuffer(8)),
    () => new Boolean(true),
    () => new Number(1),
    () => new String('s'),
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new Blob(['x']),
    () => new Headers(),
    () => new FormData(),
    () => new Request('https://example.com'),
    () => new Response('ok'),
    () => new EventTarget(),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => new Event('x'),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => [][Symbol.iterator](),
    () => ''[Symbol.iterator](),
    () => 'a'.matchAll(/a/g),
    () => (function* () {})(),
    () => new Intl.Collator('en-US'),
    () => new Intl.DateTimeFormat('en-US'),
    () => new Intl.DisplayNames(['en'], { type: 'region' }),
    () => new Intl.ListFormat('en-US'),
    () => new Intl.Locale('en-US'),
    () => new Intl.NumberFormat('en-US'),
    () => new Intl.PluralRules('en-US'),
    () => new Intl.RelativeTimeFormat('en-US'),
    () => new Intl.Segmenter('en-US'),
    () => {
      const mc = new MessageChannel();
      mc.port1.close();
      mc.port2.close();
      return mc.port1;
    },
  ];
  const out = [
    Object.assign(Object.setPrototypeOf(rejected, null), fields),
    Object.assign(xrRejected, fields),
  ];
  for (const make of factories) {
    out.push(Object.assign(Object.setPrototypeOf(make(), null), fields));
    out.push(
      Object.assign(Object.setPrototypeOf(make(), Object.prototype), fields)
    );
  }
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  out.push(revoked.proxy);
  return out;
}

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

test('knowledge_exchange_v1 rejects shrunk OOB resizable ArrayBuffer views, forged prototypes, and stripped exotics without Symbol.iterator', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    // Shrunk OOB Resizable ArrayBuffer Uint8Array view must be rejected in O(1)
    const rab = new ArrayBuffer(32, { maxByteLength: 64 });
    const shrunkOob = new Uint8Array(rab, 16, 8);
    rab.resize(4);
    assert.throws(
      () => describeKnowledgeExchangeArtifactV1(shrunkOob),
      /artifact bytes are required/i
    );
    assert.throws(
      () => decodeKnowledgeExchangeOfferV1(shrunkOob),
      /Malformed V5 exchange wire bytes/i
    );

    const forgedU8 = Object.create(Uint8Array.prototype);
    Object.defineProperty(forgedU8, 'buffer', { value: IMAGE.buffer });
    assert.throws(
      () => describeKnowledgeExchangeArtifactV1(forgedU8),
      /artifact bytes are required/i
    );
    assert.throws(
      () =>
        decodeKnowledgeExchangeOfferV1(Object.create(ArrayBuffer.prototype)),
      /Malformed V5 exchange wire bytes/i
    );

    // Full stripped exotic suite rejected as createKnowledgeExchangeOfferV1 input
    const described = describeKnowledgeExchangeArtifactV1(IMAGE);
    const draft = {
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      algorithm: 'Ed25519',
      nonce: new Uint8Array([1, 2, 3, 4]),
      issuedAt: 10,
      expiresAt: 100,
    };
    for (const bad of makeExoticsWithFields(draft)) {
      assert.throws(
        () => createKnowledgeExchangeOfferV1(bad),
        /Malformed V5 exchange offer/i
      );
    }

    // Subclass overriding buffer/byteOffset/byteLength/Symbol.iterator still copies via intrinsic slots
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
    const spoofed = new SpoofedExchangeBytes(
      padded.buffer,
      8,
      IMAGE.byteLength
    );
    const res = describeKnowledgeExchangeArtifactV1(spoofed);
    assert.equal(iteratorCalled, false);
    assert.equal(res.sizeBytes, IMAGE.byteLength);

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
