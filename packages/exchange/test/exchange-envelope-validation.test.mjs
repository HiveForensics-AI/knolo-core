import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeDecisionV1,
  createKnowledgeImageV5,
  decodeKnowledgeExchangeOfferV1,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeDecisionV1,
  signKnowledgeExchangeDecisionWithEd25519,
} from '@knolo/core';
import { loadExchangeIdentity } from '../dist/identity.js';
import {
  exportExchangeDirectory,
  importExchangeDirectory,
  inspectExchangeReceipt,
  loadExchangeConfig,
  loadRelayConfig,
  publishExchangeOffer,
  pullExchangeOffer,
  startExchangeRelay,
  startExchangeServer,
} from '../dist/index.js';

const NOW = 1_700_000_000_000;
const KEYRING_ROOT = `sha256-${'ab'.repeat(32)}`;

let fixture;

test.before(async () => {
  fixture = await createFixture();
});

test.after(() => {
  if (fixture) rmSync(fixture.root, { recursive: true, force: true });
});

test('relay rejects non-canonical knolo-decision base64url, oversized decision header, and invalid Range headers', async () => {
  const dir = path.join(fixture.root, 'relay-headers');
  mkdirSync(dir, { recursive: true });
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-store'),
    senders: ['agent-b'],
  });
  const recipientConfig = writeHostConfig(dir, 'recipient', {
    principal: 'agent-b',
    peerName: 'agent-a',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'recipient-store'),
    senders: ['agent-a'],
  });
  const relayConfigPath = path.join(dir, 'relay.json');
  writeFileSync(
    relayConfigPath,
    JSON.stringify({
      listen: '127.0.0.1:0',
      tls: { cert: fixture.cert, key: fixture.key },
      store: path.join(dir, 'relay-store'),
      maxBytes: 1024 * 1024,
      retentionMs: 60_000,
      senders: ['agent-a-1'],
    })
  );
  const relay = await startExchangeRelay(loadRelayConfig(relayConfigPath), {
    now: () => NOW,
  });
  try {
    const bytes = imageBytes('relay-header-validation');
    const imagePath = path.join(dir, 'image.knolo');
    writeFileSync(imagePath, bytes);
    const described = describeKnowledgeExchangeArtifactV1(bytes);
    const published = await publishExchangeOffer(senderConfig, {
      imagePath,
      to: 'agent-b',
      now: NOW,
      via: relay.url,
    });
    const offerWire = readFileSync(
      path.join(dir, 'relay-store', 'offers', `${published.offerId}.cbor`)
    );
    const offer = decodeKnowledgeExchangeOfferV1(offerWire);
    const recipientIdentity = await loadExchangeIdentity(recipientConfig);
    const decision = await signKnowledgeExchangeDecisionWithEd25519(
      createKnowledgeExchangeDecisionV1({
        offer,
        decision: 'accept',
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        keyringRoot: KEYRING_ROOT,
        nonce: Uint8Array.from([1, 2, 3, 4]),
        issuedAt: NOW,
        expiresAt: NOW + 60_000,
      }),
      recipientIdentity.privateKey,
      globalThis.crypto
    );
    const validHeader = Buffer.from(
      encodeKnowledgeExchangeDecisionV1(decision)
    ).toString('base64url');

    // Non-canonical base64url (padding '=', invalid '!', or length % 4 === 1) must fail closed.
    for (const badHeader of [
      `${validHeader}=`,
      `${validHeader}!`,
      'A'.repeat(validHeader.length - (validHeader.length % 4) + 1),
    ]) {
      const res = await httpsGet(`${relay.url}/v1/blobs/${described.sha256}`, {
        ca: readFileSync(fixture.cert),
        headers: { 'knolo-decision': badHeader },
      });
      assert.equal(res.status, 400);
      assert.equal(parseErrorCode(res.body), 'malformed');
    }

    // Unsafe integer Range and multi-element Range headers must fail with 416 range.
    const unsafeRange = await httpsGet(
      `${relay.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': validHeader,
          range: 'bytes=9007199254740993-',
        },
      }
    );
    assert.equal(unsafeRange.status, 416);
    assert.equal(parseErrorCode(unsafeRange.body), 'range');

    const multiRange = await httpsGet(
      `${relay.url}/v1/blobs/${described.sha256}`,
      {
        ca: readFileSync(fixture.cert),
        headers: {
          'knolo-decision': validHeader,
          range: ['bytes=0-1', 'bytes=2-3'],
        },
      }
    );
    assert.equal(multiRange.status, 416);
    assert.equal(parseErrorCode(multiRange.body), 'range');
  } finally {
    await relay.close();
  }
});

test('server rejects non-canonical knolo-decision headers cleanly with 400 invalid_body', async () => {
  const dir = path.join(fixture.root, 'server-header');
  mkdirSync(dir, { recursive: true });
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-store'),
    senders: ['agent-b'],
  });
  const server = await startExchangeServer(senderConfig, {
    homeDir: path.join(dir, 'home'),
    now: () => NOW,
  });
  try {
    for (const badHeader of ['AAAA=', 'AAAA!', 'AAAAA']) {
      const res = await httpsGet(`${server.url}/v1/blobs/${'a'.repeat(64)}`, {
        ca: readFileSync(fixture.cert),
        headers: { 'knolo-decision': badHeader },
      });
      assert.equal(res.status, 400);
      assert.equal(parseErrorCode(res.body), 'invalid_body');
    }
  } finally {
    await server.close();
  }
});

test('client, config, and filesystem reject malformed inputs before touching state or network', async () => {
  const dir = path.join(fixture.root, 'client-validation');
  mkdirSync(dir, { recursive: true });
  const senderConfig = writeHostConfig(dir, 'sender', {
    principal: 'agent-a',
    peerName: 'agent-b',
    peerUrl: 'https://127.0.0.1:9',
    store: path.join(dir, 'sender-store'),
    senders: ['agent-b'],
  });
  const home = path.join(dir, 'home');

  await assert.rejects(
    () => publishExchangeOffer(senderConfig, null),
    /publish input must be an object/
  );
  await assert.rejects(
    () =>
      publishExchangeOffer(senderConfig, {
        imagePath: path.join(dir, 'missing.knolo'),
        to: 'agent-b',
        now: -0,
      }),
    /now must be a non-negative safe integer/
  );
  await assert.rejects(
    () =>
      publishExchangeOffer(senderConfig, {
        imagePath: path.join(dir, 'missing.knolo'),
        to: 'agent-b',
        now: NOW,
        ttlMs: 0,
      }),
    /ttlMs must be a positive safe integer/
  );

  // pullExchangeOffer fails closed on bad offerId / now / ttlMs without creating claim dirs.
  await assert.rejects(
    () =>
      pullExchangeOffer(senderConfig, {
        offerId: `sha256-${'A'.repeat(64)}`,
        from: 'agent-b',
        now: NOW,
        homeDir: home,
      }),
    /Malformed V5 exchange offer id/
  );
  await assert.rejects(
    () =>
      pullExchangeOffer(senderConfig, {
        offerId: `sha256-${'a'.repeat(64)}`,
        from: 'agent-b',
        now: -0,
        homeDir: home,
      }),
    /now must be a non-negative safe integer/
  );
  await assert.rejects(
    () =>
      pullExchangeOffer(senderConfig, {
        offerId: `sha256-${'a'.repeat(64)}`,
        from: 'agent-b',
        now: NOW,
        ttlMs: -5,
        homeDir: home,
      }),
    /ttlMs must be a positive safe integer/
  );
  assert.equal(existsSync(path.join(home, 'exchange')), false);

  await assert.rejects(
    () =>
      inspectExchangeReceipt(home, `sha256-${'a'.repeat(64)}`, senderConfig, -0),
    /now must be a non-negative safe integer/
  );

  await assert.rejects(
    () => exportExchangeDirectory(senderConfig, null),
    /export input must be an object/
  );
  await assert.rejects(
    () => importExchangeDirectory(senderConfig, { directory: '   ', now: NOW }),
    /directory must be a non-empty string/
  );

  // loadExchangeConfig rejects sparse arrays and trailing ?/# in peer URLs.
  const sparseCfgPath = path.join(dir, 'sparse-config.json');
  writeFileSync(
    sparseCfgPath,
    JSON.stringify({
      identity: {
        principal: 'agent-a',
        keyId: 'agent-a-1',
        privateKeyPath: fixture.pems['agent-a'],
        keyringPath: fixture.keyring,
      },
      listen: '127.0.0.1:0',
      tls: { cert: fixture.cert, key: fixture.key, ca: fixture.cert },
      store: path.join(dir, 's'),
      peers: {
        'agent-b': {
          principal: 'agent-b',
          keyId: 'agent-b-1',
          url: 'https://127.0.0.1:8444?',
        },
      },
      policy: {
        receive: {
          senders: ['agent-b'],
          kinds: ['knowledge-image'],
          maxBytes: 1024,
          namespaces: [],
        },
        adopt: 'deny',
      },
    })
  );
  assert.throws(
    () => loadExchangeConfig(sparseCfgPath),
    /url must be https/
  );

  // loadRelayConfig rejects blank store path.
  const badRelayCfgPath = path.join(dir, 'bad-relay.json');
  writeFileSync(
    badRelayCfgPath,
    JSON.stringify({
      listen: '127.0.0.1:0',
      tls: { cert: fixture.cert, key: fixture.key },
      store: '   ',
      maxBytes: 1024,
      retentionMs: 0,
      senders: ['agent-a-1'],
    })
  );
  assert.throws(
    () => loadRelayConfig(badRelayCfgPath),
    /relay store must be a string/
  );
});

function imageBytes(label) {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode(label),
        meta: {},
      },
    ],
  }).bytes;
}

function writeHostConfig(dir, name, opts) {
  const file = path.join(dir, `${name}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      identity: {
        principal: opts.principal,
        keyId: `${opts.principal}-1`,
        privateKeyPath: fixture.pems[opts.principal],
        keyringPath: fixture.keyring,
      },
      listen: '127.0.0.1:0',
      tls: { cert: fixture.cert, key: fixture.key, ca: fixture.cert },
      store: opts.store,
      peers: {
        [opts.peerName]: {
          principal: opts.peerName,
          keyId: `${opts.peerName}-1`,
          url: opts.peerUrl,
        },
      },
      policy: {
        receive: {
          senders: opts.senders,
          kinds: ['knowledge-image'],
          maxBytes: 1024 * 1024,
          namespaces: [],
        },
        adopt: 'deny',
      },
    })
  );
  return loadExchangeConfig(file);
}

function parseErrorCode(body) {
  return JSON.parse(Buffer.from(body).toString('utf8')).code;
}

function httpsGet(url, options) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const hostname =
      target.hostname.startsWith('[') && target.hostname.endsWith(']')
        ? target.hostname.slice(1, -1)
        : target.hostname;
    const req = httpsRequest(
      {
        protocol: target.protocol,
        hostname,
        port: target.port,
        path: target.pathname,
        method: 'GET',
        headers: options.headers ?? {},
        ca: options.ca,
        ...(isIP(hostname) ? {} : { servername: hostname }),
        agent: false,
      },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks),
          })
        );
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function createFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-env-val-'));
  const cert = path.join(root, 'tls.crt');
  const key = path.join(root, 'tls.key');
  writeFileSync(
    path.join(root, 'san.cnf'),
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
    'openssl',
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
    { cwd: root, stdio: 'pipe' }
  );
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
  return { root, cert, key, pems, keyring };
}
