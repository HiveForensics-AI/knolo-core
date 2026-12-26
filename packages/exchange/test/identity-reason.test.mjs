import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
} from '@knolo/core';
import {
  loadExchangeIdentity,
  verifyExchangeReceiptSignature,
} from '../dist/identity.js';

const NOW = 1_700_000_000_000;
const HEX64 = 'a'.repeat(64);

async function makeSignedReceiptFixture() {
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
  return { pair, pub, keyring, receipt };
}

test('loadExchangeIdentity names which identity or keyring field is invalid', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-exchange-id-reason-'));
  try {
    const keyringPath = join(dir, 'keyring.json');
    const keyPath = join(dir, 'key.pem');

    await assert.rejects(
      () =>
        loadExchangeIdentity({
          identity: {
            principal: '',
            keyId: 'k1',
            keyringPath,
            privateKeyPath: keyPath,
          },
        }),
      /V5 exchange keyring field is malformed\. identity\.principal must be a non-empty string\./
    );

    writeFileSync(
      keyringPath,
      JSON.stringify({
        keys: [{ principal: 'agent-a', keyId: '', publicKey: 'AAAA' }],
      }),
      'utf8'
    );
    await assert.rejects(
      () =>
        loadExchangeIdentity({
          identity: {
            principal: 'agent-a',
            keyId: 'k1',
            keyringPath,
            privateKeyPath: keyPath,
          },
        }),
      /V5 exchange keyring field is malformed\. keys\[0\]\.keyId must be a non-empty string\./
    );

    writeFileSync(
      keyringPath,
      JSON.stringify({
        keys: [
          {
            principal: 'agent-a',
            keyId: 'k1',
            publicKey: Buffer.alloc(16, 1).toString('base64'),
          },
        ],
      }),
      'utf8'
    );
    await assert.rejects(
      () =>
        loadExchangeIdentity({
          identity: {
            principal: 'agent-a',
            keyId: 'k1',
            keyringPath,
            privateKeyPath: keyPath,
          },
        }),
      /V5 exchange keyring public key must be 32 bytes\. keys\[0\]\.publicKey decoded to 16 bytes\./
    );

    writeFileSync(
      keyringPath,
      JSON.stringify({
        keys: [
          {
            principal: 'agent-a',
            keyId: 'k1',
            publicKey: Buffer.alloc(32, 1).toString('base64'),
            notBefore: 500,
            notAfter: 500,
          },
        ],
      }),
      'utf8'
    );
    await assert.rejects(
      () =>
        loadExchangeIdentity({
          identity: {
            principal: 'agent-a',
            keyId: 'k1',
            keyringPath,
            privateKeyPath: keyPath,
          },
        }),
      /V5 exchange keyring notBefore must be before notAfter\. keys\[0\]\.notBefore \(500\) >= notAfter \(500\)\./
    );

    writeFileSync(
      keyringPath,
      JSON.stringify({
        keys: [
          {
            principal: 'other-agent',
            keyId: 'k1',
            publicKey: Buffer.alloc(32, 1).toString('base64'),
          },
        ],
      }),
      'utf8'
    );
    await assert.rejects(
      () =>
        loadExchangeIdentity({
          identity: {
            principal: 'agent-a',
            keyId: 'k1',
            keyringPath,
            privateKeyPath: keyPath,
          },
        }),
      /V5 exchange identity key is missing from the keyring\. No key found for agent-a\/k1\./
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('verifyExchangeReceiptSignature names which keyring, window, or signature field failed', async () => {
  const { pub, keyring, receipt } = await makeSignedReceiptFixture();

  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, null, NOW),
    /V5 exchange receipt signing key is missing\. keyring must be an object\./
  );

  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, { keys: 'bad' }, NOW),
    /V5 exchange receipt signing key is missing\. keyring\.keys must be an array\./
  );

  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, keyring, NOW - 1),
    /V5 exchange receipt is outside its validity window\. now \(.+\) is before issuedAt/
  );

  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, keyring, NOW + 60_000),
    /V5 exchange receipt is outside its validity window\. now \(.+\) is at or after expiresAt/
  );

  await assert.rejects(
    () =>
      verifyExchangeReceiptSignature(
        { ...receipt, algorithm: 'RSA' },
        keyring,
        NOW
      ),
    /V5 exchange receipt signature is malformed\. algorithm must be "Ed25519"\./
  );

  await assert.rejects(
    () =>
      verifyExchangeReceiptSignature(
        { ...receipt, signature: new Uint8Array(10) },
        keyring,
        NOW
      ),
    /V5 exchange receipt signature is malformed\. signature must be a 64-byte Uint8Array\./
  );

  const sparseKeys = new Array(1);
  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, { keys: sparseKeys }, NOW),
    /V5 exchange keyring keys must not be sparse\. keys\[0\] must not be a sparse hole\./
  );

  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, { keys: [null] }, NOW),
    /V5 exchange keyring key is malformed\. keys\[0\] must be an object\./
  );

  await assert.rejects(
    () =>
      verifyExchangeReceiptSignature(
        receipt,
        {
          keys: [
            {
              principal: 'agent-a',
              keyId: 'k1',
              publicKey: new Uint8Array(16),
            },
          ],
        },
        NOW
      ),
    /V5 exchange receipt signing key is missing\. matching key publicKey must be a 32-byte Uint8Array\./
  );

  // Sanitize hostile signer / keyId strings in missing-key errors
  await assert.rejects(
    () =>
      verifyExchangeReceiptSignature(
        {
          ...receipt,
          keyId: 'bad\n\x1b[31mkey',
        },
        { keys: [{ principal: 'agent-a', keyId: 'k1', publicKey: pub }] },
        NOW
      ),
    (err) => {
      assert.match(
        err.message,
        /V5 exchange receipt signing key is missing|signature|keyId/i
      );
      assert.ok(!err.message.includes('\n'));
      assert.ok(!err.message.includes('\x1b'));
      return true;
    }
  );
});
