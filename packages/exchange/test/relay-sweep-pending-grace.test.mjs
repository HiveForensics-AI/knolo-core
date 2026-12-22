import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeOfferV1,
  signKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import { httpsJson } from '../dist/http.js';
import { startExchangeRelay, sweepRelay } from '../dist/index.js';

const NOW = 1_700_000_000_000;
const KEYRING_ROOT = `sha256-${'ab'.repeat(32)}`;

function resolveOpenSslBinary() {
  if (process.platform !== 'win32') return 'openssl';
  const candidates = [
    path.join(
      process.env.ProgramFiles ?? 'C:\\Program Files',
      'Git',
      'usr',
      'bin',
      'openssl.exe'
    ),
    path.join(
      process.env.ProgramFiles ?? 'C:\\Program Files',
      'Git',
      'mingw64',
      'bin',
      'openssl.exe'
    ),
    'openssl.exe',
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? 'openssl';
}

function createSelfSignedCert(dir) {
  const certPath = path.join(dir, 'tls.crt');
  const keyPath = path.join(dir, 'tls.key');
  writeFileSync(
    path.join(dir, 'san.cnf'),
    [
      '[req]',
      'distinguished_name = req_distinguished_name',
      'x509_extensions = v3_req',
      'prompt = no',
      '[req_distinguished_name]',
      'CN = localhost',
      '[v3_req]',
      'subjectAltName = DNS:localhost,IP:127.0.0.1',
      'basicConstraints = CA:FALSE',
      'keyUsage = digitalSignature,keyEncipherment',
      'extendedKeyUsage = serverAuth',
      '',
    ].join('\n')
  );
  execFileSync(
    resolveOpenSslBinary(),
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-sha256',
      '-days',
      '2',
      '-nodes',
      '-keyout',
      'tls.key',
      '-out',
      'tls.crt',
      '-config',
      'san.cnf',
      '-extensions',
      'v3_req',
    ],
    { cwd: dir, stdio: 'pipe' }
  );
  return { certPath, keyPath };
}

async function createSignedOffer(
  privateKey,
  described,
  { issuedAt, expiresAt, nonceByte }
) {
  return signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'agent-a-1',
      keyringRoot: KEYRING_ROOT,
      nonce: new Uint8Array(16).fill(nonceByte),
      issuedAt,
      expiresAt,
    }),
    privateKey,
    globalThis.crypto
  );
}

