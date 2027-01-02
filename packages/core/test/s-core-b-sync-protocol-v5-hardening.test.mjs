import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncRequestV5Async,
  verifyKnowledgeSyncResponseV5,
  verifyKnowledgeSyncResponseV5Async,
} from '../dist/index.js';

function makeExoticSamples(fields) {
  const withFields = (inst, proto) => {
    if (proto !== undefined) Object.setPrototypeOf(inst, proto);
    return Object.assign(inst, fields);
  };
  const makers = [
    ['Error', () => new Error('e')],
    ['Date', () => new Date(0)],
    ['RegExp', () => /abc/],
    ['Map', () => new Map()],
    ['Set', () => new Set()],
    ['WeakMap', () => new WeakMap()],
    ['WeakSet', () => new WeakSet()],
    ['WeakRef', () => new WeakRef({})],
    ['FinalizationRegistry', () => new FinalizationRegistry(() => {})],
    ['ArrayBuffer', () => new ArrayBuffer(4)],
    ['DataView', () => new DataView(new ArrayBuffer(4))],
    ['Uint8Array', () => new Uint8Array(4)],
    ['Promise.resolve', () => Promise.resolve(1)],
    [
      'Promise.reject',
      () => {
        const p = Promise.reject(new Error('r'));
        p.catch(() => {});
        return p;
      },
    ],
    [
      'Arguments',
      () =>
        (function () {
          return arguments;
        })(),
    ],
    ['ArrayIterator', () => [][Symbol.iterator]()],
    ['StringIterator', () => ''[Symbol.iterator]()],
    ['RegExpStringIterator', () => 'a'.matchAll(/a/g)],
    ['MapIterator', () => new Map()[Symbol.iterator]()],
    ['SetIterator', () => new Set()[Symbol.iterator]()],
    ['Generator', () => (function* () {})()],
    ['URL', () => new URL('https://example.invalid')],
    ['URLSearchParams', () => new URLSearchParams('a=1')],
    ['DOMException', () => new DOMException('x')],
    ['AbortController', () => new AbortController()],
    ['AbortSignal', () => new AbortController().signal],
    ['Event', () => new Event('x')],
    ['EventTarget', () => new EventTarget()],
    ['Headers', () => new Headers([['a', '1']])],
    ['FormData', () => new FormData()],
    ['Request', () => new Request('https://example.invalid')],
    ['Response', () => new Response('ok')],
    ['ReadableStream', () => new ReadableStream()],
    ['WritableStream', () => new WritableStream()],
    ['TransformStream', () => new TransformStream()],
    ['Blob', () => new Blob(['x'])],
    ['TextEncoder', () => new TextEncoder()],
    ['TextDecoder', () => new TextDecoder()],
    ['Intl.DateTimeFormat', () => new Intl.DateTimeFormat('en')],
    ['Intl.NumberFormat', () => new Intl.NumberFormat('en')],
    ['Intl.Collator', () => new Intl.Collator('en')],
    ['Intl.PluralRules', () => new Intl.PluralRules('en')],
    ['Intl.RelativeTimeFormat', () => new Intl.RelativeTimeFormat('en')],
    ['Intl.ListFormat', () => new Intl.ListFormat('en')],
    ['Intl.Segmenter', () => new Intl.Segmenter('en')],
    [
      'Intl.DisplayNames',
      () => new Intl.DisplayNames('en', { type: 'language' }),
    ],
    ['Intl.Locale', () => new Intl.Locale('en')],
  ];
  const samples = [];
  for (const [label, make] of makers) {
    samples.push([`stripObj:${label}`, withFields(make(), Object.prototype)]);
    samples.push([`stripNull:${label}`, withFields(make(), null)]);
  }
  const tagSpoofedErr = Object.defineProperty(
    withFields(new Error('y'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  samples.push(['tagSpoofedErr', tagSpoofedErr]);
  return samples;
}

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

function makeSummary() {
  const image = createKnowledgeImageV5({
    actor: 's-core-b-sync-proto',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('sync protocol fixture'),
        meta: { source: 'sync.txt' },
      },
    ],
  });
  return createKnowledgeSyncSummaryV1(image);
}

test('sync protocol rejects whitespace-only, NUL, and lone-surrogate identifiers, huge sparse/truncating digest lists, throwing getters, zero-length detached buffers, and stripped exotics', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const summary = makeSummary();
    const baseReq = {
      version: 1,
      kind: 'sync-request',
      sender: 'peer-a',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      algorithm: 'ed25519',
      nonce: new Uint8Array([1, 2, 3, 4]),
      issuedAt: 100,
      expiresAt: 200,
    };

    for (const badToken of [
      '   ',
      '\t\n',
      'peer\u0000a',
      'peer\ud800a',
      'peer\udc00a',
    ]) {
      assert.throws(() =>
        createKnowledgeSyncRequestV1({ ...baseReq, sender: badToken })
      );
      assert.throws(() =>
        createKnowledgeSyncRequestV1({ ...baseReq, algorithm: badToken })
      );
      assert.throws(() =>
        createKnowledgeSyncRequestV1({ ...baseReq, keyId: badToken })
      );
    }

    const t0 = Date.now();
    assert.throws(() =>
      createKnowledgeSyncRequestV1({
        ...baseReq,
        wantObjectIds: new Array(10_000_000),
      })
    );
    assert.throws(() =>
      createKnowledgeSyncRequestV1({
        ...baseReq,
        wantEventIds: new Array(10_000_000),
      })
    );
    assert.throws(() =>
      createKnowledgeSyncRequestV1({
        ...baseReq,
        summary: { ...summary, parents: new Array(10_000_000) },
      })
    );
    assert.ok(Date.now() - t0 < 500, 'huge sparse lists must fail in O(1)');

    const d1 = `sha256-${'a'.repeat(64)}`;
    const d2 = `sha256-${'b'.repeat(64)}`;
    const truncIds = [d1, d2];
    Object.defineProperty(truncIds, 0, {
      enumerable: true,
      get() {
        truncIds.length = 1;
        return d1;
      },
    });
    assert.throws(() =>
      createKnowledgeSyncRequestV1({ ...baseReq, wantObjectIds: truncIds })
    );

    // Throwing getters on request/response/options fields and digest list elements fail closed with protocol errors.
    const throwingSenderReq = { ...baseReq };
    Object.defineProperty(throwingSenderReq, 'sender', {
      enumerable: true,
      get() {
        throw new Error('BOOM_SENDER_GETTER');
      },
    });
    assert.throws(
      () => createKnowledgeSyncRequestV1(throwingSenderReq),
      /Malformed V5 sync request/
    );

    const throwingIds = [d1];
    Object.defineProperty(throwingIds, 0, {
      enumerable: true,
      get() {
        throw new Error('BOOM_ID_GETTER');
      },
    });
    assert.throws(
      () =>
        createKnowledgeSyncRequestV1({
          ...baseReq,
          wantObjectIds: throwingIds,
        }),
      /Invalid V5 sync digest list/
    );

    const throwingParents = [d1];
    Object.defineProperty(throwingParents, 0, {
      enumerable: true,
      get() {
        throw new Error('BOOM_PARENT_GETTER');
      },
    });
    assert.throws(
      () =>
        createKnowledgeSyncRequestV1({
          ...baseReq,
          summary: { ...summary, parents: throwingParents },
        }),
      /Malformed V5 sync summary/
    );

    const throwingOpts = {};
    Object.defineProperty(throwingOpts, 'now', {
      enumerable: true,
      get() {
        throw new Error('BOOM_OPTS_GETTER');
      },
    });
    const reqForOpts = createKnowledgeSyncRequestV1(baseReq);
    reqForOpts.signature = new Uint8Array([1, 2, 3]);
    assert.throws(
      () => verifyKnowledgeSyncRequestV5(reqForOpts, throwingOpts),
      /V5 sync verification options must be an object/
    );

    const revokedArr = Proxy.revocable([], {});
    revokedArr.revoke();
    assert.throws(() =>
      createKnowledgeSyncRequestV1({
        ...baseReq,
        wantObjectIds: revokedArr.proxy,
      })
    );

    // Zero-length detached signature buffer must be rejected on Node 20 and Node 22.
    const req = createKnowledgeSyncRequestV1(baseReq);
    const zeroBuf = new ArrayBuffer(0);
    const zeroDetached = new Uint8Array(zeroBuf);
    detachArrayBuffer(zeroBuf);
    assert.throws(() =>
      createKnowledgeSyncRequestV1({ ...baseReq, signature: zeroDetached })
    );

    // Stripped exotics with valid own request fields must be rejected.
    const origLimitDesc = Object.getOwnPropertyDescriptor(
      Error,
      'stackTraceLimit'
    );
    Object.defineProperty(Error, 'stackTraceLimit', {
      value: 10,
      writable: false,
      configurable: true,
    });
    try {
      for (const [label, exoticReq] of makeExoticSamples(baseReq)) {
        assert.throws(
          () => createKnowledgeSyncRequestV1(exoticReq),
          /Malformed V5 sync request/,
          `expected exotic rejection for ${label}`
        );
      }
    } finally {
      if (origLimitDesc) {
        Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
      }
    }

    // Stateful Proxy must not be cached across calls.
    let flipProto = false;
    const statefulProxy = new Proxy(baseReq, {
      getPrototypeOf() {
        return flipProto ? Date.prototype : Object.prototype;
      },
    });
    assert.equal(createKnowledgeSyncRequestV1(statefulProxy).sender, 'peer-a');
    flipProto = true;
    assert.throws(() => createKnowledgeSyncRequestV1(statefulProxy));

    assert.throws(() =>
      createKnowledgeSyncResponseV1({
        version: 1,
        kind: 'sync-response',
        request: req,
        responder: 'peer\u0000b',
        summary,
        relation: 'equal',
        objectIds: [],
        eventIds: [],
        algorithm: 'ed25519',
        issuedAt: 100,
        expiresAt: 200,
      })
    );
    assert.throws(() =>
      createKnowledgeSyncResponseV1({
        version: 1,
        kind: 'sync-response',
        request: req,
        responder: 'peer-b',
        summary,
        relation: 'equal',
        objectIds: new Array(10_000_000),
        eventIds: [],
        algorithm: 'ed25519',
        issuedAt: 100,
        expiresAt: 200,
      })
    );

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('sync verification invokes callbacks without leaking options as this and rejects malformed expectedKeyringRoot', async () => {
  const summary = makeSummary();
  const req = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'peer-a',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'ed25519',
    nonce: new Uint8Array([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 200,
  });
  req.signature = new Uint8Array([9, 8, 7]);

  const seenThis = [];
  verifyKnowledgeSyncRequestV5(req, {
    now: 150,
    resolveKey() {
      seenThis.push(this);
      return new Uint8Array([1, 2, 3]);
    },
    verifySignature() {
      seenThis.push(this);
      return true;
    },
  });
  assert.deepEqual(seenThis, [undefined, undefined]);

  const seenThisAsync = [];
  await verifyKnowledgeSyncRequestV5Async(req, {
    now: 150,
    resolveKey() {
      seenThisAsync.push(this);
      return new Uint8Array([1, 2, 3]);
    },
    async verifySignature() {
      seenThisAsync.push(this);
      return true;
    },
  });
  assert.deepEqual(seenThisAsync, [undefined, undefined]);

  assert.throws(
    () =>
      verifyKnowledgeSyncRequestV5(req, {
        now: 150,
        expectedKeyringRoot: 'not-a-digest',
        resolveKey: () => new Uint8Array([1, 2, 3]),
        verifySignature: () => true,
      }),
    /Invalid V5 sync digest/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeSyncRequestV5Async(req, {
        now: 150,
        expectedKeyringRoot: 'not-a-digest',
        resolveKey: () => new Uint8Array([1, 2, 3]),
        verifySignature: async () => true,
      }),
    /Invalid V5 sync digest/
  );

  const resp = createKnowledgeSyncResponseV1({
    version: 1,
    kind: 'sync-response',
    request: req,
    responder: 'peer-b',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'ed25519',
    issuedAt: 100,
    expiresAt: 200,
  });
  resp.signature = new Uint8Array([4, 5, 6]);

  const seenRespThis = [];
  verifyKnowledgeSyncResponseV5(req, resp, {
    now: 150,
    resolveKey() {
      seenRespThis.push(this);
      return new Uint8Array([1, 2, 3]);
    },
    verifySignature() {
      seenRespThis.push(this);
      return true;
    },
  });
  assert.deepEqual(seenRespThis, [undefined, undefined]);

  assert.throws(
    () =>
      verifyKnowledgeSyncResponseV5(req, resp, {
        now: 150,
        expectedKeyringRoot: 'not-a-digest',
        resolveKey: () => new Uint8Array([1, 2, 3]),
        verifySignature: () => true,
      }),
    /Invalid V5 sync digest/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeSyncResponseV5Async(req, resp, {
        now: 150,
        expectedKeyringRoot: 'not-a-digest',
        resolveKey: () => new Uint8Array([1, 2, 3]),
        verifySignature: async () => true,
      }),
    /Invalid V5 sync digest/
  );
});
