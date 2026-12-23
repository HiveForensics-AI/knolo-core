import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  buildPack,
  mountPackFromBuffer,
  packDigest,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

async function makePack(blocks) {
  const built = await buildPack(blocks);
  const bytes = built instanceof Uint8Array ? built : built.bytes;
  const buf = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  return mountPackFromBuffer(buf);
}

function rehash(receipt) {
  const { replayHash, verified, ...partial } = receipt;
  void replayHash;
  const nextHash = `sha256-${createHash('sha256').update(JSON.stringify(partial)).digest('hex')}`;
  return { ...partial, replayHash: nextHash, verified };
}

test('queryWithReceipt produces verifiable evidence spans for case-expanding Unicode blocks', async () => {
  const pack = await makePack([
    { text: 'İİİİİİİİİİ alpha', docId: 'doc-turkish-i' },
  ]);
  const { receipt } = queryWithReceipt(pack, 'alpha');
  assert.equal(receipt.hits.length, 1);
  assert.equal(receipt.hits[0].spans[0].start, 11);
  assert.equal(receipt.hits[0].spans[0].end, 16);
  assert.equal(receipt.hits[0].spans[0].text, 'alpha');
  assert.doesNotThrow(() => verifyReceipt(receipt, pack));
  assert.doesNotThrow(() =>
    verifyReceipt(JSON.parse(JSON.stringify(receipt)), pack)
  );
});

test('verifyReceipt snapshots receipt once to block getter TOCTOU and toJSON() replayHash forgery', async () => {
  const pack = await makePack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);
  const { receipt } = queryWithReceipt(pack, 'alpha');

  // Forged replayHash for a different span text via getter TOCTOU.
  const forged = structuredClone(receipt);
  forged.hits[0].spans[0].text = 'FORGED EVIDENCE';
  const forgedHash = rehash(forged).replayHash;

  let textReads = 0;
  const toctouReceipt = structuredClone(receipt);
  toctouReceipt.replayHash = forgedHash;
  Object.defineProperty(toctouReceipt.hits[0].spans[0], 'text', {
    enumerable: true,
    get() {
      textReads += 1;
      return textReads <= 2 ? 'alpha' : 'FORGED EVIDENCE';
    },
  });
  assert.throws(
    () => verifyReceipt(toctouReceipt, pack),
    /replay hash mismatch/i
  );
  assert.equal(textReads, 1);

  // Forged replayHash via toJSON() method on span must be rejected.
  const toJsonReceipt = structuredClone(receipt);
  toJsonReceipt.replayHash = forgedHash;
  toJsonReceipt.hits[0].spans[0].toJSON = () => ({
    ...toJsonReceipt.hits[0].spans[0],
    text: 'FORGED EVIDENCE',
  });
  assert.throws(() => verifyReceipt(toJsonReceipt, pack), /non-JSON/i);
});

test('verifyReceipt enforces manifestDigest presence, span.blockId, engine, decision, answerability, reasons, and pack integrity', async () => {
  const pack = await makePack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);
  const { receipt } = queryWithReceipt(pack, 'alpha');

  // Omitting manifestDigest when pack.meta.manifestDigest is present must fail.
  const missingManifest = structuredClone(receipt);
  delete missingManifest.manifestDigest;
  assert.throws(
    () => verifyReceipt(rehash(missingManifest), pack),
    /manifest digest mismatch/i
  );

  // Mismatched span.blockId must fail.
  const badSpanBlock = structuredClone(receipt);
  badSpanBlock.hits[0].spans[0].blockId = 999999;
  assert.throws(
    () => verifyReceipt(rehash(badSpanBlock), pack),
    /span mismatch/i
  );

  // Forged engine must fail.
  const badEngine = structuredClone(receipt);
  badEngine.engine = 'evil-engine';
  assert.throws(
    () => verifyReceipt(rehash(badEngine), pack),
    /engine mismatch/i
  );

  // Forged decision must fail.
  const badDecision = structuredClone(receipt);
  badDecision.decision = 'forged-decision';
  assert.throws(() => verifyReceipt(rehash(badDecision), pack), /decision/i);

  // Out-of-range answerability must fail.
  const badAnswerability = structuredClone(receipt);
  badAnswerability.answerability = 2;
  assert.throws(
    () => verifyReceipt(rehash(badAnswerability), pack),
    /answerability/i
  );

  // Non-string reasons must fail.
  const badReasons = structuredClone(receipt);
  badReasons.reasons = [123];
  assert.throws(() => verifyReceipt(rehash(badReasons), pack), /reasons/i);

  // Detached postings in pack must fail closed in packDigest.
  const buf = new ArrayBuffer(16);
  const detachedPostings = new Uint32Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(
    () => packDigest({ ...pack, postings: detachedPostings }),
    /detached buffer/i
  );
});

