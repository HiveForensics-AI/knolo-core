import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createKnowledgeImageV5,
  decodeKnowledgeExchangeOfferV1,
  describeKnowledgeExchangeArtifactV1,
} from '../../core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.join(here, '../bin/knolo.mjs');
const NOW = 1_700_000_000_000;

test('exchange help lists the peer commands', async () => {
  const help = await runCli(['exchange', '--help']);
  assert.match(help.stdout, /knolo exchange serve/);
  assert.match(help.stdout, /knolo exchange pull/);
  assert.match(help.stdout, /knolo exchange relay/);
  assert.match(help.stdout, /--via/);
  assert.match(help.stdout, /exchange offer .*--namespace/);
  assert.match(help.stdout, /exchange export .*--namespace/);
  assert.match(help.stdout, /knolo exchange export/);
  assert.match(help.stdout, /knolo exchange import/);
  assert.match(help.stdout, /knolo.lock.json/);
  await assert.rejects(
    () => runCli(['exchange', 'serve', '--nope']),
    /Unknown flag/
  );
});

test('discover prints a fixture advertisement and does not download', async () => {
  const requests = [];
  const endpoint = {
    url: 'https://agents.example.com/exchange',
    keyId: 'agent-a-1',
    keyringRoot: `sha256-${'ab'.repeat(32)}`,
  };
  const server = createServer((request, response) => {
    requests.push(request.url);
    response.setHeader('content-type', 'application/json');
    if (request.url === '/api/v1/publishers/acme') {
      response.end(
        JSON.stringify({
          publisher: { handle: 'acme', exchange: [endpoint] },
          packs: [{ id: 'acme/refunds', url: 'https://blob.example/pack' }],
        })
      );
      return;
    }
    if (request.url === '/api/v1/publishers/quiet') {
      response.end(
        JSON.stringify({ publisher: { handle: 'quiet' }, packs: [] })
      );
      return;
    }
    response.statusCode = 404;
    response.end('{}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const registry = `http://127.0.0.1:${address.port}`;
  try {
    const found = await runCli([
      'exchange',
      'discover',
      'acme',
      '--registry',
      registry,
    ]);
    assert.match(found.stdout, /url: https:\/\/agents\.example\.com\/exchange/);
    assert.match(found.stdout, /keyId: agent-a-1/);
    assert.match(
      found.stdout,
      new RegExp(`keyringRoot: ${endpoint.keyringRoot}`)
    );
    await assert.rejects(
      () => runCli(['exchange', 'discover', 'quiet', '--registry', registry]),
      /advertisement is missing/
    );
    assert.deepEqual(requests, [
      '/api/v1/publishers/acme',
      '/api/v1/publishers/quiet',
    ]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('export and import move a verified image without a socket', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-fs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tls = writeCert(root);
  const keys = await writeKeys(root);
  const bytes = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('offline-cli'),
        meta: {},
      },
    ],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(bytes);
  const imagePath = path.join(root, 'knowledge.knolo');
  writeFileSync(imagePath, bytes);
  const senderConfig = path.join(root, 'sender.json');
  const recipientConfig = path.join(root, 'recipient.json');
  const handoff = path.join(root, 'handoff');
  const home = path.join(root, 'home-b');
  writeFileSync(
    senderConfig,
    JSON.stringify(
      exchangeConfig({
        principal: 'agent-a',
        privateKey: keys['agent-a'],
        keyring: keys.keyring,
        cert: tls.cert,
        key: tls.key,
        store: path.join(root, 'store-a'),
        peerName: 'agent-b',
        peerUrl: 'https://127.0.0.1:9',
        senders: ['agent-b'],
      })
    )
  );
  writeFileSync(
    recipientConfig,
    JSON.stringify(
      exchangeConfig({
        principal: 'agent-b',
        privateKey: keys['agent-b'],
        keyring: keys.keyring,
        cert: tls.cert,
        key: tls.key,
        store: path.join(root, 'store-b'),
        peerName: 'agent-a',
        peerUrl: 'https://127.0.0.1:9',
        senders: ['agent-a'],
        adopt: 'allow',
      })
    )
  );
  const exported = await runCli(
    [
      'exchange',
      'export',
      imagePath,
      '--to',
      'agent-b',
      '--out',
      handoff,
      '--config',
      senderConfig,
      '--now',
      String(NOW),
    ],
    home
  );
  assert.match(exported.stdout, new RegExp(`sha256: ${described.sha256}`));
  assert.equal(
    existsSync(path.join(handoff, `${described.sha256}.knolo`)),
    true
  );
  const imported = await runCli(
    [
      'exchange',
      'import',
      handoff,
      '--config',
      recipientConfig,
      '--home',
      home,
      '--now',
      String(NOW),
    ],
    home
  );
  assert.match(imported.stdout, new RegExp(`sha256: ${described.sha256}`));
  assert.match(imported.stdout, /stateRoot: sha256-/);
  assert.equal(
    existsSync(path.join(home, 'cache', 'sha256', `${described.sha256}.knolo`)),
    true
  );
  assert.equal(existsSync(path.join(home, 'knolo.lock.json')), false);
  const receipt = imported.stdout
    .split('\n')
    .find((line) => line.startsWith('receipt:'))
    .slice('receipt:'.length)
    .trim();
  const store = path.join(root, 'adopted.knolo');
  const adopted = await runCli(
    [
      'exchange',
      'adopt',
      receipt,
      '--store',
      store,
      '--home',
      home,
      '--config',
      recipientConfig,
      '--now',
      String(NOW),
    ],
    home
  );
  assert.match(adopted.stdout, /relation: created/);
  assert.match(adopted.stdout, new RegExp(`stateRoot: ${described.stateRoot}`));
  assert.deepEqual(readFileSync(store), Buffer.from(bytes));
});

test('namespace restrictions apply to the signed offer in both transports', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-namespace-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tls = writeCert(root);
  const keys = await writeKeys(root);
  const image = path.join(root, 'shared.knolo');
  const { bytes } = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('shared'), meta: {} },
    ],
  });
  writeFileSync(image, bytes);
  const { sha256 } = describeKnowledgeExchangeArtifactV1(bytes);
  function configure(principal, peerName, peerUrl, namespaces) {
    const config = exchangeConfig({
      ...tls,
      principal,
      privateKey: keys[principal],
      keyring: keys.keyring,
      store: path.join(root, principal),
      peerName,
      peerUrl,
      senders: [peerName],
    });
    config.policy.receive.namespaces = namespaces;
    const file = path.join(root, principal + '.json');
    writeFileSync(file, JSON.stringify(config));
    return ['--config', file, '--now', String(NOW)];
  }

  const sender = configure('agent-a', 'agent-b', 'https://127.0.0.1:9', []);
  const serve = startServe(['exchange', 'serve', ...sender], root);
  try {
    const name = 'team:Runbook.v2';
    const receiver = configure('agent-b', 'agent-a', await serve.url, [name]);
    const send = ['--to', 'agent-b', ...sender];

    for (const route of ['directory', 'peer']) {
      await t.test(route, async () => {
        const home = path.join(root, route);
        const cache = path.join(home, 'cache', 'sha256', sha256 + '.knolo');
        const transfer = async (label, ...options) => {
          if (route === 'directory') {
            const out = path.join(root, 'export-' + label);
            await runCli(
              ['exchange', 'export', image, '--out', out, ...send, ...options],
              root
            );
            return runCli(['exchange', 'import', out, ...receiver], home);
          }
          const { stdout } = await runCli(
            ['exchange', 'offer', image, ...send, ...options],
            root
          );
          return runCli(
            ['exchange', 'pull', stdout.trim(), '--from', 'agent-a', ...receiver],
            home
          );
        };
        await assert.rejects(
          transfer('invalid', '--namespace', 'team/Runbook'),
          /Malformed V5 exchange namespace/
        );
        await assert.rejects(transfer('absent'), /exchange policy denied/);
        await assert.rejects(
          transfer('other', '--namespace', name.toLowerCase()),
          /exchange policy denied/
        );
        assert.equal(existsSync(cache), false);
        await transfer('allowed', '--namespace', name);
        assert.deepEqual(readFileSync(cache), Buffer.from(bytes));
      });
    }
  } finally {
    await serve.stop();
  }
});

