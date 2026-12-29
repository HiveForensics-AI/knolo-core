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

function makeFixture() {
  const text = 'billing note for internal-slot receipt hardening';
  const image = createKnowledgeImageV5({
    actor: 'tools-receipt-internal-slots-test',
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

test('copyBytesOf uses intrinsic Uint8Array internal slots and ignores spoofed iterator, buffer, byteOffset, and byteLength', () => {
  const { image, bundle } = makeFixture();
  const realRaw = new TextEncoder().encode(JSON.stringify(bundle));
  const forgedRaw = new TextEncoder().encode(JSON.stringify({ forged: true }));

  // Spoof [Symbol.iterator], buffer, byteOffset, and byteLength on a real Uint8Array.
  const spoofedRaw = new Uint8Array(realRaw);
  let iteratorCalled = false;
  Object.defineProperty(spoofedRaw, Symbol.iterator, {
    value: function* () {
      iteratorCalled = true;
      yield* forgedRaw;
    },
  });
  Object.defineProperty(spoofedRaw, 'buffer', {
    get() {
      return forgedRaw.buffer;
    },
  });
  Object.defineProperty(spoofedRaw, 'byteOffset', {
    get() {
      return 999999;
    },
  });
  Object.defineProperty(spoofedRaw, 'byteLength', {
    get() {
      return 0;
    },
  });

  const cited = citeReceiptBundle(bundle, image.bytes, spoofedRaw);
  assert.equal(iteratorCalled, false);
  assert.equal(cited.report.ok, true);
  assert.equal(cited.answer.bundleSha256, `sha256-${sha256(realRaw)}`);
});

test('copyBytesOf rejects detached Uint8Array even when .buffer is spoofed to an attached ArrayBuffer', () => {
  const { bundle } = makeFixture();
  const detachedBuf = new ArrayBuffer(16);
  const detachedView = new Uint8Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });

  const attachedDecoy = new ArrayBuffer(16);
  Object.defineProperty(detachedView, 'buffer', {
    get() {
      return attachedDecoy;
    },
  });

  assert.throws(() => buildVerifiedAnswer(bundle, detachedView), /detached/i);
});

test('copyBytesOf enforces maxBytes using internal slot byteLength even when .byteLength is spoofed to 0', () => {
  const { bundle } = makeFixture();
  const oversized = new Uint8Array(16 * 1024 * 1024 + 1);
  Object.defineProperty(oversized, 'byteLength', {
    get() {
      return 0;
    },
  });
  assert.throws(() => buildVerifiedAnswer(bundle, oversized), /exceeds/i);

  const oversizedBuf = new ArrayBuffer(16 * 1024 * 1024 + 1);
  Object.defineProperty(oversizedBuf, 'byteLength', {
    get() {
      return 0;
    },
  });
  assert.throws(() => buildVerifiedAnswer(bundle, oversizedBuf), /exceeds/i);
});

test('copyBytesOf rejects forged prototype-chain Uint8Array, ArrayBuffer, and SharedArrayBuffer objects', () => {
  const { bundle } = makeFixture();

  const fakeUint8 = Object.create(Uint8Array.prototype);
  assert.throws(
    () => buildVerifiedAnswer(bundle, fakeUint8),
    /must be a Uint8Array or ArrayBuffer/i
  );

  const fakeAb = Object.create(ArrayBuffer.prototype);
  assert.throws(
    () => buildVerifiedAnswer(bundle, fakeAb),
    /must be a Uint8Array or ArrayBuffer/i
  );

  if (typeof SharedArrayBuffer !== 'undefined') {
    const fakeSab = Object.create(SharedArrayBuffer.prototype);
    assert.throws(
      () => buildVerifiedAnswer(bundle, fakeSab),
      /must be a Uint8Array or ArrayBuffer/i
    );
  }
});

test('snapshotBundleObject rejects cross-realm built-ins, prototype-stripped built-ins, boxed primitives, and arguments objects', () => {
  const { bundle } = makeFixture();
  const raw = new TextEncoder().encode(JSON.stringify(bundle));

  const crossRealmDate = vm.runInNewContext('new Date()');
  const crossRealmMap = vm.runInNewContext('new Map()');
  const crossRealmRegExp = vm.runInNewContext('new RegExp("a")');
  const crossRealmError = vm.runInNewContext('new Error("boom")');
  const strippedMap = Object.setPrototypeOf(new Map(), null);
  const boxedString = new String('abc');
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [
    crossRealmDate,
    crossRealmMap,
    crossRealmRegExp,
    crossRealmError,
    strippedMap,
    boxedString,
    argsObj,
  ]) {
    const bad = structuredClone(bundle);
    bad.extra = exotic;
    assert.throws(() => buildVerifiedAnswer(bad, raw), /non-plain object/i);
  }
});

test('copyBytesOf rejects Proxy-wrapped buffers and accepts real SharedArrayBuffer inputs', () => {
  const { bundle } = makeFixture();
  const realRaw = new TextEncoder().encode(JSON.stringify(bundle));

  const proxiedView = new Proxy(realRaw, {});
  assert.throws(
    () => buildVerifiedAnswer(bundle, proxiedView),
    /must be a Uint8Array or ArrayBuffer/i
  );

  const proxiedAb = new Proxy(realRaw.buffer, {});
  assert.throws(
    () => buildVerifiedAnswer(bundle, proxiedAb),
    /must be a Uint8Array or ArrayBuffer/i
  );

  if (typeof SharedArrayBuffer !== 'undefined') {
    const sab = new SharedArrayBuffer(realRaw.byteLength);
    new Uint8Array(sab).set(realRaw);
    const fromSab = buildVerifiedAnswer(bundle, sab);
    assert.equal(fromSab.bundleSha256, `sha256-${sha256(realRaw)}`);

    const fromSabView = buildVerifiedAnswer(bundle, new Uint8Array(sab));
    assert.equal(fromSabView.bundleSha256, `sha256-${sha256(realRaw)}`);
  }
});
