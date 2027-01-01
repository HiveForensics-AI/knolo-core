import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../dist/index.js';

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
    actor: 'receipt-bytes-snapshot-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing note'),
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
  const bundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
    },
    principal: 'box:reader',
    policy,
    redacted: { caller: true },
    receipt: {
      version: 'openclaw-knolo-query-v1',
      receiptId: 'qr_0123456789abcdef01234567',
      createdAt: '2026-12-01T00:00:00.000Z',
      imageId: 'skills',
      byteSha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
      query: expression,
      match: 'all',
      hitCount: authorization.allowedHits.length,
      durationMs: 4,
      queryResult,
      authorization,
      returned: [{ objectId: hit.objectId, start: 0, end: 7 }],
    },
  };
  return { image, bundle };
}

test('verifyKnoloReceiptBundleV1 snapshots real internal-slot bytes and ignores spoofed iterator/buffer getters', () => {
  const { image, bundle } = makeFixture();

  // A Uint8Array whose backing bytes are tampered but whose Symbol.iterator yields valid image bytes must fail.
  const tamperedBacked = new Uint8Array(image.bytes.length);
  Object.defineProperty(tamperedBacked, Symbol.iterator, {
    value() {
      return image.bytes.values();
    },
  });
  assert.throws(
    () => verifyKnoloReceiptBundleV1(bundle, tamperedBacked),
    /pack byte digest mismatch/i
  );

  // A genuine Uint8Array slice with overridden JS getters must still verify via intrinsic internal slots.
  const padded = new Uint8Array(image.bytes.length + 8);
  padded.set(image.bytes, 4);
  const view = padded.subarray(4, 4 + image.bytes.length);
  Object.defineProperty(view, 'buffer', {
    get() {
      throw new Error('custom buffer getter must not be invoked');
    },
  });
  Object.defineProperty(view, 'byteOffset', {
    get() {
      throw new Error('custom byteOffset getter must not be invoked');
    },
  });
  Object.defineProperty(view, 'byteLength', {
    get() {
      throw new Error('custom byteLength getter must not be invoked');
    },
  });
  Object.defineProperty(view, Symbol.iterator, {
    value() {
      throw new Error('custom Symbol.iterator must not be invoked');
    },
  });

  const report = verifyKnoloReceiptBundleV1(bundle, view);
  assert.equal(report.ok, true);
  assert.equal(report.decision, 'allow');
});

test('verifyKnoloReceiptBundleV1 rejects prototype-spoofed Uint8Array and ArrayBuffer objects', () => {
  const { bundle } = makeFixture();

  const fakeUint8 = Object.create(Uint8Array.prototype);
  const fakeArrayBuffer = Object.create(ArrayBuffer.prototype);
  for (const fake of [fakeUint8, fakeArrayBuffer]) {
    assert.throws(
      () => verifyKnoloReceiptBundleV1(bundle, fake),
      /non-detached Uint8Array or ArrayBuffer/i
    );
  }
});

test('verifyKnoloReceiptBundleV1 verifies genuine ArrayBuffer and SharedArrayBuffer image inputs via internal slots', () => {
  const { image, bundle } = makeFixture();

  const ab = image.bytes.slice().buffer;
  Object.defineProperty(ab, 'byteLength', {
    get() {
      throw new Error('custom byteLength getter must not be invoked');
    },
  });
  const abReport = verifyKnoloReceiptBundleV1(bundle, ab);
  assert.equal(abReport.ok, true);

  if (typeof SharedArrayBuffer === 'function') {
    const sab = new SharedArrayBuffer(image.bytes.length);
    new Uint8Array(sab).set(image.bytes);
    const sabReport = verifyKnoloReceiptBundleV1(bundle, sab);
    assert.equal(sabReport.ok, true);
  }
});
