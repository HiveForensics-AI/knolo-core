import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';

import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
} from '@knolo/core';

import { buildVerifiedAnswer, citeReceiptBundle } from '../dist/index.js';

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function makeQueryFixture() {
  const text = 'billing note for receipt tools hardening';
  const image = createKnowledgeImageV5({
    actor: 'tools-receipt-hardening-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
  const expression = 'FROM chunk SEARCH "billing" LIMIT 5';
  const queryResult = queryKnowledgeImageV5(image, expression);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const hit = authorization.allowedHits[0];
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp', runId: 'run-1' },
    query: expression,
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 4,
    queryResult,
    authorization,
    returned: [{ objectId: hit.objectId, start: 0, end: 7 }],
  };
  const bundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: body.byteSha256,
      stateRoot: body.stateRoot,
      reference: 'hiveforensicsai/refund-notes@1.0.0',
    },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: {
      ...body,
      recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
    },
  };
  return { image, bundle };
}

for (const BufferType of [ArrayBuffer, SharedArrayBuffer]) {
  test(`receipt snapshots avoid ${BufferType.name} byteLength probes on nested objects`, (t) => {
    const { image, bundle } = makeQueryFixture();
    const raw = new TextEncoder().encode(JSON.stringify(bundle));
    const expected = citeReceiptBundle(bundle, image.bytes, raw);
    const nested = new Set([bundle.receipt.caller, bundle.receipt.returned[0]]);

    // The module already captured the getter. Spy only on that function's .call.
    const { get } = Object.getOwnPropertyDescriptor(
      BufferType.prototype,
      'byteLength'
    );
    assert.equal(Object.hasOwn(get, 'call'), false);
    const spy = t.mock.fn(get.call);
    get.call = spy;
    try {
      // Positive control: the byte-copy path still probes an invalid raw input.
      const invalidRaw = {};
      assert.throws(
        () => buildVerifiedAnswer(bundle, invalidRaw),
        /must be a Uint8Array or ArrayBuffer/
      );
      const control = spy.mock.calls.find((c) => c.arguments[0] === invalidRaw);
      assert.ok(control?.error instanceof TypeError);
      spy.mock.resetCalls();

      assert.deepEqual(citeReceiptBundle(bundle, image.bytes, raw), expected);
      assert.deepEqual(buildVerifiedAnswer(bundle, raw), expected.answer);
      const probes = spy.mock.calls.filter((c) => nested.has(c.arguments[0]));
      assert.equal(probes.length, 0);
    } finally {
      delete get.call;
    }
  });

  test(`receipt snapshots reject cross-realm and prototype-only ${BufferType.name} objects`, () => {
    const { bundle } = makeQueryFixture();
    const foreign = vm.runInNewContext(`new ${BufferType.name}(8)`);
    assert.equal(foreign instanceof BufferType, false);
    for (const value of [foreign, Object.create(BufferType.prototype)]) {
      bundle.receipt.caller = value;
      const raw = new TextEncoder().encode(JSON.stringify(bundle));
      assert.throws(() => buildVerifiedAnswer(bundle, raw), /non-plain object/);
    }
  });
}

test('citeReceiptBundle snapshots bundle once to block getter TOCTOU between verification and rawBundle binding', () => {
  const { image, bundle } = makeQueryFixture();
  const forged = structuredClone(bundle);
  forged.receipt.query = 'FROM chunk SEARCH "forged" LIMIT 5';
  const forgedRaw = new TextEncoder().encode(JSON.stringify(forged));

  let receiptReads = 0;
  const toctouBundle = { ...bundle };
  Object.defineProperty(toctouBundle, 'receipt', {
    enumerable: true,
    get() {
      receiptReads += 1;
      return receiptReads === 1 ? bundle.receipt : forged.receipt;
    },
  });

  assert.throws(
    () => citeReceiptBundle(toctouBundle, image.bytes, forgedRaw),
    /do not match/i
  );
  assert.equal(receiptReads, 1);
});

test('buildVerifiedAnswer and citeReceiptBundle reject -0 mismatches, sparse arrays, toJSON objects, cycles, and detached buffers while supporting cross-realm buffers', () => {
  const { image, bundle } = makeQueryFixture();
  const raw = new TextEncoder().encode(JSON.stringify(bundle));

  // Cross-realm Uint8Array and ArrayBuffer inputs succeed cleanly.
  const crossRealmRaw = vm.runInNewContext('new Uint8Array(src)', { src: raw });
  const crossRealmImg = vm.runInNewContext('new Uint8Array(src).buffer', {
    src: image.bytes,
  });
  const cited = citeReceiptBundle(bundle, crossRealmImg, crossRealmRaw);
  assert.equal(cited.report.ok, true);
  assert.equal(cited.answer.bundleSha256, `sha256-${sha256(raw)}`);

  // -0 vs 0 mismatch must fail closed.
  const negZeroBundle = structuredClone(bundle);
  negZeroBundle.receipt.durationMs = -0;
  const zeroRaw = new TextEncoder().encode(
    JSON.stringify({ ...bundle, receipt: { ...bundle.receipt, durationMs: 0 } })
  );
  assert.throws(
    () => buildVerifiedAnswer(negZeroBundle, zeroRaw),
    /do not match/i
  );

  // Sparse array in bundle must fail closed.
  const sparseBundle = structuredClone(bundle);
  const sparseReturned = new Array(1);
  sparseBundle.receipt.returned = sparseReturned;
  assert.throws(
    () => buildVerifiedAnswer(sparseBundle, raw),
    /sparse array/i
  );

  // Object with toJSON() must fail closed.
  const toJsonBundle = structuredClone(bundle);
  toJsonBundle.receipt.caller = {
    agentId: 'mcp',
    runId: 'run-1',
    toJSON() {
      return { agentId: 'mcp', runId: 'run-1' };
    },
  };
  assert.throws(
    () => buildVerifiedAnswer(toJsonBundle, raw),
    /non-plain|non-JSON/i
  );

  // Circular reference must fail cleanly.
  const cyclic = structuredClone(bundle);
  cyclic.self = cyclic;
  assert.throws(
    () => buildVerifiedAnswer(cyclic, raw),
    /circular reference/i
  );

  // Detached ArrayBuffer / Uint8Array must fail cleanly.
  const detachedBuf = new ArrayBuffer(16);
  const detachedView = new Uint8Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () => buildVerifiedAnswer(bundle, detachedView),
    /detached/i
  );
  assert.throws(
    () => citeReceiptBundle(bundle, detachedView, raw),
    /detached/i
  );
});
