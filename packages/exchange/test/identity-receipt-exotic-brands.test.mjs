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

async function makeSignedFixture() {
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
  return { keyring, receipt };
}

function makeExoticObjects() {
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const reparentedError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  const taggedOwnError = Object.defineProperty(
    new Error('boom'),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const taggedProtoError = Object.setPrototypeOf(new Error('boom'), {
    [Symbol.toStringTag]: 'Object',
  });
  const taggedPlain = Object.defineProperty({}, Symbol.toStringTag, {
    value: 'Custom',
    configurable: true,
  });

  const reparented = [
    Object.setPrototypeOf(new Date(), Object.prototype),
    Object.setPrototypeOf(new Map(), Object.prototype),
    Object.setPrototypeOf(new Set(), Object.prototype),
    Object.setPrototypeOf(/abc/g, Object.prototype),
    Object.setPrototypeOf(new WeakMap(), Object.prototype),
    Object.setPrototypeOf(new WeakSet(), Object.prototype),
    Object.setPrototypeOf(Promise.resolve(), Object.prototype),
    Object.setPrototypeOf(new ArrayBuffer(4), Object.prototype),
    Object.setPrototypeOf(new DataView(new ArrayBuffer(4)), Object.prototype),
    Object.setPrototypeOf(new Uint8Array(4), Object.prototype),
    Object.setPrototypeOf(new Boolean(true), Object.prototype),
    Object.setPrototypeOf(new Number(1), Object.prototype),
    Object.setPrototypeOf(new String('x'), Object.prototype),
    Object.setPrototypeOf(Object(Symbol('s')), Object.prototype),
    Object.setPrototypeOf(Object(1n), Object.prototype),
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
  ];

  return [
    new Date(),
    new Map(),
    new Set(),
    /abc/g,
    new Error('boom'),
    strippedError,
    reparentedError,
    taggedOwnError,
    taggedProtoError,
    taggedPlain,
    ...reparented,
  ];
}

test('verifyExchangeReceiptSignature rejects exotic built-ins and prototype-stripped Errors for receipt, keyring, and key entries', async () => {
  const { keyring, receipt } = await makeSignedFixture();

  for (const target of makeExoticObjects()) {
    const forgedReceipt = Object.assign(target, receipt);
    await assert.rejects(
      () => verifyExchangeReceiptSignature(forgedReceipt, keyring, NOW),
      /Malformed V5 exchange receipt/
    );
  }

  for (const target of makeExoticObjects()) {
    const forgedKeyring = Object.assign(target, {
      keys: [keyring.keys[0]],
    });
    await assert.rejects(
      () => verifyExchangeReceiptSignature(receipt, forgedKeyring, NOW),
      /V5 exchange receipt signing key is missing/
    );
  }

  for (const target of makeExoticObjects()) {
    const forgedKeyEntry = Object.assign(target, keyring.keys[0]);
    await assert.rejects(
      () =>
        verifyExchangeReceiptSignature(
          receipt,
          { keys: [forgedKeyEntry] },
          NOW
        ),
      /V5 exchange keyring key is malformed/
    );
  }
});

test('verifyExchangeReceiptSignature accepts null-prototype plain records and does not invoke ordinary getters during brand checks', async () => {
  const { keyring, receipt } = await makeSignedFixture();

  const nullReceipt = Object.assign(Object.create(null), receipt);
  const nullKeyEntry = Object.assign(Object.create(null), keyring.keys[0]);
  const nullKeyring = Object.assign(Object.create(null), {
    keys: [nullKeyEntry],
  });
  await verifyExchangeReceiptSignature(nullReceipt, nullKeyring, NOW);

  let policyReads = 0;
  const getterReceipt = { ...receipt };
  Object.defineProperty(getterReceipt, 'policy', {
    enumerable: true,
    get() {
      policyReads += 1;
      return receipt.policy;
    },
  });
  await verifyExchangeReceiptSignature(getterReceipt, keyring, NOW);
  assert.equal(policyReads, 1);
});