test('a second pull process resumes a truncated transfer', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-resume-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tls = writeCert(root);
  const keys = await writeKeys(root);
  const bytes = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('resume-cli'),
        meta: {},
      },
    ],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(bytes);
  const imagePath = path.join(root, 'knowledge.knolo');
  writeFileSync(imagePath, bytes);
  const store = path.join(root, 'store');
  const senderHome = path.join(root, 'home-a');
  const recipientHome = path.join(root, 'home-b');
  const senderConfig = path.join(root, 'sender.json');
  const recipientConfig = path.join(root, 'recipient.json');
  writeFileSync(
    senderConfig,
    JSON.stringify(
      exchangeConfig({
        principal: 'agent-a',
        privateKey: keys['agent-a'],
        keyring: keys.keyring,
        cert: tls.cert,
        key: tls.key,
        store,
        peerName: 'agent-b',
        peerUrl: 'https://127.0.0.1:9',
        senders: ['agent-b'],
      })
    )
  );
  const serveArgs = [
    'exchange',
    'serve',
    '--config',
    senderConfig,
    '--home',
    senderHome,
    '--now',
    String(NOW),
  ];
  const truncated = startServe(serveArgs, senderHome, {
    KNOLO_EXCHANGE_TRUNCATE_AFTER: '32',
  });
  try {
    const url = await truncated.url;
    const offered = await runCli(
      [
        'exchange',
        'offer',
        imagePath,
        '--to',
        'agent-b',
        '--config',
        senderConfig,
        '--now',
        String(NOW),
      ],
      senderHome
    );
    const offerId = offered.stdout.trim();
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
          peerUrl: url,
          senders: ['agent-a'],
        })
      )
    );
    const pullArgs = [
      'exchange',
      'pull',
      offerId,
      '--from',
      'agent-a',
      '--config',
      recipientConfig,
      '--home',
      recipientHome,
      '--now',
      String(NOW),
    ];
    await assert.rejects(() => runCli(pullArgs, recipientHome), /interrupted/);
    assert.equal(
      existsSync(
        path.join(recipientHome, 'cache', 'sha256', `${described.sha256}.knolo`)
      ),
      false
    );
    assert.equal(
      existsSync(path.join(recipientHome, 'exchange', 'offers.json')),
      false
    );
    const partial = path.join(
      recipientHome,
      'exchange',
      'partial',
      `${offerId}.part`
    );
    assert.equal(readFileSync(partial).length, 32);
  } finally {
    await truncated.stop();
  }

  const resumed = startServe(serveArgs, senderHome);
  try {
    const url = await resumed.url;
    const body = JSON.parse(readFileSync(recipientConfig, 'utf8'));
    body.peers['agent-a'].url = url;
    writeFileSync(recipientConfig, JSON.stringify(body));
    const partialName = readdirSync(
      path.join(recipientHome, 'exchange', 'partial')
    )[0];
    const pulled = await runCli(
      [
        'exchange',
        'pull',
        partialName.replace(/\.part$/, ''),
        '--from',
        'agent-a',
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
    assert.deepEqual(
      readFileSync(
        path.join(recipientHome, 'cache', 'sha256', `${described.sha256}.knolo`)
      ),
      Buffer.from(bytes)
    );
  } finally {
    await resumed.stop();
  }
});