test('queryWithReceipt validates options and policy fields', async () => {
  const pack = await makePack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);

  assert.throws(() => queryWithReceipt(pack, 'alpha', null), /options/i);
  assert.throws(
    () => queryWithReceipt(pack, 'alpha', { policy: null }),
    /policy/i
  );
  assert.throws(
    () =>
      queryWithReceipt(pack, 'alpha', {
        policy: { minAnswerability: Number.NaN },
      }),
    /minAnswerability/i
  );
  assert.throws(
    () =>
      queryWithReceipt(pack, 'alpha', { policy: { minAnswerability: 1.5 } }),
    /minAnswerability/i
  );
  assert.throws(
    () => queryWithReceipt(pack, 'zzz', { policy: { onEmpty: 'forged' } }),
    /onEmpty/i
  );
});

function attachSpyGetter(target, prop, value) {
  let reads = 0;
  Object.defineProperty(target, prop, {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return value;
    },
  });
  return () => reads;
}

function makeArgs() {
  return arguments;
}

test('receipt helpers reject built-ins (including prototype-stripped Error, WeakRef, FinalizationRegistry) and fail closed on revoked Proxies', async () => {
  const pack = await makePack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);
  const { receipt } = queryWithReceipt(pack, 'alpha');

  const makeBuiltins = () => {
    const builtins = [
      ['Error', new Error('boom')],
      ['Map', new Map()],
      ['Set', new Set()],
      ['WeakMap', new WeakMap()],
      ['WeakSet', new WeakSet()],
      ['Promise', Promise.resolve('ok')],
      ['WeakRef', new WeakRef({})],
      ['FinalizationRegistry', new FinalizationRegistry(() => {})],
      ['Date', new Date(1000)],
      ['RegExp', /abc/],
      ['ArrayBuffer', new ArrayBuffer(8)],
      ['Boolean', Object(true)],
      ['Number', Object(1)],
      ['String', Object('x')],
      ['BigInt', Object(1n)],
      ['Symbol', Object(Symbol('s'))],
      ['Arguments', makeArgs()],
    ];
    if (typeof SharedArrayBuffer === 'function') {
      builtins.push(['SharedArrayBuffer', new SharedArrayBuffer(8)]);
    }
    return builtins;
  };

  for (const stripProto of [false, true]) {
    for (const [label, target] of makeBuiltins()) {
      const candidate = stripProto
        ? Object.setPrototypeOf(target, null)
        : target;
      const getVersionReads = attachSpyGetter(
        candidate,
        'version',
        'receipt-v1'
      );
      const getPolicyReads = attachSpyGetter(candidate, 'policy', {
        minAnswerability: 0.5,
      });

      assert.throws(
        () => queryWithReceipt(pack, 'alpha', candidate),
        /Receipt options must be a plain object/i,
        `${label} stripped=${stripProto} options`
      );
      assert.throws(
        () => queryWithReceipt(pack, 'alpha', { policy: candidate }),
        /Receipt policy must be a plain object/i,
        `${label} stripped=${stripProto} policy`
      );
      assert.throws(
        () => verifyReceipt(candidate, pack),
        /Unsupported receipt version/i,
        `${label} stripped=${stripProto} receipt`
      );

      const nested = structuredClone(receipt);
      nested.plan = candidate;
      assert.throws(
        () => verifyReceipt(nested, pack),
        /non-plain object/i,
        `${label} stripped=${stripProto} nested plan`
      );

      assert.equal(
        getVersionReads(),
        0,
        `${label} stripped=${stripProto} version getter must not run`
      );
      assert.equal(
        getPolicyReads(),
        0,
        `${label} stripped=${stripProto} policy getter must not run`
      );
    }
  }

  for (const proto of [
    Error.prototype,
    Map.prototype,
    Set.prototype,
    Promise.prototype,
    WeakRef.prototype,
    FinalizationRegistry.prototype,
  ]) {
    assert.throws(
      () => queryWithReceipt(pack, 'alpha', proto),
      /Receipt options must be a plain object/i
    );
    assert.throws(
      () => verifyReceipt(proto, pack),
      /Unsupported receipt version/i
    );
  }

  // Own Symbol.toStringTag must be rejected without invoking the tag getter.
  let tagGetterCalls = 0;
  const tagged = Object.assign(Object.create(null), receipt);
  Object.defineProperty(tagged, Symbol.toStringTag, {
    configurable: true,
    get() {
      tagGetterCalls += 1;
      return 'Object';
    },
  });
  assert.throws(
    () => verifyReceipt(tagged, pack),
    /Unsupported receipt version/i
  );
  assert.equal(tagGetterCalls, 0);

  // Revoked Proxies must fail closed with domain errors instead of raw TypeError.
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(
    () => queryWithReceipt(pack, 'alpha', revoked),
    (err) =>
      !(err instanceof TypeError) &&
      /Receipt options must be a plain object/i.test(err.message)
  );
  assert.throws(
    () => queryWithReceipt(pack, 'alpha', { policy: revoked }),
    (err) =>
      !(err instanceof TypeError) &&
      /Receipt policy must be a plain object/i.test(err.message)
  );
  assert.throws(
    () => verifyReceipt(revoked, pack),
    (err) =>
      !(err instanceof TypeError) &&
      /Unsupported receipt version/i.test(err.message)
  );
  const nestedRevoked = structuredClone(receipt);
  nestedRevoked.plan = revoked;
  assert.throws(
    () => verifyReceipt(nestedRevoked, pack),
    (err) =>
      !(err instanceof TypeError) && /non-plain object/i.test(err.message)
  );
  assert.throws(
    () => packDigest(revoked),
    (err) =>
      !(err instanceof TypeError) &&
      /Invalid pack for receipt digest/i.test(err.message)
  );

  // Legitimate null-prototype options and receipts remain accepted.
  const nullOptions = Object.assign(Object.create(null), {
    policy: Object.assign(Object.create(null), { minAnswerability: 0.1 }),
  });
  const nullResult = queryWithReceipt(pack, 'alpha', nullOptions);
  const nullReceipt = Object.assign(Object.create(null), nullResult.receipt);
  assert.doesNotThrow(() => verifyReceipt(nullReceipt, pack));
});

