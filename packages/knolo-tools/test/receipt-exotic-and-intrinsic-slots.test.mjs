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
  const image = createKnowledgeImageV5({
    actor: 'tools-exotic-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'receipt exotic slot hardening fixture'
        ),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
  const expression = 'FROM chunk SEARCH "exotic" LIMIT 5';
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
    returned: [{ objectId: hit.objectId, start: 0, end: 6 }],
  };
  const bundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: body.byteSha256,
      stateRoot: body.stateRoot,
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

test('buildVerifiedAnswer and citeReceiptBundle reject prototype-stripped/cross-realm exotics and non-plain objects', () => {
  const { image, bundle } = makeFixture();
  const raw = new TextEncoder().encode(JSON.stringify(bundle));
  const reparent = (target, proto, source) => {
    Object.setPrototypeOf(target, proto);
    return Object.assign(target, source);
  };

  for (const exotic of [
    reparent(new WeakRef({}), null, bundle),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, bundle),
    reparent(new Error('x'), null, bundle),
    reparent(new Date(), null, bundle),
    { ...bundle, [Symbol.toStringTag]: 'Object' },
    Object.create(bundle),
  ]) {
    assert.throws(
      () => buildVerifiedAnswer(exotic, raw),
      /must be an object with a pack/i
    );
  }

  // Prototype-stripped exotics with nested caller also fail closed
  const crossRealmMap = structuredClone(bundle);
  crossRealmMap.receipt.caller = vm.runInNewContext('new Map()');
  assert.throws(
    () => buildVerifiedAnswer(crossRealmMap, raw),
    /non-plain object/i
  );

  const nestedExotic = structuredClone(bundle);
  nestedExotic.receipt.caller = reparent(
    new WeakRef({}),
    null,
    bundle.receipt.caller
  );
  assert.throws(
    () => buildVerifiedAnswer(nestedExotic, raw),
    /non-plain object/i
  );

  const crossRealmDate = structuredClone(bundle);
  crossRealmDate.receipt.caller = vm.runInNewContext('new Date()');
  assert.throws(
    () => citeReceiptBundle(crossRealmDate, image.bytes, raw),
    /non-plain object/i
  );
});

test('citeReceiptBundle and buildVerifiedAnswer ignore Symbol.iterator spoofing on Uint8Array and copy via intrinsic slots', () => {
  const { image, bundle } = makeFixture();
  const raw = new TextEncoder().encode(JSON.stringify(bundle));

  let rawIteratorCalled = false;
  Object.defineProperty(raw, Symbol.iterator, {
    value() {
      rawIteratorCalled = true;
      return new Uint8Array(0)[Symbol.iterator]();
    },
  });

  const imgCopy = new Uint8Array(image.bytes);
  let imgIteratorCalled = false;
  Object.defineProperty(imgCopy, Symbol.iterator, {
    value() {
      imgIteratorCalled = true;
      return new Uint8Array(0)[Symbol.iterator]();
    },
  });

  const cited = citeReceiptBundle(bundle, imgCopy, raw);
  assert.equal(cited.report.ok, true);
  assert.equal(rawIteratorCalled, false);
  assert.equal(imgIteratorCalled, false);

  // Spoofed object pretending to be a Uint8Array via Symbol.toStringTag fails closed
  const forged = {
    [Symbol.toStringTag]: 'Uint8Array',
    buffer: raw.buffer,
    byteOffset: 0,
    byteLength: raw.byteLength,
  };
  assert.throws(
    () => buildVerifiedAnswer(bundle, forged),
    /must be a Uint8Array or ArrayBuffer/i
  );
});
