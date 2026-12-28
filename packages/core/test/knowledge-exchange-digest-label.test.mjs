import assert from 'node:assert/strict';
import test from 'node:test';
import {
  exchangeDecisionPayloadV1,
  exchangeOfferPayloadV1,
} from '../dist/index.js';

const DIGEST_A = `sha256-${'a'.repeat(64)}`;
const BAD_DIGESTS = [
  'nope',
  `sha256-${'A'.repeat(64)}`,
  `sha256-${'a'.repeat(63)}`,
  `sha256-${'a'.repeat(65)}`,
  `sha256-${'a'.repeat(64)}\n`,
  '',
];

function offer(overrides) {
  return {
    version: 1,
    kind: 'exchange-offer',
    offerId: DIGEST_A,
    sender: 'a',
    recipient: 'b',
    artifactKind: 'knowledge-image',
    sha256: '0'.repeat(64),
    stateRoot: `sha256-${'1'.repeat(64)}`,
    sizeBytes: 1,
    algorithm: 'Ed25519',
    nonce: Uint8Array.from([1]),
    issuedAt: 1,
    expiresAt: 300,
    signature: Uint8Array.from([1]),
    ...overrides,
  };
}

test('an offer with well-formed digests still builds its payload', () => {
  const payload = exchangeOfferPayloadV1(offer({ keyringRoot: DIGEST_A }));
  assert.ok(payload.byteLength > 0);
});

test('a malformed stateRoot string names the field instead of a bare digest error', () => {
  for (const stateRoot of BAD_DIGESTS) {
    assert.throws(
      () => exchangeOfferPayloadV1(offer({ stateRoot })),
      /Malformed V5 exchange stateRoot\. stateRoot must be "sha256-" and 64 lowercase hex digits\./,
      JSON.stringify(stateRoot)
    );
  }
});

test('a malformed keyringRoot string names the field', () => {
  for (const keyringRoot of BAD_DIGESTS) {
    assert.throws(
      () => exchangeOfferPayloadV1(offer({ keyringRoot })),
      /Malformed V5 exchange keyringRoot\. keyringRoot must be "sha256-" and 64 lowercase hex digits\./,
      JSON.stringify(keyringRoot)
    );
  }
});

test('a non-string digest keeps the same field-named error', () => {
  for (const stateRoot of [5, null, undefined, {}, []]) {
    assert.throws(
      () => exchangeOfferPayloadV1(offer({ stateRoot })),
      /Malformed V5 exchange stateRoot\. stateRoot must be "sha256-" and 64 lowercase hex digits\./
    );
  }
});

test('a malformed offerId string names the field when a decision payload is built', () => {
  const decision = (overrides) => ({
    version: 1,
    kind: 'exchange-decision',
    decision: 'accept',
    offerId: DIGEST_A,
    offerRoot: `sha256-${'b'.repeat(64)}`,
    sender: 'a',
    recipient: 'b',
    algorithm: 'Ed25519',
    nonce: Uint8Array.from([1]),
    issuedAt: 1,
    expiresAt: 300,
    signature: Uint8Array.from([1]),
    ...overrides,
  });
  assert.ok(exchangeDecisionPayloadV1(decision({})).byteLength > 0);
  for (const offerId of BAD_DIGESTS) {
    assert.throws(
      () => exchangeDecisionPayloadV1(decision({ offerId })),
      /Malformed V5 exchange offerId\. offerId must be "sha256-" and 64 lowercase hex digits\./,
      JSON.stringify(offerId)
    );
  }
  for (const offerRoot of BAD_DIGESTS) {
    assert.throws(
      () => exchangeDecisionPayloadV1(decision({ offerRoot })),
      /Malformed V5 exchange offerRoot\. offerRoot must be "sha256-" and 64 lowercase hex digits\./,
      JSON.stringify(offerRoot)
    );
  }
});
