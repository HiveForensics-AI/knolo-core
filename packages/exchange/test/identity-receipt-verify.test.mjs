import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
} from '@knolo/core';
import { verifyExchangeReceiptSignature } from '../dist/identity.js';

const NOW = 1_700_000_000_000;
const HEX64 = 'a'.repeat(64);
const verify = verifyExchangeReceiptSignature;

test('verifyExchangeReceiptSignature rejects malformed inputs, forged receiptId, duplicate keys, and non-Uint8Array buffers', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const pub = new Uint8Array(
    await crypto.subtle.exportKey('raw', pair.publicKey)
  );
  const keyring = {
    keys: [{ principal: 'agent-a', keyId: 'k1', publicKey: pub }],
  };
  const base = {
    algorithm: 'Ed25519',
    keyId: 'k1',
    issuedAt: NOW,
    expiresAt: NOW + 60_000,
  };
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      ...base,
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: HEX64,
      stateRoot: `sha256-${HEX64}`,
      sizeBytes: 64,
      nonce: new Uint8Array(16).fill(1),
    }),
    pair.privateKey,
    globalThis.crypto
  );
  const receipt = await signKnowledgeExchangeReceiptWithEd25519(
    createKnowledgeExchangeReceiptV1({
      ...base,
      offer,
      role: 'sender',
      decision: 'accept',
      verification: 'verified',
      policy: 'receive',
      nonce: new Uint8Array(16).fill(2),
    }),
    pair.privateKey,
    globalThis.crypto
  );
  await verify(receipt, keyring, NOW);

  const forgedId = await signKnowledgeExchangeReceiptWithEd25519(
    { ...receipt, receiptId: `sha256-${'0'.repeat(64)}` },
    pair.privateKey,
    globalThis.crypto
  );
  const dup = {
    keys: [
      ...keyring.keys,
      { principal: 'agent-a', keyId: 'k1', publicKey: new Uint8Array(0) },
    ],
  };
  const badPub = {
    keys: [{ principal: 'agent-a', keyId: 'k1', publicKey: 'x'.repeat(32) }],
  };
  const cases = [
    [null, keyring, /Malformed V5 exchange receipt/],
    [undefined, keyring, /Malformed V5 exchange receipt/],
    [[], keyring, /Malformed V5 exchange receipt/],
    [receipt, null, /signing key is missing/],
    [receipt, undefined, /signing key is missing/],
    [receipt, {}, /signing key is missing/],
    [forgedId, keyring, /receipt ID mismatch/],
    [{ ...receipt, role: 'other' }, keyring, /Malformed V5 exchange receipt/],
    [receipt, dup, /signing key is missing/],
    [receipt, badPub, /signing key is missing/],
    [
      { ...receipt, signature: Array.from(receipt.signature) },
      keyring,
      /signature is malformed/,
    ],
  ];
  for (const [r, k, pattern] of cases) {
    await assert.rejects(() => verify(r, k, NOW), pattern);
  }
});
