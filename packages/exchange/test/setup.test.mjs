import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  createExchangeSetup,
  exportExchangeDirectory,
  importExchangeDirectory,
  loadExchangeConfig,
  publishExchangeOffer,
  pullExchangeOffer,
  startExchangeServer,
  trustExchangePeer,
} from '../dist/index.js';

function tempDir(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-setup-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function setup(root, name, options = {}) {
  return createExchangeSetup({
    name,
    outDir: path.join(root, name),
    listen: `127.0.0.1:${await freePort()}`,
    ...options,
  });
}

function writeImage(root) {
  const file = path.join(root, 'policy.knolo');
  const bytes = new TextEncoder().encode('Refunds take 30 days.');
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes, meta: {} }],
  });
  writeFileSync(file, image.bytes);
  return file;
}

test('two agents exchange an image after setup and one trust call each', async (t) => {
  const root = tempDir(t);
  const a = await setup(root, 'agent-a');
  const b = await setup(root, 'agent-b');
  trustExchangePeer({ configPath: a.configPath, cardPath: b.cardPath });
  trustExchangePeer({ configPath: b.configPath, cardPath: a.cardPath });
  const sender = loadExchangeConfig(a.configPath);
  const receiver = loadExchangeConfig(b.configPath);
  const imagePath = writeImage(root);

  const server = await startExchangeServer(sender);
  t.after(() => server.close());
  const { offerId } = await publishExchangeOffer(sender, {
    imagePath,
    to: 'agent-b',
    now: Date.now(),
  });
  const pulled = await pullExchangeOffer(receiver, {
    offerId,
    from: 'agent-a',
    now: Date.now(),
    homeDir: path.join(root, 'home'),
  });
  assert.deepEqual(readFileSync(pulled.cachePath), readFileSync(imagePath));

  const outDir = path.join(root, 'handoff');
  await exportExchangeDirectory(receiver, {
    imagePath,
    to: 'agent-a',
    outDir,
    now: Date.now(),
  });
  const imported = await importExchangeDirectory(sender, {
    directory: outDir,
    now: Date.now(),
    homeDir: path.join(root, 'home-a'),
  });
  assert.equal(imported.sha256, pulled.sha256);
});

test('setup keeps the private keys out of the card and refuses to overwrite', async (t) => {
  const root = tempDir(t);
  const created = await setup(root, 'agent-a');
  const dir = path.dirname(created.configPath);
  const card = readFileSync(created.cardPath, 'utf8');
  assert.doesNotMatch(card, /PRIVATE/);
  assert.deepEqual(Object.keys(JSON.parse(card)).sort(), [
    'certificate',
    'format',
    'keyId',
    'principal',
    'publicKey',
    'url',
  ]);
  if (process.platform !== 'win32') {
    for (const file of ['agent-a.pem', 'tls.key', 'exchange.json'])
      assert.equal(statSync(path.join(dir, file)).mode & 0o777, 0o600, file);
  }
  const before = readFileSync(path.join(dir, 'agent-a.pem'));
  await assert.rejects(
    createExchangeSetup({ name: 'agent-b', outDir: dir }),
    /already has/
  );
  assert.deepEqual(readFileSync(path.join(dir, 'agent-a.pem')), before);
  assert.equal(existsSync(path.join(dir, 'agent-b.pem')), false);
  assert.equal(loadExchangeConfig(created.configPath).policy.adopt, 'deny');
});

