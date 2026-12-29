import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  encodeKnowledgeExchangeDecisionV1,
  encodeKnowledgeExchangeOfferV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import { httpsJson } from '../dist/http.js';
import { loadExchangeConfig } from '../dist/config.js';
import { loadExchangeIdentity } from '../dist/identity.js';
import {
  endpointHost,
  parseRange,
  startExchangeServer,
} from '../dist/server.js';
import { blobPath, offerPath } from '../dist/store.js';

const NOW = 1_700_000_000_000;
const KEYRING_ROOT = `sha256-${'ab'.repeat(32)}`;

function derLen(len) {
  if (len < 0x80) return Buffer.from([len]);
  const bytes = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag, content) {
  return Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
}

function derSeq(...items) {
  return derTag(0x30, Buffer.concat(items));
}

function derSet(...items) {
  return derTag(0x31, Buffer.concat(items));
}

function derInt(num) {
  const bytes = [];
  let n = num;
  if (n === 0) bytes.push(0);
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  if (bytes[0] & 0x80) bytes.unshift(0);
  return derTag(0x02, Buffer.from(bytes));
}

function derOid(oid) {
  const parts = oid.split('.').map(Number);
  const out = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i += 1) {
    let v = parts[i];
    const enc = [v & 0x7f];
    v >>= 7;
    while (v > 0) {
      enc.unshift(0x80 | (v & 0x7f));
      v >>= 7;
    }
    out.push(...enc);
  }
  return derTag(0x06, Buffer.from(out));
}

function derBitString(buf) {
  return derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
}

function derOctetString(buf) {
  return derTag(0x04, buf);
}

function derUtf8(str) {
  return derTag(0x0c, Buffer.from(str, 'utf8'));
}

function derUtcTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const s =
    pad(date.getUTCFullYear() % 100) +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z';
  return derTag(0x17, Buffer.from(s, 'ascii'));
}

function createSelfSignedLocalhostCert() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const keyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const sha256WithRsa = derSeq(
    derOid('1.2.840.113549.1.1.11'),
    derTag(0x05, Buffer.alloc(0))
  );
  const name = derSeq(derSet(derSeq(derOid('2.5.4.3'), derUtf8('localhost'))));
  const now = new Date(Date.now() - 60_000);
  const later = new Date(Date.now() + 30 * 86_400_000);
  const sanValue = derSeq(
    derTag(0x82, Buffer.from('localhost', 'ascii')),
    derTag(0x87, Buffer.from([127, 0, 0, 1]))
  );
  const sanExt = derSeq(derOid('2.5.29.17'), derOctetString(sanValue));
  const basicExt = derSeq(
    derOid('2.5.29.19'),
    derTag(0x01, Buffer.from([0xff])),
    derOctetString(derSeq(derTag(0x01, Buffer.from([0xff]))))
  );
  const extensions = derTag(0xa3, derSeq(basicExt, sanExt));
  const tbs = derSeq(
    derTag(0xa0, derInt(2)),
    derInt(1),
    sha256WithRsa,
    name,
    derSeq(derUtcTime(now), derUtcTime(later)),
    name,
    spki,
    extensions
  );
  const signature = sign('sha256', tbs, privateKey);
  const certDer = derSeq(tbs, sha256WithRsa, derBitString(signature));
  const b64 = certDer
    .toString('base64')
    .match(/.{1,64}/g)
    .join('\n');
  return {
    certPem: `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`,
    keyPem,
  };
}

async function createTlsAndKeys(root) {
  const cert = path.join(root, 'tls.crt');
  const key = path.join(root, 'tls.key');
  const { certPem, keyPem } = createSelfSignedLocalhostCert();
  writeFileSync(cert, certPem);
  writeFileSync(key, keyPem);
  const agents = ['agent-a', 'agent-b'];
  const keys = {};
  const pems = {};
  for (const principal of agents) {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
      'sign',
      'verify',
    ]);
    const raw = Buffer.from(
      await crypto.subtle.exportKey('raw', pair.publicKey)
    );
    const pkcs8 = Buffer.from(
      await crypto.subtle.exportKey('pkcs8', pair.privateKey)
    );
    const pem = path.join(root, `${principal}.pem`);
    writeFileSync(
      pem,
      `-----BEGIN PRIVATE KEY-----\n${pkcs8.toString('base64')}\n-----END PRIVATE KEY-----\n`
    );
    keys[principal] = raw.toString('base64');
    pems[principal] = pem;
  }
  const keyring = path.join(root, 'keyring.json');
  writeFileSync(
    keyring,
    JSON.stringify({
      keyringRoot: KEYRING_ROOT,
      keys: agents.map((principal) => ({
        principal,
        keyId: `${principal}-1`,
        publicKey: keys[principal],
      })),
    })
  );
  return { cert, key, pems, keyring };
}