test('two processes exchange a verified image without Hub or a lockfile', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-cli-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tls = writeCert(root);
  const keys = await writeKeys(root);
  const store = path.join(root, 'store');
  const senderHome = path.join(root, 'home-a');
  const recipientHome = path.join(root, 'home-b');
  const senderConfig = path.join(root, 'sender.json');
  const recipientConfig = path.join(root, 'recipient.json');
  const bytes = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('cli-handoff'),
        meta: {},
      },
    ],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(bytes);
  const imagePath = path.join(root, 'knowledge.knolo');
  writeFileSync(imagePath, bytes);
  writeFileSync(
    senderConfig,
    JSON.stringify(
      exchangeConfig({
        principal: 'agent-a',
        privateKey: keys['agent-a'],
        keyring: keys.keyring,
        cert: tls.cert,
        key: tls.key,
        store,
        peerName: 'agent-b',
        peerUrl: 'https://127.0.0.1:9',
        senders: ['agent-b'],
      })
    )
  );

  const serve = startServe(
    [
      'exchange',
      'serve',
      '--config',
      senderConfig,
      '--home',
      senderHome,
      '--now',
      String(NOW),
    ],
    senderHome
  );
  try {
    const url = await serve.url;
    const offered = await runCli(
      [
        'exchange',
        'offer',
        imagePath,
        '--to',
        'agent-b',
        '--config',
        senderConfig,
        '--now',
        String(NOW),
      ],
      senderHome
    );
    const offerId = offered.stdout.trim();
    assert.match(offerId, /^sha256-[0-9a-f]{64}$/);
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
          peerUrl: url,
          senders: ['agent-a'],
        })
      )
    );
    const pulled = await runCli(
      [
        'exchange',
        'pull',
        offerId,
        '--from',
        'agent-a',
        '--config',
        recipientConfig,
        '--home',
        recipientHome,
        '--now',
        String(NOW),
      ],
      recipientHome
    );
    const fields = Object.fromEntries(
      pulled.stdout
        .trim()
        .split('\n')
        .map((line) => {
          const index = line.indexOf(':');
          return [line.slice(0, index), line.slice(index + 1).trim()];
        })
    );
    assert.equal(fields.sha256, described.sha256);
    assert.equal(fields.stateRoot, described.stateRoot);
    assert.equal(
      fields.cache,
      path.join(recipientHome, 'cache', 'sha256', `${described.sha256}.knolo`)
    );
    assert.deepEqual(readFileSync(fields.cache), Buffer.from(bytes));
    const inspected = await runCli(
      [
        'exchange',
        'inspect',
        fields.receipt,
        '--home',
        recipientHome,
        '--config',
        senderConfig,
        '--now',
        String(NOW),
      ],
      recipientHome
    );
    assert.match(inspected.stdout, /role: recipient/);
    assert.match(inspected.stdout, new RegExp(`sha256: ${described.sha256}`));
    assert.match(inspected.stdout, /verification: verified/);
    assert.match(inspected.stdout, /policy: receive/);
    const verified = JSON.parse(
      (await runCli(['verify', fields.cache], recipientHome)).stdout
    );
    assert.equal(verified.verified, true);
    assert.equal(verified.stateRoot, described.stateRoot);
    assert.equal(verified.format, 'v5-knowledge-image');
    const senderReceipts = await waitForFiles(
      path.join(senderHome, 'exchange', 'receipts'),
      '.cbor',
      1
    );
    const senderInspect = await runCli(
      [
        'exchange',
        'inspect',
        senderReceipts[0].replace(/\.cbor$/, ''),
        '--home',
        senderHome,
        '--config',
        senderConfig,
        '--now',
        String(NOW),
      ],
      senderHome
    );
    assert.match(senderInspect.stdout, /role: sender/);
    assert.match(senderInspect.stdout, /verification: verified/);
    await assert.rejects(
      () =>
        runCli(
          [
            'exchange',
            'pull',
            offerId,
            '--from',
            'agent-a',
            '--config',
            recipientConfig,
            '--home',
            recipientHome,
            '--now',
            String(NOW),
          ],
          recipientHome
        ),
      /replay/
    );
    assert.equal(
      existsSync(path.join(recipientHome, 'knolo.lock.json')),
      false
    );
    assert.equal(existsSync(path.join(senderHome, 'knolo.lock.json')), false);
    assert.equal(
      filesUnder(root).some((file) => file.endsWith('knolo.lock.json')),
      false
    );
  } finally {
    await serve.stop();
  }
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
  adopt = 'deny',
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
      adopt,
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
        KNOLO_HOME: home ?? path.join(tmpdir(), 'knolo-exchange-unused'),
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

