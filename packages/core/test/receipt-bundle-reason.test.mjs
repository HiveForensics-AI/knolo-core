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
  rules: [{ effect: 'allow', action: 'query', principal: 'reader' }],
};
const imageWith = (text) =>
  createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  });
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const image = imageWith('billing note');
const other = imageWith('shipping note');
const pin = sha256(image.bytes);

function bundleOf() {
  const queryResult = queryKnowledgeImageV5(image, {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 5,
    textQuery: {
      mode: 'all',
      rank: 'relevance',
      terms: [{ text: 'billing', phrase: false }],
    },
  });
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'reader',
    'query'
  );
  return structuredClone({
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: pin,
      stateRoot: image.stateRoot,
      reference: 'acme/refund-notes@1.0.0',
    },
    principal: 'reader',
    policy,
    redacted: { caller: true },
    receipt: {
      version: 'openclaw-knolo-query-v1',
      receiptId: `qr_${'0'.repeat(24)}`,
      createdAt: '2026-12-01T00:00:00.000Z',
      imageId: 'notes',
      byteSha256: pin,
      stateRoot: image.stateRoot,
      query: 'billing',
      match: 'all',
      hitCount: 1,
      durationMs: 4,
      queryResult,
      authorization,
      returned: [{ objectId: queryResult.hits[0].objectId, start: 0, end: 12 }],
    },
  });
}

test('a receipt bundle that does not verify says what does not match', () => {
  assert.equal(verifyKnoloReceiptBundleV1(bundleOf(), image.bytes).ok, true);

  const zeros = '0'.repeat(64);
  const cases = [
    [
      () => {},
      `pack byte digest mismatch. The bundle is for acme/refund-notes@1.0.0, the image with the SHA-256 ${pin}, and this image has the SHA-256 ${sha256(other.bytes)}.`,
      other,
    ],
    [
      (bundle) => delete bundle.pack.reference,
      `pack byte digest mismatch. The bundle is for the image with the SHA-256 ${pin}, and this image has the SHA-256 ${sha256(other.bytes)}.`,
      other,
    ],
    [
      (bundle) => (bundle.pack.byteSha256 = zeros),
      `pack byte digest mismatch. pack.byteSha256 is ${zeros}, but receipt.byteSha256 is ${pin}.`,
    ],
    [
      (bundle) => (bundle.receipt.stateRoot = `sha256-${zeros}`),
      `state root mismatch. pack.stateRoot is ${image.stateRoot}, but receipt.stateRoot is sha256-${zeros}.`,
    ],
    [
      (bundle) => (bundle.policy.default = 'allow'),
      'policy root mismatch. The policy in the bundle is not the policy of this image.',
    ],
    [
      (bundle) => (bundle.receipt.authorization.decision = 'deny'),
      'authorization mismatch. The replay gives another authorization.decision.',
    ],
    [
      (bundle) => delete bundle.receipt.authorization.action,
      'authorization mismatch. The receipt has no authorization.action.',
    ],
    [
      (bundle) => (bundle.receipt.query = 'refund policy'),
      'query text does not match its plan. The plan searched for "billing", which the text does not have.',
    ],
    [
      (bundle) => (bundle.receipt.match = 'any'),
      'match does not agree with its result. match is any, and the result gives all.',
    ],
    [
      (bundle) => (bundle.receipt.hitCount = 3),
      'hit count mismatch. hitCount is 3, and the policy allows 1.',
    ],
    [
      (bundle) => (bundle.receipt.returned[0].objectId = `sha256-${zeros}`),
      'returned an unauthorized object. returned[0].objectId is not in the allowed hits of the receipt.',
    ],
    [
      (bundle) => delete bundle.receipt.returned[0].start,
      'returned an unauthorized object. returned[0].start and end must be whole numbers of 0 or more.',
    ],
    [
      (bundle) => (bundle.receipt.returned[0].end = 900),
      'evidence range is invalid. returned[0] is 0 to 900, and the object has 12 bytes.',
    ],
    [
      (bundle) => (bundle.pack.byteSha256 = pin.toUpperCase()),
      'pack pin is invalid. pack.byteSha256 must be 64 lowercase hex digits.',
    ],
  ];
  for (const [change, message, bytesOf = image] of cases) {
    const bundle = bundleOf();
    change(bundle);
    assert.throws(() => verifyKnoloReceiptBundleV1(bundle, bytesOf.bytes), {
      message: `Receipt bundle ${message}`,
    });
  }
});

test('a pack reference with control characters is not repeated in the error', () => {
  const bundle = bundleOf();
  bundle.pack.reference = 'acme/notes@1.0.0\u001b]0;x\u0007';
  assert.throws(() => verifyKnoloReceiptBundleV1(bundle, other.bytes), {
    message: `Receipt bundle pack byte digest mismatch. The bundle is for the image with the SHA-256 ${pin}, and this image has the SHA-256 ${sha256(other.bytes)}.`,
  });
});