test('sweepRelay preserves a pending blob within upload grace when an expired offer for the same sha256 is dropped', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-relay-sweep-grace-'));
  try {
    const storePath = path.join(dir, 'store');
    mkdirSync(path.join(storePath, 'offers'), { recursive: true });
    mkdirSync(path.join(storePath, 'blobs'), { recursive: true });

    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
      'sign',
      'verify',
    ]);
    const bytes = createKnowledgeImageV5({
      objects: [
        {
          kind: 'metadata',
          bytes: new TextEncoder().encode('relay-sweep-pending-grace'),
          meta: {},
        },
      ],
    }).bytes;
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const blobFile = path.join(storePath, 'blobs', `${described.sha256}.knolo`);
    writeFileSync(blobFile, bytes);

    const offer1 = await createSignedOffer(pair.privateKey, described, {
      issuedAt: NOW,
      expiresAt: NOW + 10_000,
      nonceByte: 1,
    });
    const offer1File = path.join(storePath, 'offers', `${offer1.offerId}.cbor`);
    writeFileSync(offer1File, encodeKnowledgeExchangeOfferV1(offer1));

    const config = {
      configPath: path.join(dir, 'relay.json'),
      listen: { host: '127.0.0.1', port: 0 },
      tls: {
        certPath: path.join(dir, 'tls.crt'),
        keyPath: path.join(dir, 'tls.key'),
      },
      storePath,
      maxBytes: 1_000_000,
      retentionMs: 1_000,
      senders: ['agent-a-1'],
    };

    const pending = new Map([[described.sha256, NOW + 10_500]]);
    await sweepRelay(config, NOW + 11_000, pending);
    assert.equal(existsSync(offer1File), false);
    assert.equal(existsSync(blobFile), true);

    // Once past UPLOAD_GRACE_MS (30_000 ms), dropping an expired offer removes the blob too.
    const offer2 = await createSignedOffer(pair.privateKey, described, {
      issuedAt: NOW,
      expiresAt: NOW + 10_000,
      nonceByte: 2,
    });
    const offer2File = path.join(storePath, 'offers', `${offer2.offerId}.cbor`);
    writeFileSync(offer2File, encodeKnowledgeExchangeOfferV1(offer2));
    await sweepRelay(config, NOW + 40_500, pending);
    assert.equal(existsSync(offer2File), false);
    assert.equal(existsSync(blobFile), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('startExchangeRelay retains a re-uploaded pending blob when an older offer expires between PUT blob and POST offer', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-relay-http-grace-'));
  const tls = createSelfSignedCert(dir);
  const storePath = path.join(dir, 'store');
  let currentNow = NOW;
  const relay = await startExchangeRelay(
    {
      configPath: path.join(dir, 'relay.json'),
      listen: { host: '127.0.0.1', port: 0 },
      tls,
      storePath,
      maxBytes: 1_000_000,
      retentionMs: 1_000,
      senders: ['agent-a-1'],
    },
    { now: () => currentNow }
  );

  try {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
      'sign',
      'verify',
    ]);
    const bytes = createKnowledgeImageV5({
      objects: [
        {
          kind: 'metadata',
          bytes: new TextEncoder().encode('relay-http-pending-grace'),
          meta: {},
        },
      ],
    }).bytes;
    const described = describeKnowledgeExchangeArtifactV1(bytes);

    const put1 = await httpsJson(`${relay.url}/v1/blobs/${described.sha256}`, {
      method: 'PUT',
      body: bytes,
      headers: { 'content-type': 'application/octet-stream' },
      caPath: tls.certPath,
    });
    assert.equal(put1.status, 201);

    const offer1 = await createSignedOffer(pair.privateKey, described, {
      issuedAt: NOW,
      expiresAt: NOW + 10_000,
      nonceByte: 3,
    });
    const post1 = await httpsJson(`${relay.url}/v1/offers`, {
      method: 'POST',
      body: encodeKnowledgeExchangeOfferV1(offer1),
      headers: { 'content-type': 'application/cbor' },
      caPath: tls.certPath,
    });
    assert.equal(post1.status, 201);

    // Re-upload the same blob while offer1 is still inside retentionMs.
    currentNow = NOW + 10_500;
    const put2 = await httpsJson(`${relay.url}/v1/blobs/${described.sha256}`, {
      method: 'PUT',
      body: bytes,
      headers: { 'content-type': 'application/octet-stream' },
      caPath: tls.certPath,
    });
    assert.equal(put2.status, 201);

    // Offer1 reaches expiresAt + retentionMs (NOW + 11_000), while put2 is 500ms old.
    currentNow = NOW + 11_000;
    const offer2 = await createSignedOffer(pair.privateKey, described, {
      issuedAt: NOW + 11_000,
      expiresAt: NOW + 30_000,
      nonceByte: 4,
    });
    const post2 = await httpsJson(`${relay.url}/v1/offers`, {
      method: 'POST',
      body: encodeKnowledgeExchangeOfferV1(offer2),
      headers: { 'content-type': 'application/cbor' },
      caPath: tls.certPath,
    });
    assert.equal(post2.status, 201);
    assert.equal(
      existsSync(path.join(storePath, 'offers', `${offer1.offerId}.cbor`)),
      false
    );
    assert.equal(
      existsSync(path.join(storePath, 'blobs', `${described.sha256}.knolo`)),
      true
    );

    const getOffer2 = await httpsJson(
      `${relay.url}/v1/offers/${offer2.offerId}`,
      { method: 'GET', caPath: tls.certPath }
    );
    assert.equal(getOffer2.status, 200);
  } finally {
    await relay.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