test('W8-BUG-01: parseRange fails closed with 416 on revoked Proxy, sparse array, and -0 size', () => {
  const { proxy: revoked, revoke } = Proxy.revocable([], {});
  revoke();

  assert.throws(
    () => parseRange(revoked, 100),
    (err) => err instanceof Error && err.status === 416 && err.code === 'range'
  );

  const sparse = new Array(1);
  assert.throws(
    () => parseRange(sparse, 100),
    (err) => err instanceof Error && err.status === 416 && err.code === 'range'
  );

  assert.throws(
    () => parseRange('bytes=0-1', -0),
    (err) => err instanceof Error && err.status === 416 && err.code === 'range'
  );

  assert.deepEqual(parseRange(['bytes=1-5'], 10), { start: 1, end: 5 });
});

test('W8-BUG-01: endpointHost strips IPv6 zone IDs and rejects invalid host strings', () => {
  assert.equal(endpointHost('0.0.0.0'), '127.0.0.1');
  assert.equal(endpointHost('::'), '[::1]');
  assert.equal(endpointHost('::1'), '[::1]');
  assert.equal(endpointHost('::%lo0'), '[::1]');
  assert.equal(endpointHost('::1%lo0'), '[::1]');
  assert.equal(endpointHost('fe80::1%eth0'), '[fe80::1]');
  assert.equal(endpointHost('[fe80::1%eth0]'), '[fe80::1]');

  // Resulting host must always form a valid https URL.
  const parsed = new URL(`https://${endpointHost('fe80::1%eth0')}:8443`);
  assert.equal(parsed.hostname, '[fe80::1]');

  for (const bad of ['', '   ', 'evil.example%00', 'bad host', 'host:8443']) {
    assert.throws(() => endpointHost(bad), /listen host/i);
  }
});

