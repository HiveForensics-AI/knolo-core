import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:https';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeOfferV1,
  signKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import { httpsJson } from '../dist/http.js';
import { partialPath } from '../dist/paths.js';
import {
  loadExchangeConfig,
  pullExchangeOffer,
  startExchangeServer,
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

function createTlsFixture(dir) {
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
  return {
    certPath,
    keyPath,
    cert: readFileSync(certPath),
    key: readFileSync(keyPath),
  };
}

async function makeEd25519Agent(dir, name, principal, keyId) {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const raw = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey));
  const pkcs8 = Buffer.from(
    await crypto.subtle.exportKey('pkcs8', pair.privateKey)
  );
  const b64 = pkcs8.toString('base64').replace(/.{1,64}/g, '$&\n');
  const pemPath = path.join(dir, `${principal}.pem`);
  writeFileSync(
    pemPath,
    `-----BEGIN PRIVATE KEY-----\n${b64}-----END PRIVATE KEY-----\n`
  );
  return {
    name,
    principal,
    keyId,
    privateKey: pair.privateKey,
    pemPath,
    publicKeyBase64: raw.toString('base64'),
  };
}

function writeExchangeConfig(
  dir,
  { tls, selfAgent, allAgents, peers, adminToken, senders }
) {
  const keyringPath = path.join(dir, 'keyring.json');
  writeFileSync(
    keyringPath,
    JSON.stringify({
      version: 'knowledge-keyring-v1',
      keyringRoot: `sha256-${'ab'.repeat(32)}`,
      keys: allAgents.map((a) => ({
        keyId: a.keyId,
        principal: a.principal,
        publicKey: a.publicKeyBase64,
      })),
    })
  );
  const storePath = path.join(dir, 'store');
  mkdirSync(storePath, { recursive: true });
  const cfgPath = path.join(dir, 'exchange.json');
  writeFileSync(
    cfgPath,
    JSON.stringify({
      identity: {
        principal: selfAgent.principal,
        keyId: selfAgent.keyId,
        privateKeyPath: selfAgent.pemPath,
        keyringPath,
      },
      listen: '127.0.0.1:0',
      ...(adminToken ? { adminToken } : {}),
      tls: { cert: tls.certPath, key: tls.keyPath, ca: tls.certPath },
      store: storePath,
      peers,
      policy: {
        receive: {
          senders,
          kinds: ['knowledge-image'],
          maxBytes: 10 * 1024 * 1024,
          namespaces: [],
        },
        adopt: 'deny',
      },
    })
  );
  return loadExchangeConfig(cfgPath);
}

test('configured adminToken is enforced on loopback POST /v1/offers', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-ex-admin-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tls = createTlsFixture(dir);
  const self = await makeEd25519Agent(dir, 'self', 'agent-self', 'self-1');
  const config = writeExchangeConfig(dir, {
    tls,
    selfAgent: self,
    allAgents: [self],
    peers: {},
    adminToken: 'secret-loopback-token',
    senders: [self.principal],
  });
  const server = await startExchangeServer(config, { homeDir: dir });
  t.after(() => server.close());

  const unauth = await httpsJson(`${server.url}/v1/offers`, {
    method: 'POST',
    body: new Uint8Array([0xa0]),
    headers: { 'content-type': 'application/cbor' },
    caPath: tls.certPath,
  });
  assert.equal(unauth.status, 401);

  const wrong = await httpsJson(`${server.url}/v1/offers`, {
    method: 'POST',
    body: new Uint8Array([0xa0]),
    headers: {
      'content-type': 'application/cbor',
      authorization: 'Bearer wrong-token',
    },
    caPath: tls.certPath,
  });
  assert.equal(wrong.status, 401);
});

