import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
} from '../../core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.join(here, '../bin/knolo.mjs');
const NOW = 1_700_000_000_000;

test('exchange relay honors --now when accepting and serving offers', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-relay-now-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const tls = writeCert(root);
  const keys = await writeKeys(root);
  const bytes = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('relay-now-cli'),
        meta: {},
      },
    ],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(bytes);
  const imagePath = path.join(root, 'knowledge.knolo');
  writeFileSync(imagePath, bytes);

  const relayConfig = path.join(root, 'relay.json');
  writeFileSync(
    relayConfig,
    JSON.stringify({
      listen: '127.0.0.1:0',
      tls: { cert: tls.cert, key: tls.key },
      store: path.join(root, 'relay-store'),
      maxBytes: 10_000_000,
      retentionMs: 60_000,
      senders: ['agent-a-1'],
    })
  );

  const senderConfig = path.join(root, 'sender.json');
  writeFileSync(
    senderConfig,
    JSON.stringify(
      exchangeConfig({
        principal: 'agent-a',
        privateKey: keys['agent-a'],
        keyring: keys.keyring,
        cert: tls.cert,
        key: tls.key,
        store: path.join(root, 'sender-store'),
        peerName: 'agent-b',
        peerUrl: 'https://127.0.0.1:9',
        senders: ['agent-b'],
      })
    )
  );

  const recipientConfig = path.join(root, 'recipient.json');
  writeFileSync(
    recipientConfig,
    JSON.stringify(
      exchangeConfig({
        principal: 'agent-b',
        privateKey: keys['agent-b'],
        keyring: keys.keyring,
        cert: tls.cert,
        key: tls.key,
        store: path.join(root, 'recipient-store'),
        peerName: 'agent-a',
        peerUrl: 'https://127.0.0.1:9',
        senders: ['agent-a'],
      })
    )
  );

  const senderHome = path.join(root, 'home-a');
  const recipientHome = path.join(root, 'home-b');
  const relay = startRelay(
    ['exchange', 'relay', '--config', relayConfig, '--now', String(NOW)],
    root
  );
  t.after(() => relay.stop());

  const relayUrl = await relay.url;
  const offered = await runCli(
    [
      'exchange',
      'offer',
      imagePath,
      '--to',
      'agent-b',
      '--via',
      relayUrl,
      '--config',
      senderConfig,
      '--now',
      String(NOW),
    ],
    senderHome
  );
  const offerId = offered.stdout.trim();
  assert.match(offerId, /^sha256-[0-9a-f]{64}$/);

  const pulled = await runCli(
    [
      'exchange',
      'pull',
      offerId,
      '--from',
      relayUrl,
      '--config',
      recipientConfig,
      '--home',
      recipientHome,
      '--now',
      String(NOW),
    ],
    recipientHome
  );
  assert.match(pulled.stdout, new RegExp(`sha256: ${described.sha256}`));
  assert.match(pulled.stdout, new RegExp(`stateRoot: ${described.stateRoot}`));
  assert.deepEqual(
    readFileSync(
      path.join(recipientHome, 'cache', 'sha256', `${described.sha256}.knolo`)
    ),
    Buffer.from(bytes)
  );

  // An offer issued after the relay's pinned --now must be rejected even if
  // both timestamps are in the past relative to wall-clock Date.now().
  await assert.rejects(
    () =>
      runCli(
        [
          'exchange',
          'offer',
          imagePath,
          '--to',
          'agent-b',
          '--via',
          relayUrl,
          '--config',
          senderConfig,
          '--now',
          String(NOW + 1000),
        ],
        senderHome
      ),
    /validity window/
  );
});

function exchangeConfig({
  principal,
  privateKey,
  keyring,
  cert,
  key,
  store,
  peerName,
  peerUrl,
  senders,
}) {
  return {
    identity: {
      principal,
      keyId: `${principal}-1`,
      privateKeyPath: privateKey,
      keyringPath: keyring,
    },
    listen: '127.0.0.1:0',
    tls: { cert, key, ca: cert },
    store,
    peers: {
      [peerName]: { principal: peerName, keyId: `${peerName}-1`, url: peerUrl },
    },
    policy: {
      receive: {
        senders,
        kinds: ['knowledge-image'],
        maxBytes: 10_000_000,
        namespaces: [],
      },
      adopt: 'deny',
    },
  };
}

function writeCert(root) {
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
  return { cert: path.join(root, 'tls.crt'), key: path.join(root, 'tls.key') };
}

async function writeKeys(root) {
  const keys = {};
  const publicKeys = [];
  for (const principal of ['agent-a', 'agent-b']) {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
      'sign',
      'verify',
    ]);
    const pem = path.join(root, `${principal}.pem`);
    const pkcs8 = Buffer.from(
      await crypto.subtle.exportKey('pkcs8', pair.privateKey)
    );
    writeFileSync(
      pem,
      `-----BEGIN PRIVATE KEY-----\n${pkcs8.toString('base64')}\n-----END PRIVATE KEY-----\n`
    );
    keys[principal] = pem;
    publicKeys.push({
      principal,
      keyId: `${principal}-1`,
      publicKey: Buffer.from(
        await crypto.subtle.exportKey('raw', pair.publicKey)
      ).toString('base64'),
    });
  }
  const keyring = path.join(root, 'keyring.json');
  writeFileSync(
    keyring,
    JSON.stringify({
      keyringRoot: `sha256-${'ab'.repeat(32)}`,
      keys: publicKeys,
    })
  );
  keys.keyring = keyring;
  return keys;
}

function runCli(args, home) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], {
      env: {
        ...process.env,
        KNOLO_HOME: home,
      },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr || stdout));
    });
  });
}

function startRelay(args, home) {
  const child = spawn(process.execPath, [cliPath, ...args], {
    env: { ...process.env, KNOLO_HOME: home },
  });
  let stdout = '';
  let stderr = '';
  const url = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`relay timed out\n${stdout}\n${stderr}`)),
      15000
    );
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      const line = stdout
        .split(/\r?\n/)
        .map((item) => item.trim())
        .find((item) => item.startsWith('https://'));
      if (line) {
        clearTimeout(timer);
        resolve(line);
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`relay exited ${code}\n${stdout}\n${stderr}`));
    });
  });
  return {
    url,
    async stop() {
      if (child.exitCode !== null || child.signalCode) return;
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
        }, 5000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    },
  };
}