test('W8-BUG-01: server refuses symlinked TLS PEMs and symlinked blobs on POST /v1/offers and GET /v1/blobs', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-w8-server-'));
  let server;
  try {
    const tls = await createTlsAndKeys(root);
    const store = path.join(root, 'store');
    const homeDir = path.join(root, 'home');
    mkdirSync(path.join(store, 'blobs'), { recursive: true });
    mkdirSync(path.join(store, 'offers'), { recursive: true });
    mkdirSync(homeDir, { recursive: true });

    // Symlinked TLS cert must be refused by startExchangeServer.
    const symlinkCert = path.join(root, 'tls-link.crt');
    let canSymlink = true;
    try {
      symlinkSync(tls.cert, symlinkCert);
    } catch {
      canSymlink = false;
    }

    const cfgPath = path.join(root, 'exchange.json');
    const makeCfg = (certFile) => ({
      identity: {
        principal: 'agent-a',
        keyId: 'agent-a-1',
        privateKeyPath: tls.pems['agent-a'],
        keyringPath: tls.keyring,
      },
      listen: '127.0.0.1:0',
      tls: { cert: certFile, key: tls.key, ca: tls.cert },
      store,
      peers: {},
      policy: {
        adopt: 'deny',
        receive: {
          senders: ['agent-b'],
          kinds: ['knowledge-image'],
          namespaces: ['default'],
          maxBytes: 1024 * 1024,
        },
      },
    });

    if (canSymlink) {
      writeFileSync(cfgPath, JSON.stringify(makeCfg(symlinkCert)));
      const symCfg = loadExchangeConfig(cfgPath);
      await assert.rejects(
        () => startExchangeServer(symCfg, { homeDir, now: () => NOW }),
        /regular file/i
      );
    }

    // Revoked Proxy options must fail closed with clear Error, not raw Proxy TypeError.
    writeFileSync(cfgPath, JSON.stringify(makeCfg(tls.cert)));
    const config = loadExchangeConfig(cfgPath);
    const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable({}, {});
    revokeOpts();
    for (const badOpts of [
      revokedOpts,
      Object.setPrototypeOf(new Error('x'), null),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(Promise.resolve(1), null),
      new Date(),
    ]) {
      await assert.rejects(
        () => startExchangeServer(config, badOpts),
        /options must be an object/i
      );
    }

    // Start real HTTPS server with valid regular TLS cert/key.
    server = await startExchangeServer(config, { homeDir, now: () => NOW });

    const secretBytes = new TextEncoder().encode('OUTSIDE-SECRET-PAYLOAD-DATA');
    const secretFile = path.join(root, 'outside-secret.bin');
    writeFileSync(secretFile, secretBytes);
    const sha256 = createHash('sha256').update(secretBytes).digest('hex');

    const senderIdentity = await loadExchangeIdentity(config);
    const offer = await signKnowledgeExchangeOfferWithEd25519(
      createKnowledgeExchangeOfferV1({
        sender: 'agent-a',
        recipient: 'agent-b',
        artifactKind: 'knowledge-image',
        sha256,
        sizeBytes: secretBytes.length,
        stateRoot: `sha256-${'11'.repeat(32)}`,
        algorithm: 'Ed25519',
        keyId: 'agent-a-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(7),
        issuedAt: NOW,
        expiresAt: NOW + 60_000,
      }),
      senderIdentity.privateKey,
      globalThis.crypto
    );
    const offerWire = encodeKnowledgeExchangeOfferV1(offer);

    if (canSymlink) {
      // Symlink blobs/<sha256>.knolo -> outside-secret.bin
      symlinkSync(secretFile, blobPath(store, sha256));

      // 1) POST /v1/offers (assertBlob) must refuse the symlinked blob.
      const postRes = await httpsJson(`${server.url}/v1/offers`, {
        method: 'POST',
        body: offerWire,
        headers: { 'content-type': 'application/cbor' },
        caPath: tls.cert,
      });
      assert.equal(postRes.status, 400);
      assert.match(Buffer.from(postRes.body).toString('utf8'), /regular file/i);

      // 2) Even if the offer is already present in offers/, GET /v1/blobs/<sha> (sendBlob) must refuse symlink exfil.
      writeFileSync(offerPath(store, offer.offerId), offerWire);
      const bCfgPath = path.join(root, 'agent-b.json');
      writeFileSync(
        bCfgPath,
        JSON.stringify({
          ...makeCfg(tls.cert),
          identity: {
            principal: 'agent-b',
            keyId: 'agent-b-1',
            privateKeyPath: tls.pems['agent-b'],
            keyringPath: tls.keyring,
          },
        })
      );
      const bIdentity = await loadExchangeIdentity(
        loadExchangeConfig(bCfgPath)
      );
      const decision = await signKnowledgeExchangeDecisionWithEd25519(
        createKnowledgeExchangeDecisionV1({
          offer,
          decision: 'accept',
          algorithm: 'Ed25519',
          keyId: 'agent-b-1',
          keyringRoot: KEYRING_ROOT,
          nonce: new Uint8Array(16).fill(9),
          issuedAt: NOW,
          expiresAt: NOW + 30_000,
        }),
        bIdentity.privateKey,
        globalThis.crypto
      );
      const decisionHeader = Buffer.from(
        encodeKnowledgeExchangeDecisionV1(decision)
      ).toString('base64url');
      const getRes = await httpsJson(`${server.url}/v1/blobs/${sha256}`, {
        method: 'GET',
        headers: { 'knolo-decision': decisionHeader },
        caPath: tls.cert,
      });
      assert.equal(getRes.status, 400);
      assert.match(Buffer.from(getRes.body).toString('utf8'), /regular file/i);
    }
  } finally {
    if (server) await server.close().catch(() => {});
    rmSync(root, { recursive: true, force: true });
  }
});