test('pullExchangeOffer binds configured peer principal, rejects credentials/query URLs, and rejects 3xx/bad-206/oversized blob responses without corrupting partial files', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-ex-client-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tls = createTlsFixture(dir);
  const recv = await makeEd25519Agent(dir, 'recv', 'agent-recv', 'recv-1');
  const alice = await makeEd25519Agent(dir, 'alice', 'agent-alice', 'alice-1');
  const mallory = await makeEd25519Agent(
    dir,
    'mallory',
    'agent-mallory',
    'mallory-1'
  );

  const imgBytes = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello exchange transport'),
        meta: { scope: 'docs' },
      },
    ],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(imgBytes);
  const now = 10_000;

  const makeOffer = async (signer, nonceByte) => {
    const offer = await signKnowledgeExchangeOfferWithEd25519(
      createKnowledgeExchangeOfferV1({
        sender: signer.principal,
        recipient: recv.principal,
        artifactKind: 'knowledge-image',
        sha256: described.sha256,
        stateRoot: described.stateRoot,
        sizeBytes: described.sizeBytes,
        algorithm: 'Ed25519',
        keyId: signer.keyId,
        keyringRoot: `sha256-${'ab'.repeat(32)}`,
        nonce: new Uint8Array(16).fill(nonceByte),
        issuedAt: now,
        expiresAt: now + 60_000,
      }),
      signer.privateKey,
      globalThis.crypto
    );
    return { offer, wire: encodeKnowledgeExchangeOfferV1(offer) };
  };

  const aliceOffer = await makeOffer(alice, 1);
  const malloryOffer = await makeOffer(mallory, 2);

  let mode = 'mallory-offer';
  const mockServer = createServer({ cert: tls.cert, key: tls.key }, (req, res) => {
    req.resume();
    if (req.method === 'GET' && req.url?.startsWith('/v1/offers/')) {
      const wire = mode === 'mallory-offer' ? malloryOffer.wire : aliceOffer.wire;
      res.writeHead(200, { 'content-type': 'application/cbor' });
      res.end(Buffer.from(wire));
      return;
    }
    if (req.method === 'POST' && req.url?.endsWith('/decision')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ decisionId: 'ok' }));
      return;
    }
    if (req.method === 'GET' && req.url?.startsWith('/v1/blobs/')) {
      if (mode === 'redirect') {
        res.writeHead(302, { location: 'https://evil.example/blob' });
        res.end();
        return;
      }
      if (mode === 'bad-206') {
        res.writeHead(206, {
          'content-type': 'application/octet-stream',
          'content-range': `bytes 0-${imgBytes.length - 1}/${imgBytes.length}`,
          'content-length': String(imgBytes.length),
        });
        res.end(Buffer.from(imgBytes));
        return;
      }
      if (mode === 'oversized-cl') {
        res.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-length': String(imgBytes.length + 100),
        });
        res.end(Buffer.from(imgBytes));
        return;
      }
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => mockServer.close(resolve)));
  const port = mockServer.address().port;
  const peerUrl = `https://127.0.0.1:${port}`;

  const config = writeExchangeConfig(dir, {
    tls,
    selfAgent: recv,
    allAgents: [recv, alice, mallory],
    peers: {
      [alice.principal]: {
        principal: alice.principal,
        keyId: alice.keyId,
        url: peerUrl,
      },
      [mallory.principal]: {
        principal: mallory.principal,
        keyId: mallory.keyId,
        url: peerUrl,
      },
    },
    senders: [alice.principal, mallory.principal],
  });

  // 1. Direct URL with credentials/query/fragment fails closed.
  for (const badUrl of [
    `https://user:pass@127.0.0.1:${port}`,
    `https://127.0.0.1:${port}?x=1`,
    `https://127.0.0.1:${port}#frag`,
  ]) {
    await assert.rejects(
      () =>
        pullExchangeOffer(config, {
          offerId: aliceOffer.offer.offerId,
          from: badUrl,
          now,
          homeDir: dir,
        }),
      /must be https/i
    );
  }

  // 2. Configured peer 'agent-alice' serving Mallory's signed offer fails sender-peer binding.
  mode = 'mallory-offer';
  await assert.rejects(
    () =>
      pullExchangeOffer(config, {
        offerId: malloryOffer.offer.offerId,
        from: alice.principal,
        now,
        homeDir: dir,
      }),
    /sender does not match configured peer/i
  );

  // 3. 3xx redirect, mismatched 206 Content-Range, and oversized Content-Length reject without corrupting partial file.
  const partialFile = partialPath(dir, aliceOffer.offer.offerId);
  mkdirSync(path.dirname(partialFile), { recursive: true });
  const seedPrefix = Buffer.from(imgBytes.subarray(0, 16));
  writeFileSync(partialFile, seedPrefix);

  for (const nextMode of ['redirect', 'bad-206', 'oversized-cl']) {
    mode = nextMode;
    await assert.rejects(() =>
      pullExchangeOffer(config, {
        offerId: aliceOffer.offer.offerId,
        from: alice.principal,
        now,
        homeDir: dir,
      })
    );
    assert.deepEqual(readFileSync(partialFile), seedPrefix);
  }
});