test('receipt isPlainObject rejects stripped Error, Promise, WeakRef, and FinalizationRegistry on Node 20/22 without structuredClone', async () => {
  const pack = await makePack([{ text: 'alpha beta gamma', docId: 'doc-1' }]);
  const originalIsErrorDescriptor = Object.getOwnPropertyDescriptor(
    Error,
    'isError'
  );
  const originalStructuredCloneDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'structuredClone'
  );
  let cloneCalls = 0;
  try {
    if (originalIsErrorDescriptor?.configurable) {
      delete Error.isError;
    } else if (originalIsErrorDescriptor) {
      Object.defineProperty(Error, 'isError', {
        value: undefined,
        configurable: true,
        writable: true,
      });
    }
    Object.defineProperty(globalThis, 'structuredClone', {
      configurable: true,
      writable: true,
      value() {
        cloneCalls += 1;
        throw new Error('structuredClone must not be called');
      },
    });
    const mod = await import('../dist/receipt.js?node20-sim');

    for (const [label, target] of [
      ['Error', new Error('node20')],
      ['Promise', Promise.resolve('ok')],
      ['WeakRef', new WeakRef({})],
      ['FinalizationRegistry', new FinalizationRegistry(() => {})],
    ]) {
      const stripped = Object.setPrototypeOf(target, null);
      assert.throws(
        () => mod.queryWithReceipt(pack, 'alpha', stripped),
        /Receipt options must be a plain object/i,
        `${label} stripped options`
      );
      assert.throws(
        () => mod.verifyReceipt(stripped, pack),
        /Unsupported receipt version/i,
        `${label} stripped receipt`
      );
    }
    assert.equal(cloneCalls, 0);
  } finally {
    if (originalIsErrorDescriptor) {
      Object.defineProperty(Error, 'isError', originalIsErrorDescriptor);
    }
    if (originalStructuredCloneDescriptor) {
      Object.defineProperty(
        globalThis,
        'structuredClone',
        originalStructuredCloneDescriptor
      );
    } else {
      delete globalThis.structuredClone;
    }
  }
});
