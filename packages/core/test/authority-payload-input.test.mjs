import assert from 'node:assert/strict';
import test from 'node:test';
import {
  authorityEnvelopePayloadV1,
  authorityEnvelopeRootV1,
  delegationPayloadV1,
  delegationRootV1,
} from '../dist/index.js';

const signature = new Uint8Array(64).fill(7);
const delegation = {
  version: 1,
  delegator: 'issuer',
  delegatee: 'subject',
  action: 'query',
  issuedAt: 1,
  expiresAt: 2,
  algorithm: 'ed25519',
  signature,
};
const envelope = {
  version: 1,
  issuer: 'issuer',
  subject: 'subject',
  authorizationRoot: 'sha256-' + '1'.repeat(64),
  issuedAt: 1,
  expiresAt: 2,
  algorithm: 'ed25519',
  delegations: [delegation],
  signature,
};

test('authority payload helpers report a missing or non-object envelope', () => {
  const refused = 'Malformed V5 authority envelope.';
  for (const [value, message] of [
    [null, refused],
    [undefined, refused],
    [[], refused],
    ['x', refused],
    [1, refused],
    [{}, `${refused} version must be 1.`],
    [{ delegations: null }, `${refused} version must be 1.`],
  ]) {
    for (const fn of [authorityEnvelopePayloadV1, authorityEnvelopeRootV1]) {
      assert.throws(
        () => fn(value),
        { name: 'Error', message },
        `${fn.name} ${JSON.stringify(value)}`
      );
    }
  }
});

test('delegation payload helpers report a missing or non-object delegation', () => {
  for (const value of [null, undefined, []]) {
    for (const fn of [delegationPayloadV1, delegationRootV1]) {
      assert.throws(
        () => fn(value),
        { name: 'Error', message: 'Malformed V5 delegation.' },
        `${fn.name} ${JSON.stringify(value)}`
      );
    }
  }
  // An object delegation keeps the encoder's own error for missing fields.
  assert.throws(() => delegationPayloadV1({}), {
    message: 'Unsupported V5 CBOR value.',
  });
});

test('valid envelopes and delegations keep the same payload bytes', () => {
  const payload = authorityEnvelopePayloadV1(envelope);
  assert.ok(payload instanceof Uint8Array && payload.length > 0);
  assert.match(authorityEnvelopeRootV1(envelope), /^sha256-[0-9a-f]{64}$/);
  assert.ok(delegationPayloadV1(delegation) instanceof Uint8Array);
  assert.match(delegationRootV1(delegation), /^sha256-[0-9a-f]{64}$/);
  // An envelope without delegations is still encoded when the list is empty.
  assert.ok(
    authorityEnvelopePayloadV1({ ...envelope, delegations: [] }) instanceof
      Uint8Array
  );
});
