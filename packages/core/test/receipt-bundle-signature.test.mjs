import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  canonicalCbor,
  KNOLO_RECEIPT_BUNDLE_KEYRING_VERSION,
  KNOLO_RECEIPT_BUNDLE_SIGNATURE_VERSION,
  signKnoloReceiptBundleV1,
  verifyKnoloReceiptBundleSignatureV1,
} from '../dist/index.js';

const { subtle } = webcrypto;
const issuer = generateKeyPairSync('ed25519');
const successor = generateKeyPairSync('ed25519');
const privateKey = await subtle.importKey(
  'pkcs8',
  issuer.privateKey.export({ format: 'der', type: 'pkcs8' }),
  'Ed25519',
  false,
  ['sign']
);
const bundle = Buffer.from('\uFEFF{"version":"knolo-receipt-bundle-v1"}\r\n');

function trustedKey(keyId, key) {
  return {
    keyId,
    publicKey: Buffer.from(
      key.export({ format: 'jwk' }).x,
      'base64url'
    ).toString('hex'),
  };
}

const issuerKey = trustedKey('issuer-1', issuer.publicKey);
const successorKey = trustedKey('issuer-2', successor.publicKey);

function keyring(...keys) {
  return { version: KNOLO_RECEIPT_BUNDLE_KEYRING_VERSION, keys };
}

test('portable receipt signature matches the conformance vector', async () => {
  const fixture = JSON.parse(
    await readFile(
      new URL(
        '../../../conformance/receipts/v1/signature.fixture.json',
        import.meta.url
      ),
      'utf8'
    )
  );
  const { version, algorithm, keyId, bundleSha256 } = fixture.signature;
  const encoded = canonicalCbor([version, algorithm, keyId, bundleSha256]);
  assert.equal(
    Buffer.from(encoded).toString('hex'),
    fixture.signaturePayloadHex
  );
  assert.deepEqual(
    await verifyKnoloReceiptBundleSignatureV1(
      Buffer.from(fixture.bundleHex, 'hex'),
      fixture.signature,
      fixture.keyring,
      { subtle }
    ),
    { status: 'verified', keyId }
  );
});

test('detached signature commits to the exact bytes and interoperates with Ed25519', async () => {
  const envelope = await signKnoloReceiptBundleV1(
    bundle,
    issuerKey.keyId,
    privateKey,
    { subtle }
  );
  const digest = 'sha256-' + createHash('sha256').update(bundle).digest('hex');
  const payload = canonicalCbor([
    KNOLO_RECEIPT_BUNDLE_SIGNATURE_VERSION,
    'Ed25519',
    issuerKey.keyId,
    digest,
  ]);
  assert.equal(envelope.bundleSha256, digest);
  assert.equal(
    envelope.signature,
    sign(null, payload, issuer.privateKey).toString('hex')
  );
  assert.deepEqual(
    await verifyKnoloReceiptBundleSignatureV1(
      bundle,
      envelope,
      keyring(issuerKey),
      { subtle }
    ),
    {
      status: 'verified',
      keyId: issuerKey.keyId,
    }
  );

  const modified = Buffer.from(bundle.toString('utf8').replace('\r\n', '\n'));
  await assert.rejects(
    verifyKnoloReceiptBundleSignatureV1(
      modified,
      envelope,
      keyring(issuerKey),
      { subtle }
    ),
    /byte digest mismatch/
  );
  const modifiedDigest =
    'sha256-' + createHash('sha256').update(modified).digest('hex');
  await assert.rejects(
    verifyKnoloReceiptBundleSignatureV1(
      modified,
      { ...envelope, bundleSha256: modifiedDigest },
      keyring(issuerKey),
      { subtle }
    ),
    /signature is invalid/
  );
  await assert.rejects(
    verifyKnoloReceiptBundleSignatureV1(
      bundle,
      { ...envelope, keyId: 'other-id' },
      keyring({ ...issuerKey, keyId: 'other-id' }),
      { subtle }
    ),
    /signature is invalid/
  );
});

test('verification rejects unsupported envelopes, ambiguous trust, and untrusted signers', async () => {
  const envelope = await signKnoloReceiptBundleV1(
    bundle,
    issuerKey.keyId,
    privateKey,
    { subtle }
  );
  for (const malformed of [
    null,
    { ...envelope, version: 'another-purpose-v1' },
    { ...envelope, algorithm: 'Ed448' },
    { ...envelope, keyId: ' issuer-1' },
    { ...envelope, signature: '00' },
    { ...envelope, publicKey: issuerKey.publicKey },
  ]) {
    await assert.rejects(
      verifyKnoloReceiptBundleSignatureV1(
        bundle,
        malformed,
        keyring(issuerKey),
        { subtle }
      ),
      /envelope is malformed/
    );
  }
  for (const [trust, reason] of [
    [keyring(successorKey), /not in the trusted keyring/],
    [
      keyring({ ...successorKey, keyId: issuerKey.keyId }),
      /signature is invalid/,
    ],
    [
      keyring(issuerKey, { ...successorKey, keyId: issuerKey.keyId }),
      /duplicate key identifier/,
    ],
    [
      keyring(issuerKey, { ...issuerKey, keyId: 'other-id' }),
      /duplicate public key/,
    ],
    [keyring({ ...issuerKey, notAfter: -1 }), /validity is malformed/],
    [keyring({ ...issuerKey, revokedAt: null }), /validity is malformed/],
    [
      keyring({ ...issuerKey, notBefore: 10, notAfter: 10 }),
      /validity is malformed/,
    ],
  ]) {
    await assert.rejects(
      verifyKnoloReceiptBundleSignatureV1(bundle, envelope, trust, { subtle }),
      reason
    );
  }
});

test('rotation keeps active historical keys and enforces verifier-time revocation', async () => {
  const first = await signKnoloReceiptBundleV1(
    bundle,
    issuerKey.keyId,
    privateKey,
    { subtle }
  );
  const successorPrivateKey = await subtle.importKey(
    'pkcs8',
    successor.privateKey.export({ format: 'der', type: 'pkcs8' }),
    'Ed25519',
    false,
    ['sign']
  );
  const second = await signKnoloReceiptBundleV1(
    bundle,
    successorKey.keyId,
    successorPrivateKey,
    { subtle }
  );
  const trust = keyring(
    { ...issuerKey, notAfter: 100, revokedAt: 95 },
    { ...successorKey, notBefore: 90 }
  );
  const verify = (signature, now, keys = trust) =>
    verifyKnoloReceiptBundleSignatureV1(bundle, signature, keys, {
      subtle,
      now,
    });
  await assert.rejects(verify(second, 89), /outside its validity window/);
  assert.equal((await verify(second, 90)).keyId, successorKey.keyId);
  assert.equal((await verify(first, 94)).keyId, issuerKey.keyId);
  await assert.rejects(verify(first, 95), /revoked/);
  assert.equal((await verify(second, 95)).keyId, successorKey.keyId);
  const expiring = keyring({ ...issuerKey, notAfter: 100 });
  assert.equal((await verify(first, 99, expiring)).keyId, issuerKey.keyId);
  await assert.rejects(
    verify(first, 100, expiring),
    /outside its validity window/
  );
});
