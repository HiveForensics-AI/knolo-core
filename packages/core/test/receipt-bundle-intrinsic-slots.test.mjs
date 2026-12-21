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

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = stable(value[key]);
    }
    return out;
  }
  return value;
}

function makeFixtures() {
  const image = createKnowledgeImageV5({
    actor: 'receipt-intrinsic-slots-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing note for intrinsic slot test'),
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
  const queryBody = {
    version: 'openclaw-knolo-query-v1',
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    query: expression,
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 4,
    queryResult,
    authorization,
    returned: [{ objectId: hit.objectId, start: 0, end: 7 }],
  };
  const queryBundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: { byteSha256: queryBody.byteSha256, stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: {
      ...queryBody,
      recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(queryBody)),
    },
  };
  const evidenceBody = {
    version: 'knolo-mcp-evidence-receipt-v1',
    receiptId: 'er_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    tool: 'knolo_kite_verify',
    graphSha256: null,
    outcome: { ok: true, status: 'SATISFIED', code: 'ok', roots: {} },
  };
  const evidenceBundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'knolo-mcp-evidence-receipt-v1',
    pack: { byteSha256: evidenceBody.byteSha256, stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: {
      ...evidenceBody,
      recordDigest: createHash('sha256')
        .update(JSON.stringify(stable(evidenceBody)))
        .digest('hex'),
    },
  };
  return { image, queryBundle, evidenceBundle, evidenceBody };
}

test('verifyKnoloReceiptBundleV1 rejects forged binary prototypes instead of trusting instanceof', () => {
  const { queryBundle } = makeFixtures();
  const forgedInputs = [
    Object.create(Uint8Array.prototype),
    Object.create(ArrayBuffer.prototype),
  ];
  if (typeof SharedArrayBuffer !== 'undefined') {
    forgedInputs.push(Object.create(SharedArrayBuffer.prototype));
  }
  for (const forged of forgedInputs) {
    assert.throws(
      () => verifyKnoloReceiptBundleV1(queryBundle, forged),
      /non-detached Uint8Array or ArrayBuffer/i
    );
  }
});

test('verifyKnoloReceiptBundleV1 reads intrinsic Uint8Array bytes without invoking spoofed buffer or Symbol.iterator getters', () => {
  const { image, queryBundle } = makeFixtures();
  const backing = image.bytes.buffer.slice(
    image.bytes.byteOffset,
    image.bytes.byteOffset + image.bytes.byteLength
  );
  const decoy = new Uint8Array(image.bytes.length);
  let bufferGetterReads = 0;
  let iteratorReads = 0;
  class SpoofedUint8Array extends Uint8Array {
    get buffer() {
      bufferGetterReads += 1;
      return decoy.buffer;
    }
    [Symbol.iterator]() {
      iteratorReads += 1;
      return decoy[Symbol.iterator]();
    }
  }
  const spoofed = new SpoofedUint8Array(backing);
  const report = verifyKnoloReceiptBundleV1(queryBundle, spoofed);
  assert.equal(report.ok, true);
  assert.equal(bufferGetterReads, 0);
  assert.equal(iteratorReads, 0);
});

test('verifyKnoloReceiptBundleV1 rejects detached ArrayBuffer and Uint8Array backed by detached buffer', () => {
  const { image, queryBundle } = makeFixtures();
  const rawBuf = image.bytes.buffer.slice(0);
  structuredClone(rawBuf, { transfer: [rawBuf] });
  assert.throws(
    () => verifyKnoloReceiptBundleV1(queryBundle, rawBuf),
    /detached/i
  );

  const viewBuf = image.bytes.buffer.slice(0);
  const view = new Uint8Array(viewBuf);
  structuredClone(viewBuf, { transfer: [viewBuf] });
  assert.throws(
    () => verifyKnoloReceiptBundleV1(queryBundle, view),
    /detached/i
  );
});

test('verifyKnoloReceiptBundleV1 rejects cross-realm and prototype-stripped exotic built-ins', () => {
  const { image, evidenceBundle, evidenceBody } = makeFixtures();
  const exoticValues = [
    vm.runInNewContext('new Date(0)'),
    vm.runInNewContext('new Map()'),
    vm.runInNewContext('new Set()'),
    vm.runInNewContext('/abc/'),
    vm.runInNewContext('new Error("x")'),
    Object.setPrototypeOf(new Date(0), Object.prototype),
    Object.setPrototypeOf(new Map(), Object.prototype),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(/abc/, Object.prototype),
    Object.setPrototypeOf(new Error('x'), null),
    Object.setPrototypeOf(new WeakMap(), Object.prototype),
    Object.setPrototypeOf(new WeakSet(), Object.prototype),
    Object.setPrototypeOf(new Boolean(true), Object.prototype),
    Object.setPrototypeOf(new Number(1), Object.prototype),
    Object.setPrototypeOf(new String('a'), Object.prototype),
    Object.setPrototypeOf(Object(Symbol('s')), Object.prototype),
    Object.setPrototypeOf(Object(1n), Object.prototype),
  ];

  for (const exotic of exoticValues) {
    const mutated = structuredClone(evidenceBundle);
    mutated.redacted = { caller: true };
    const { caller: _c, recordDigest: _d, ...rest } = evidenceBody;
    mutated.receipt = {
      ...rest,
      outcome: {
        ...evidenceBody.outcome,
        roots: { probe: exotic },
      },
    };
    assert.throws(
      () => verifyKnoloReceiptBundleV1(mutated, image.bytes),
      /non-plain object/i
    );
  }
});

test('verifyKnoloReceiptBundleV1 rejects array length mutation during snapshot and reads toJSON getter once', () => {
  const { image, queryBundle } = makeFixtures();

  const validReturned = queryBundle.receipt.returned[0];
  const mutatingReturned = [];
  Object.defineProperty(mutatingReturned, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutatingReturned.length = 2;
      return validReturned;
    },
  });
  const mutatedBundle = structuredClone(queryBundle);
  mutatedBundle.redacted = { caller: true };
  delete mutatedBundle.receipt.caller;
  delete mutatedBundle.receipt.recordDigest;
  mutatedBundle.receipt.returned = mutatingReturned;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(mutatedBundle, image.bytes),
    /mutated during verification/i
  );

  let toJsonReads = 0;
  const toJsonBundle = structuredClone(queryBundle);
  toJsonBundle.redacted = { caller: true };
  delete toJsonBundle.receipt.caller;
  delete toJsonBundle.receipt.recordDigest;
  const auth = structuredClone(toJsonBundle.receipt.authorization);
  Object.defineProperty(auth, 'toJSON', {
    enumerable: true,
    configurable: true,
    get() {
      toJsonReads += 1;
      return () => ({ forged: true });
    },
  });
  toJsonBundle.receipt.authorization = auth;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(toJsonBundle, image.bytes),
    /non-plain|non-JSON/i
  );
  assert.equal(toJsonReads, 1);

  // Valid bundle still passes cleanly.
  const report = verifyKnoloReceiptBundleV1(queryBundle, image.bytes);
  assert.equal(report.ok, true);
  assert.equal(report.decision, 'allow');
});
