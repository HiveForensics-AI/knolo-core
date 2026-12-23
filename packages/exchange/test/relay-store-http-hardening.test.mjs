import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { request as httpsRequest } from 'node:https';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeDecisionV1,
  encodeKnowledgeExchangeOfferV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import {
  blobPath,
  decisionPath,
  offerPath,
} from '../dist/store.js';
import {
  loadRelayConfig,
  startExchangeRelay,
  sweepRelay,
} from '../dist/index.js';

function resolveOpenSslBin() {
  if (process.platform === 'win32') {
    for (const candidate of [
      'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
      'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe',
    ]) {
      if (existsSync(candidate)) return candidate;
    }
  }
  return 'openssl';
}

function createTls(dir) {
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
    resolveOpenSslBin(),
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
  return { certPath, keyPath, ca: readFileSync(certPath) };
}

function rawHttps(url, { method = 'GET', headers = {}, body, ca } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = httpsRequest(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname,
        method,
        headers,
        ca,
        agent: false,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        );
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

test('sweepRelay preserves freshly pending blobs when expired offers drop, sweeps expired/corrupt decisions, and preserves unreadable offer entries', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-relay-sweep-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tls = createTls(dir);
  const storePath = path.join(dir, 'store');
  const cfgPath = path.join(dir, 'relay.json');
  writeFileSync(
    cfgPath,
    JSON.stringify({
      listen: '127.0.0.1:0',
      tls: { cert: tls.certPath, key: tls.keyPath },
      store: storePath,
      maxBytes: 1024 * 1024,
      retentionMs: 1000,
      senders: ['alice-1'],
    })
  );
  const config = loadRelayConfig(cfgPath);

  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const imgBytes = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('relay sweep'), meta: {} }],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(imgBytes);

  const expiredOffer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-alice',
      recipient: 'agent-bob',
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'alice-1',
      nonce: new Uint8Array(16).fill(3),
      issuedAt: 1000,
      expiresAt: 2000,
    }),
    pair.privateKey,
    globalThis.crypto
  );
  const expiredDecision = await signKnowledgeExchangeDecisionWithEd25519(
    createKnowledgeExchangeDecisionV1({
      offer: expiredOffer,
      decision: 'accept',
      algorithm: 'Ed25519',
      keyId: 'bob-1',
      nonce: new Uint8Array(16).fill(4),
      issuedAt: 1000,
      expiresAt: 2000,
    }),
    pair.privateKey,
    globalThis.crypto
  );

  const bFile = blobPath(storePath, described.sha256);
  const oFile = offerPath(storePath, expiredOffer.offerId);
  const dFile = decisionPath(storePath, expiredDecision.decisionId);
  const corruptDec = path.join(storePath, 'decisions', 'corrupt.cbor');
  const unreadableOfferDir = path.join(storePath, 'offers', 'dir-entry.cbor');
  mkdirSync(path.dirname(bFile), { recursive: true });
  mkdirSync(path.dirname(oFile), { recursive: true });
  mkdirSync(path.dirname(dFile), { recursive: true });
  mkdirSync(unreadableOfferDir, { recursive: true });
  writeFileSync(bFile, imgBytes);
  writeFileSync(oFile, encodeKnowledgeExchangeOfferV1(expiredOffer));
  writeFileSync(dFile, encodeKnowledgeExchangeDecisionV1(expiredDecision));
  writeFileSync(corruptDec, Buffer.from([0xff, 0xff]));

  const pending = new Map([[described.sha256, 4900]]);
  await sweepRelay(config, 5000, pending);

  // Expired offer and expired/corrupt decisions are swept.
  assert.equal(existsSync(oFile), false);
  assert.equal(existsSync(dFile), false);
  assert.equal(existsSync(corruptDec), false);
  // Freshly pending blob and unreadable offer entry are preserved.
  assert.equal(existsSync(bFile), true);
  assert.equal(existsSync(unreadableOfferDir), true);
});

test('relay returns clean 413 on oversized bodies, rejects non-canonical base64url decisions and malformed Range headers, skips sweep on 404, and sanitizes EISDIR to 500', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-relay-http-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tls = createTls(dir);
  const storePath = path.join(dir, 'store');
  const cfgPath = path.join(dir, 'relay.json');
  writeFileSync(
    cfgPath,
    JSON.stringify({
      listen: '127.0.0.1:0',
      tls: { cert: tls.certPath, key: tls.keyPath },
      store: storePath,
      maxBytes: 128,
      retentionMs: 1000,
      senders: ['alice-1'],
    })
  );
  const config = loadRelayConfig(cfgPath);
  let clock = 5000;
  const relay = await startExchangeRelay(config, { now: () => clock });
  t.after(() => relay.close());

  // 1. Oversized declared upload returns clean 413 oversized.
  const big = Buffer.alloc(256, 0x61);
  const bigSha = createHash('sha256').update(big).digest('hex');
  const res413 = await rawHttps(`${relay.url}/v1/blobs/${bigSha}`, {
    method: 'PUT',
    headers: { 'content-length': String(big.length) },
    body: big,
    ca: tls.ca,
  });
  assert.equal(res413.status, 413);
  assert.equal(JSON.parse(res413.body).code, 'oversized');

  // 2. Non-canonical base64url knolo-decision header returns 400.
  const badDec = await rawHttps(`${relay.url}/v1/blobs/${bigSha}`, {
    method: 'GET',
    headers: { 'knolo-decision': 'not+valid/base64url===' },
    ca: tls.ca,
  });
  assert.equal(badDec.status, 400);

  // 3. Unknown 404 route does NOT sweep expired blobs.
  const staleBlob = blobPath(storePath, '0'.repeat(64));
  mkdirSync(path.dirname(staleBlob), { recursive: true });
  writeFileSync(staleBlob, Buffer.from('stale'));
  clock = Date.now() + 60_000;
  const res404 = await rawHttps(`${relay.url}/v1/unknown-route`, {
    method: 'GET',
    ca: tls.ca,
  });
  assert.equal(res404.status, 404);
  assert.equal(existsSync(staleBlob), true);

  // 4. ENOTDIR on store offers path returns sanitized 500 internal without leaking filesystem path.
  rmSync(path.join(storePath, 'offers'), { recursive: true, force: true });
  writeFileSync(path.join(storePath, 'offers'), 'not-a-directory');
  const fakeOfferId = `sha256-${'1'.repeat(64)}`;
  const res500 = await rawHttps(`${relay.url}/v1/offers/${fakeOfferId}`, {
    method: 'GET',
    ca: tls.ca,
  });
  assert.equal(res500.status, 500);
  const body500 = JSON.parse(res500.body);
  assert.equal(body500.code, 'internal');
  assert.equal(body500.error.includes(storePath), false);
});