function startServe(args, home, env = {}) {
  const child = spawn(process.execPath, [cliPath, ...args], {
    env: { ...process.env, KNOLO_HOME: home, ...env },
  });
  let stdout = '';
  let stderr = '';
  const url = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`serve timed out\n${stdout}\n${stderr}`)),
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
      reject(new Error(`serve exited ${code}\n${stdout}\n${stderr}`));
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

function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(full));
    else out.push(full);
  }
  return out;
}

async function waitForFiles(dir, suffix, count) {
  const started = Date.now();
  while (Date.now() - started < 3000) {
    if (existsSync(dir)) {
      const found = readdirSync(dir).filter((name) => name.endsWith(suffix));
      if (found.length >= count) return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${suffix} files in ${dir}.`);
}

test('exchange discover does not fall back to another registry when --registry has no value', async (t) => {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        publisher: {
          handle: 'acme',
          exchange: [
            {
              url: 'https://agents.example.com/exchange',
              keyId: 'agent-a-1',
              keyringRoot: `sha256-${'ab'.repeat(32)}`,
            },
          ],
        },
      })
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const fallback = `http://127.0.0.1:${server.address().port}`;

  const result = await runExchangeCliRaw(['exchange', 'discover', 'acme', '--registry'], {
    KNOLO_HUB_URL: fallback,
  });

  assert.notEqual(result.code, 0, result.stdout);
  assert.match(result.stderr, /Missing value for --registry/);
  assert.deepEqual(requests, []);
});

test('exchange value flags fail closed when the value is missing', async (t) => {
  const home = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-flags-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const cases = [
    {
      // A trailing --home used to be dropped, so the import went to the
      // default home instead of the one the caller named.
      args: ['exchange', 'import', 'offer-dir', '--config', 'x.json', '--home'],
      flag: '--home',
    },
    {
      // --to used to swallow --config, and x.json became a positional.
      args: ['exchange', 'offer', 'image.knolo', '--to', '--config', 'x.json'],
      flag: '--to',
    },
    {
      // An empty --now used to become Number('') === 0.
      args: ['exchange', 'inspect', 'r1', '--home', home, '--now', ''],
      flag: '--now',
    },
    {
      args: ['exchange', 'pull', 'offer-1', '--from', '--home', home],
      flag: '--from',
    },
    { args: ['exchange', 'relay', '--config'], flag: '--config' },
    {
      args: ['exchange', 'offer', 'img', '--namespace', '--to', 'agent-b'],
      flag: '--namespace',
    },
  ];
  for (const { args, flag } of cases) {
    const result = await runExchangeCliRaw(args, { KNOLO_HOME: home });
    assert.notEqual(result.code, 0, `${args.join(' ')}\n${result.stdout}`);
    assert.match(
      result.stderr,
      new RegExp(`Missing value for ${flag}\\b`),
      args.join(' ')
    );
  }
  assert.deepEqual(readdirSync(home), []);
});

test('exchange rejects malformed --now and --ttl values fail-closed', async (t) => {
  const home = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-num-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const outDir = path.join(home, 'handoff');
  const exportBase = [
    'exchange', 'export', 'image.knolo',
    '--to', 'agent-b', '--out', outDir, '--config', path.join(home, 'missing.json'),
  ];

  for (const badNow of ['   ', '-1', '1.5', '1.0', '1e3', '0x10', 'abc', '9007199254740992']) {
    const res = await runExchangeCliRaw(
      ['exchange', 'inspect', 'r1', '--home', home, '--now', badNow],
      { KNOLO_HOME: home }
    );
    assert.notEqual(res.code, 0, badNow);
    assert.match(res.stderr, /V5 exchange --now must be a non-negative integer\./, badNow);
  }

  for (const badTtl of ['0', '-10', '   ', '1.5', '1.0', '1e3', '0x10', 'abc', 'Infinity', '9007199254740992']) {
    const res = await runExchangeCliRaw([...exportBase, '--ttl', badTtl], { KNOLO_HOME: home });
    assert.notEqual(res.code, 0, badTtl);
    assert.match(res.stderr, /V5 exchange --ttl must be a positive integer\./, badTtl);
  }

  const overflow = await runExchangeCliRaw(
    [...exportBase, '--now', '9007199254740991', '--ttl', '1'],
    { KNOLO_HOME: home }
  );
  assert.notEqual(overflow.code, 0);
  assert.match(overflow.stderr, /V5 exchange --now plus --ttl exceeds safe integer range\./);

  const zeroNow = await runExchangeCliRaw(
    ['exchange', 'inspect', 'r1', '--home', home, '--now', '0'],
    { KNOLO_HOME: home }
  );
  assert.notEqual(zeroNow.code, 0);
  assert.doesNotMatch(zeroNow.stderr, /--now must be/);

  for (const [args, re] of [
    [['exchange', 'relay', '--config', path.join(home, 'missing-relay.json'), '--now', 'abc'], /--now must be a non-negative integer./],
    [['exchange', 'relay', '--config', path.join(home, 'missing-relay.json'), '--ttl', '-5'], /--ttl must be a positive integer./],
  ]) {
    const res = await runExchangeCliRaw(args, { KNOLO_HOME: home });
    assert.notEqual(res.code, 0);
    assert.match(res.stderr, re);
  }

  const tls = writeCert(home);
  const keys = await writeKeys(home);
  const cfgPath = path.join(home, 'sender.json');
  const imgPath = path.join(home, 'img.knolo');
  writeFileSync(imgPath, createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('ttl'), meta: {} }] }).bytes);
  writeFileSync(cfgPath, JSON.stringify(exchangeConfig({
    principal: 'agent-a', privateKey: keys['agent-a'], keyring: keys.keyring,
    cert: tls.cert, key: tls.key, store: path.join(home, 'store-a'),
    peerName: 'agent-b', peerUrl: 'https://127.0.0.1:9', senders: ['agent-b'],
  })));
  await runCli(['exchange', 'export', imgPath, '--to', 'agent-b', '--out', outDir, '--config', cfgPath, '--now', '1000', '--ttl', '60000'], home);
  const offer = decodeKnowledgeExchangeOfferV1(new Uint8Array(readFileSync(path.join(outDir, 'offer.cbor'))));
  assert.equal(offer.issuedAt, 1000);
  assert.equal(offer.expiresAt, 61000);

  const badTruncate = await runExchangeCliRaw(['exchange', 'serve', '--config', cfgPath], { KNOLO_HOME: home, KNOLO_EXCHANGE_TRUNCATE_AFTER: '1e3' });
  assert.notEqual(badTruncate.code, 0);
  assert.match(badTruncate.stderr, /V5 exchange truncate hook is invalid./);
});