test('W8-BUG-01: multi-chunk blob and TLS cert reads copy each chunk into an owned Uint8Array without corruption', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-w8-server-chunks-'));
  let server;
  try {
    const tls = await createTlsAndKeys(root);
    const store = path.join(root, 'store');
    const homeDir = path.join(root, 'home');
    mkdirSync(path.join(store, 'blobs'), { recursive: true });
    mkdirSync(path.join(store, 'offers'), { recursive: true });
    mkdirSync(homeDir, { recursive: true });

    // Multi-chunk TLS cert PEM (> 135 KiB, spanning 3 64 KiB reads) with the
    // server certificate in chunk 0 followed by trailing PEM comments.
    const certPemText = (await import('node:fs')).readFileSync(
      tls.cert,
      'utf8'
    );
    const paddingLine = `# ${'p'.repeat(1020)}\n`;
    const multiChunkCertPath = path.join(root, 'multi-chunk-tls.crt');
    writeFileSync(
      multiChunkCertPath,
      certPemText + paddingLine.repeat(140),
      'utf8'
    );

    const cfgPath = path.join(root, 'exchange.json');
    const makeCfg = (principal) => ({
      identity: {
        principal,
        keyId: `${principal}-1`,
        privateKeyPath: tls.pems[principal],
        keyringPath: tls.keyring,
      },
      listen: '127.0.0.1:0',
      tls: { cert: multiChunkCertPath, key: tls.key, ca: tls.cert },
      store,
      peers: {},
      policy: {
        adopt: 'deny',
        receive: {
          senders: ['agent-b'],
          kinds: ['knowledge-image'],
          namespaces: ['default'],
          maxBytes: 1024 * 1024,
        },
      },
    });
    writeFileSync(cfgPath, JSON.stringify(makeCfg('agent-a')));
    const config = loadExchangeConfig(cfgPath);
    server = await startExchangeServer(config, { homeDir, now: () => NOW });

    // Multi-chunk blob: 140,000 bytes (> 2 * 65,536 -> 3 full/partial reads)
    // with distinct byte values per chunk so any buffer reuse corrupts chunk 0/1.
    const blobBytes = new Uint8Array(140_000);
    for (let i = 0; i < blobBytes.length; i += 1) {
      const chunkIdx = Math.floor(i / 65_536);
      blobBytes[i] = ((chunkIdx + 1) * 53 + (i % 251)) & 0xff;
    }
    const sha256 = createHash('sha256').update(blobBytes).digest('hex');
    writeFileSync(blobPath(store, sha256), blobBytes);

    const senderIdentity = await loadExchangeIdentity(config);
    const offer = await signKnowledgeExchangeOfferWithEd25519(
      createKnowledgeExchangeOfferV1({
        sender: 'agent-a',
        recipient: 'agent-b',
        artifactKind: 'knowledge-image',
        sha256,
        sizeBytes: blobBytes.length,
        stateRoot: `sha256-${'22'.repeat(32)}`,
        algorithm: 'Ed25519',
        keyId: 'agent-a-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(3),
        issuedAt: NOW,
        expiresAt: NOW + 60_000,
      }),
      senderIdentity.privateKey,
      globalThis.crypto
    );
    const offerWire = encodeKnowledgeExchangeOfferV1(offer);

    // 1) POST /v1/offers exercises assertBlob multi-chunk reader + sha256 check.
    const postRes = await httpsJson(`${server.url}/v1/offers`, {
      method: 'POST',
      body: offerWire,
      headers: { 'content-type': 'application/cbor' },
      caPath: tls.cert,
    });
    assert.equal(postRes.status, 201);

    // 2) GET /v1/blobs/:sha256 exercises sendBlob multi-chunk reader end-to-end.
    const bCfgPath = path.join(root, 'agent-b.json');
    writeFileSync(bCfgPath, JSON.stringify(makeCfg('agent-b')));
    const bIdentity = await loadExchangeIdentity(loadExchangeConfig(bCfgPath));
    const decision = await signKnowledgeExchangeDecisionWithEd25519(
      createKnowledgeExchangeDecisionV1({
        offer,
        decision: 'accept',
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(4),
        issuedAt: NOW,
        expiresAt: NOW + 30_000,
      }),
      bIdentity.privateKey,
      globalThis.crypto
    );
    const decisionHeader = Buffer.from(
      encodeKnowledgeExchangeDecisionV1(decision)
    ).toString('base64url');
    const getRes = await httpsJson(`${server.url}/v1/blobs/${sha256}`, {
      method: 'GET',
      headers: { 'knolo-decision': decisionHeader },
      caPath: tls.cert,
    });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.length, blobBytes.length);
    assert.deepEqual(getRes.body, blobBytes);
  } finally {
    if (server) await server.close().catch(() => {});
    rmSync(root, { recursive: true, force: true });
  }
});
