import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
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

async function makeSignedFixture(issuedAt = NOW, expiresAt = NOW + 60_000) {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const pub = new Uint8Array(
    await crypto.subtle.exportKey('raw', pair.publicKey)
  );
  const pkcs8 = Buffer.from(
    await crypto.subtle.exportKey('pkcs8', pair.privateKey)
  );
  const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8.toString('base64')}\n-----END PRIVATE KEY-----\n`;
  const keyring = {
    keys: [{ principal: 'agent-a', keyId: 'k1', publicKey: pub }],
  };
  const base = {
    algorithm: 'Ed25519',
    keyId: 'k1',
    issuedAt,
    expiresAt,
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
  return { pair, pub, pem, keyring, receipt };
}

test('verifyExchangeReceiptSignature snapshots receipt once, blocking expired-receipt getter TOCTOU and prototype inheritance', async () => {
  const { receipt, keyring } = await makeSignedFixture(1000, 2000);

  // Getter TOCTOU: returns future expiresAt on read 1 and signed expired value on reads 2-3.
  let reads = 0;
  const forged = { ...receipt };
  Object.defineProperty(forged, 'expiresAt', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 999_999 : 2000;
    },
  });
  await assert.rejects(
    () => verifyExchangeReceiptSignature(forged, keyring, 5000),
    /receipt ID mismatch|signature verification failed|validity window/
  );
  assert.equal(reads, 1);

  // Inherited prototype fields on receipt, keyring, and key entries must be rejected.
  await assert.rejects(
    () => verifyExchangeReceiptSignature(Object.create(receipt), keyring, 1500),
    /validity window|Malformed/
  );
  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, Object.create(keyring), 1500),
    /signing key is missing/
  );
  await assert.rejects(
    () =>
      verifyExchangeReceiptSignature(
        receipt,
        { keys: [Object.create(keyring.keys[0])] },
        1500
      ),
    /signing key is missing/
  );
});

test('verifyExchangeReceiptSignature rejects sparse keyring.keys, -0 timestamps, and detached buffers while supporting cross-realm Uint8Array', async () => {
  const { receipt, keyring } = await makeSignedFixture(0, 60_000);

  // Sparse keyring.keys array must fail closed.
  const sparseKeys = new Array(2);
  sparseKeys[0] = keyring.keys[0];
  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, { keys: sparseKeys }, 0),
    /sparse/
  );

  // Negative zero for now or key timestamps must be rejected.
  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, keyring, -0),
    /timestamp is invalid/
  );
  await assert.rejects(
    () =>
      verifyExchangeReceiptSignature(
        receipt,
        { keys: [{ ...keyring.keys[0], notBefore: -0 }] },
        0
      ),
    /notBefore is malformed/
  );

  // Detached signature and publicKey buffers must be rejected cleanly.
  const sigAb = receipt.signature.slice().buffer;
  const detachedSig = new Uint8Array(sigAb);
  structuredClone(sigAb, { transfer: [sigAb] });
  await assert.rejects(
    () =>
      verifyExchangeReceiptSignature(
        { ...receipt, signature: detachedSig },
        keyring,
        0
      ),
    /signature is malformed/
  );

  // Cross-realm Uint8Array for signature and publicKey remains valid.
  const crossSig = vm.runInNewContext('new Uint8Array(src)', {
    src: receipt.signature,
  });
  const crossPub = vm.runInNewContext('new Uint8Array(src)', {
    src: keyring.keys[0].publicKey,
  });
  await verifyExchangeReceiptSignature(
    { ...receipt, signature: crossSig },
    { keys: [{ ...keyring.keys[0], publicKey: crossPub }] },
    0
  );
});

test('loadExchangeIdentity rejects mismatched private/public keys, non-PRIVATE-KEY PEM labels, and blank keyring fields', async () => {
  const first = await makeSignedFixture();
  const second = await makeSignedFixture();
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-id-'));
  try {
    const keyringPath = path.join(dir, 'keyring.json');
    const keyPath = path.join(dir, 'key.pem');
    writeFileSync(
      keyringPath,
      JSON.stringify({
        keys: [
          {
            principal: 'agent-a',
            keyId: 'k1',
            publicKey: Buffer.from(first.pub).toString('base64'),
          },
        ],
      })
    );
    // Write second keypair's private key against first keypair's public key.
    writeFileSync(keyPath, second.pem);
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
      /does not match the keyring public key/
    );

    // Non-PRIVATE KEY PEM label must be rejected.
    writeFileSync(
      keyPath,
      first.pem.replaceAll('PRIVATE KEY', 'CERTIFICATE')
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
      /PEM is malformed/
    );

    // Blank principal/keyId in keyring JSON must be rejected.
    writeFileSync(
      keyringPath,
      JSON.stringify({
        keys: [
          {
            principal: '   ',
            keyId: 'k1',
            publicKey: Buffer.from(first.pub).toString('base64'),
          },
        ],
      })
    );
    writeFileSync(keyPath, first.pem);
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
      /keyring field is malformed/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