test('exchange discover validates all entries before printing, rejects line/URL injection and non-JSON, and rejects single-dash flag swallowing and blank positionals', async (t) => {
  const validEndpoint = {
    url: 'https://agents.example.com/exchange',
    keyId: 'agent-a-1',
    keyringRoot: `sha256-${'ab'.repeat(32)}`,
  };
  const server = createServer((request, response) => {
    if (request.url === '/api/v1/publishers/partial') {
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          publisher: {
            exchange: [validEndpoint, { url: 'https://bad.example' }],
          },
        })
      );
      return;
    }
    if (request.url === '/api/v1/publishers/injected') {
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          publisher: {
            exchange: [
              {
                url: 'javascript:evil\nkeyId: spoofed',
                keyId: 'agent-a-1',
                keyringRoot: 'not-a-digest',
              },
            ],
          },
        })
      );
      return;
    }
    if (request.url === '/api/v1/publishers/nonjson') {
      response.setHeader('content-type', 'text/html');
      response.end('<html>not json</html>');
      return;
    }
    response.statusCode = 404;
    response.end('{}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const registry = `http://127.0.0.1:${server.address().port}`;

  const partial = await runExchangeCliRaw([
    'exchange',
    'discover',
    'partial',
    '--registry',
    registry,
  ]);
  assert.notEqual(partial.code, 0);
  assert.equal(partial.stdout, '');
  assert.match(partial.stderr, /V5 exchange advertisement entry is invalid\./);

  const injected = await runExchangeCliRaw([
    'exchange',
    'discover',
    'injected',
    '--registry',
    registry,
  ]);
  assert.notEqual(injected.code, 0);
  assert.equal(injected.stdout, '');
  assert.match(injected.stderr, /V5 exchange advertisement entry is invalid\./);

  const nonjson = await runExchangeCliRaw([
    'exchange',
    'discover',
    'nonjson',
    '--registry',
    registry,
  ]);
  assert.notEqual(nonjson.code, 0);
  assert.match(nonjson.stderr, /V5 exchange discover returned invalid JSON\./);

  const swallowed = await runExchangeCliRaw([
    'exchange',
    'offer',
    'img.knolo',
    '--to',
    '-x',
    '--config',
    'c.json',
  ]);
  assert.notEqual(swallowed.code, 0);
  assert.match(swallowed.stderr, /Missing value for --to\b/);

  const blankPos = await runExchangeCliRaw([
    'exchange',
    'inspect',
    '   ',
    '--home',
    tmpdir(),
  ]);
  assert.notEqual(blankPos.code, 0);
  assert.match(blankPos.stderr, /Usage: knolo exchange inspect/);
});

function runExchangeCliRaw(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], {
      cwd: tmpdir(),
      env: { ...process.env, ...env },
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
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}