test('the certificate names its host and cannot sign other certificates', async (t) => {
  const root = tempDir(t);
  const created = await setup(root, 'agent-a', {
    listen: '0.0.0.0:8443',
    url: 'https://a.example.test:9443',
  });
  const dir = path.dirname(created.configPath);
  const certificate = new X509Certificate(
    readFileSync(path.join(dir, 'tls.crt'))
  );
  assert.equal(certificate.checkHost('a.example.test'), 'a.example.test');
  assert.equal(certificate.checkIP('127.0.0.1'), '127.0.0.1');
  assert.equal(certificate.checkHost('b.example.test'), undefined);
  assert.equal(certificate.ca, false);
  assert.ok(certificate.verify(certificate.publicKey));
  assert.ok(Date.parse(certificate.validFrom) <= Date.now());
  assert.ok(Date.parse(certificate.validTo) > Date.now() + 86_400_000 * 365);
  assert.match(
    loadExchangeConfig(created.configPath).adminToken,
    /^[\w-]{43}$/
  );

  await assert.rejects(
    createExchangeSetup({
      name: 'agent-b',
      outDir: path.join(root, 'b'),
      listen: '0.0.0.0:8443',
    }),
    /--url/
  );
  for (const name of ['../x', 'a/b', '', 'a b', 'A'.repeat(65)]) {
    await assert.rejects(
      createExchangeSetup({ name, outDir: path.join(root, 'bad') }),
      /name/
    );
  }
  assert.equal(existsSync(path.join(root, 'bad')), false);
});

test('trust can run twice but does not replace a known key', async (t) => {
  const root = tempDir(t);
  const a = await setup(root, 'agent-a');
  const b = await setup(root, 'agent-b');
  const dir = path.dirname(a.configPath);
  const state = () =>
    readdirSync(dir).map((file) => readFileSync(path.join(dir, file), 'utf8'));
  const first = trustExchangePeer({
    configPath: a.configPath,
    cardPath: b.cardPath,
  });
  assert.deepEqual(first, {
    principal: 'agent-b',
    url: b.url,
    fingerprint: b.fingerprint,
  });
  const once = state();
  trustExchangePeer({ configPath: a.configPath, cardPath: b.cardPath });
  assert.deepEqual(state(), once);

  const other = await setup(path.join(root, 'other'), 'agent-b');
  assert.throws(
    () =>
      trustExchangePeer({ configPath: a.configPath, cardPath: other.cardPath }),
    /already trusts another key/
  );
  assert.throws(
    () => trustExchangePeer({ configPath: a.configPath, cardPath: a.cardPath }),
    /this agent/
  );
  assert.deepEqual(state(), once);
});

test('trust refuses a card that does not hold together', async (t) => {
  const root = tempDir(t);
  const a = await setup(root, 'agent-a');
  const b = await setup(root, 'agent-b');
  const card = JSON.parse(readFileSync(b.cardPath, 'utf8'));
  const cardPath = path.join(root, 'card.json');
  const before = readFileSync(a.configPath, 'utf8');
  const cases = [
    [{ ...card, format: 'other' }, /format/],
    [{ ...card, principal: 'agent b' }, /principal/],
    [{ ...card, principal: '__proto__' }, /principal/],
    [{ ...card, publicKey: 'AAAA' }, /public key/],
    [{ ...card, url: 'http://127.0.0.1:1' }, /https/],
    [{ ...card, url: 'https://elsewhere.test' }, /certificate/],
    [{ ...card, certificate: 'none' }, /certificate/],
    [{ ...card, certificate: card.certificate.repeat(2) }, /certificate/],
    [[], /object/],
  ];
  for (const [value, message] of cases) {
    writeFileSync(cardPath, JSON.stringify(value));
    assert.throws(
      () => trustExchangePeer({ configPath: a.configPath, cardPath }),
      message
    );
  }
  // An authority could sign a certificate for any other peer.
  execFileSync(
    'openssl',
    [
      ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2'],
      ...['-subj', '/CN=agent-b', '-keyout', 'ca.key', '-out', 'ca.pem'],
      ...['-addext', 'subjectAltName=IP:127.0.0.1'],
    ],
    { cwd: root, stdio: 'pipe' }
  );
  const certificate = readFileSync(path.join(root, 'ca.pem'), 'utf8');
  writeFileSync(cardPath, JSON.stringify({ ...card, certificate }));
  assert.throws(
    () => trustExchangePeer({ configPath: a.configPath, cardPath }),
    /not a CA/
  );

  writeFileSync(cardPath, ' '.repeat(65_537));
  assert.throws(
    () => trustExchangePeer({ configPath: a.configPath, cardPath }),
    /size/
  );
  assert.equal(readFileSync(a.configPath, 'utf8'), before);
});
