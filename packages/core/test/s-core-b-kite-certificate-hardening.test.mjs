import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';
import {
  certificateFromResult,
  parseKiteCertificate,
  sameCertificate,
} from '../dist/kite/certificate.js';

function makeValidCert() {
  return {
    format: 'knolo-kite-certificate-1',
    verdict: 'WARRANTED_IN_SCOPE',
    baseWorld: 'SUPPORTED_CLOSED',
    question: 'Does policy forbid access?',
    asOf: '2026-01-15',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    invarianceRoot: 'sha256-' + 'b'.repeat(64),
    worldsChecked: 1,
    agrees: true,
    witness: null,
    variantsChecked: 1,
    counterfactualChanges: 0,
    met: ['policy'],
    unmet: [],
    negativeCollections: [],
    obligationIds: ['policy'],
    sourcePartitions: ['p1'],
  };
}

const isMismatch = (err) =>
  err instanceof KiteError && err.code === 'KITE_CERTIFICATE_MISMATCH';

test('parseKiteCertificate eliminates comma-key collision, reads verdict/fields strictly once, and guards sparse/mutating/revoked arrays', () => {
  const collided = makeValidCert();
  delete collided.agrees;
  delete collided.asOf;
  collided['agrees,asOf'] = true;
  assert.throws(() => parseKiteCertificate(collided), isMismatch);

  let verdictReads = 0;
  const singleReadCert = makeValidCert();
  Object.defineProperty(singleReadCert, 'verdict', {
    enumerable: true,
    configurable: true,
    get() {
      verdictReads += 1;
      return verdictReads === 1 ? 'WARRANTED_IN_SCOPE' : 'BOUND_EXCEEDED';
    },
  });
  const parsed = parseKiteCertificate(singleReadCert);
  assert.equal(parsed.verdict, 'WARRANTED_IN_SCOPE');
  assert.equal(verdictReads, 1);

  const throwingCert = makeValidCert();
  Object.defineProperty(throwingCert, 'question', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('boom');
    },
  });
  assert.throws(() => parseKiteCertificate(throwingCert), isMismatch);

  const revObj = Proxy.revocable(makeValidCert(), {});
  revObj.revoke();
  assert.throws(() => parseKiteCertificate(revObj.proxy), isMismatch);
  assert.throws(() => certificateFromResult(revObj.proxy, {}), isMismatch);

  const revArr = Proxy.revocable(['policy'], {});
  revArr.revoke();
  assert.throws(
    () => parseKiteCertificate({ ...makeValidCert(), met: revArr.proxy }),
    isMismatch
  );

  const hugeSparse = [];
  hugeSparse[10_000_000] = 'policy';
  const t0 = performance.now();
  assert.throws(
    () => parseKiteCertificate({ ...makeValidCert(), met: hugeSparse }),
    isMismatch
  );
  assert.ok(performance.now() - t0 < 50);

  let lenCalls = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenCalls += 1;
        return lenCalls === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => parseKiteCertificate({ ...makeValidCert(), unmet: mutLen }),
    isMismatch
  );

  const valid = makeValidCert();
  assert.equal(sameCertificate(valid, { ...valid }), true);
});

test('parseKiteCertificate and certificateFromResult reject stripped WebIDL, Streams, Intl, Iterator, and Error exotics on Node 22 and Sim Node 20', async () => {
  let unhandled = 0;
  const onRej = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onRej);
  const origDesc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  Object.defineProperty(Error, 'stackTraceLimit', {
    value: 10,
    writable: false,
    configurable: true,
  });
  try {
    const rej = Promise.reject(new Error('handled'));
    rej.catch(() => {});
    const mc = new MessageChannel();
    mc.port1.close();
    mc.port2.close();
    const makeExotics = () => [
      new Error('e'),
      new DOMException('d'),
      new Date(),
      new Map(),
      new Set(),
      /a/,
      Promise.resolve(1),
      rej,
      new WeakMap(),
      new WeakSet(),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      new Number(1),
      new String('a'),
      new Boolean(true),
      Object(1n),
      Object(Symbol('s')),
      new ArrayBuffer(4),
      new SharedArrayBuffer(4),
      new DataView(new ArrayBuffer(4)),
      new Uint8Array(4),
      (function () {
        return arguments;
      })(),
      (function* () {
        yield 1;
      })(),
      new Map().entries(),
      new Set().values(),
      [][Symbol.iterator](),
      ''[Symbol.iterator](),
      'a'.matchAll(/a/g),
      new URL('https://example.com'),
      new URLSearchParams(),
      new EventTarget(),
      new Event('x'),
      new AbortController(),
      new AbortController().signal,
      new Blob(['a']),
      new TextEncoder(),
      new TextDecoder(),
      new ReadableStream(),
      new WritableStream(),
      new TransformStream(),
      new Headers(),
      new FormData(),
      new Response(),
      new Request('https://example.com'),
      new Intl.DateTimeFormat(),
      new Intl.NumberFormat(),
      new Intl.Collator(),
      new Intl.PluralRules(),
      new Intl.RelativeTimeFormat(),
      new Intl.ListFormat(),
      new Intl.Segmenter(),
      new Intl.DisplayNames(['en'], { type: 'language' }),
      new Intl.Locale('en'),
      mc.port1,
    ];
    for (const proto of [Object.prototype, null]) {
      for (const ex of makeExotics()) {
        Object.setPrototypeOf(ex, proto);
        Object.assign(ex, makeValidCert());
        assert.throws(
          () => parseKiteCertificate(ex),
          (err) =>
            err instanceof KiteError &&
            err.message === 'Certificate must be an object.'
        );
        assert.throws(() => certificateFromResult(ex, {}), isMismatch);
      }
    }
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onRej);
    if (origDesc) Object.defineProperty(Error, 'stackTraceLimit', origDesc);
  }
});
