import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadExchangeIdentity } from '../dist/identity.js';

function makeEd25519Fixture() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const rawPub = publicKey
    .export({ type: 'spki', format: 'der' })
    .subarray(-32);
  const pemPriv = privateKey
    .export({ type: 'pkcs8', format: 'pem' })
    .toString();
  return { pubB64: rawPub.toString('base64'), pemPriv };
}

function makeConfig(dir, keyringPath, privateKeyPath) {
  return {
    configPath: path.join(dir, 'exchange.json'),
    identity: {
      principal: 'alice',
      keyId: 'k1',
      privateKeyPath,
      keyringPath,
    },
    listen: { host: '127.0.0.1', port: 0 },
    tls: { certPath: '', keyPath: '' },
    storePath: path.join(dir, 'store'),
    peers: {},
    policy: {
      receive: {
        senders: ['alice'],
        kinds: ['knowledge-image'],
        maxBytes: 1024,
        namespaces: ['default'],
      },
      adopt: 'deny',
    },
  };
}

test('loadExchangeIdentity rejects non-canonical base64 public keys in keyring', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-id-'));
  try {
    const { pubB64, pemPriv } = makeEd25519Fixture();
    const privPath = path.join(dir, 'key.pem');
    const keyringPath = path.join(dir, 'keyring.json');
    writeFileSync(privPath, pemPriv, 'utf8');

    for (const badPub of [
      `!!!${pubB64}`,
      `${pubB64.slice(0, -1)}!`,
      pubB64.replace(/=+$/, ''),
    ]) {
      writeFileSync(
        keyringPath,
        JSON.stringify({
          keys: [{ principal: 'alice', keyId: 'k1', publicKey: badPub }],
        }),
        'utf8'
      );
      await assert.rejects(
        () => loadExchangeIdentity(makeConfig(dir, keyringPath, privPath)),
        /canonical base64/
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('loadExchangeIdentity rejects duplicate (principal, keyId) pairs in keyring', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-dup-'));
  try {
    const { pubB64, pemPriv } = makeEd25519Fixture();
    const privPath = path.join(dir, 'key.pem');
    const keyringPath = path.join(dir, 'keyring.json');
    writeFileSync(privPath, pemPriv, 'utf8');
    writeFileSync(
      keyringPath,
      JSON.stringify({
        keys: [
          { principal: 'alice', keyId: 'k1', publicKey: pubB64 },
          { principal: 'bob', keyId: 'k2', publicKey: pubB64 },
          { principal: 'bob', keyId: 'k2', publicKey: pubB64 },
        ],
      }),
      'utf8'
    );
    await assert.rejects(
      () => loadExchangeIdentity(makeConfig(dir, keyringPath, privPath)),
      /duplicate key for bob\/k2/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('loadExchangeIdentity rejects malformed PEM envelopes and non-base64 PEM bodies', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-pem-'));
  try {
    const { pubB64, pemPriv } = makeEd25519Fixture();
    const keyringPath = path.join(dir, 'keyring.json');
    const privPath = path.join(dir, 'key.pem');
    writeFileSync(
      keyringPath,
      JSON.stringify({
        keys: [{ principal: 'alice', keyId: 'k1', publicKey: pubB64 }],
      }),
      'utf8'
    );

    const rawBody = pemPriv
      .replace(/-----BEGIN [^-]+-----/g, '')
      .replace(/-----END [^-]+-----/g, '')
      .trim();
    for (const badPem of [
      rawBody,
      `-----BEGIN PRIVATE KEY-----\n${rawBody}\n-----END PUBLIC KEY-----\n`,
      `-----BEGIN PRIVATE KEY-----\n!!!${rawBody}\n-----END PRIVATE KEY-----\n`,
    ]) {
      writeFileSync(privPath, badPem, 'utf8');
      await assert.rejects(
        () => loadExchangeIdentity(makeConfig(dir, keyringPath, privPath)),
        /PEM (is malformed|base64 is malformed)/
      );
    }

    writeFileSync(privPath, pemPriv, 'utf8');
    const loaded = await loadExchangeIdentity(
      makeConfig(dir, keyringPath, privPath)
    );
    assert.equal(loaded.keyring.keys.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// The exchange and relay config loaders accept a UTF-8 BOM (Windows
// editors and PowerShell write one) and reject invalid UTF-8. The keyring
// loader used a lossy utf8 read straight into JSON.parse, so the same
// BOM-prefixed keyring failed with a raw SyntaxError.
test('loadExchangeIdentity accepts a UTF-8 BOM keyring and rejects invalid UTF-8', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-bom-'));
  try {
    const { pubB64, pemPriv } = makeEd25519Fixture();
    const privPath = path.join(dir, 'key.pem');
    const keyringPath = path.join(dir, 'keyring.json');
    writeFileSync(privPath, pemPriv, 'utf8');
    const keyringJson = JSON.stringify({
      keys: [{ principal: 'alice', keyId: 'k1', publicKey: pubB64 }],
    });
    writeFileSync(
      keyringPath,
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(keyringJson, 'utf8'),
      ])
    );
    const loaded = await loadExchangeIdentity(
      makeConfig(dir, keyringPath, privPath)
    );
    assert.equal(loaded.keyring.keys.length, 1);
    assert.equal(loaded.keyring.keys[0].principal, 'alice');

    writeFileSync(
      keyringPath,
      Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d])
    );
    await assert.rejects(
      () => loadExchangeIdentity(makeConfig(dir, keyringPath, privPath)),
      /keyring is not valid UTF-8/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A missing or unreadable keyring file is a read failure, not a decoding
// failure: it must keep the filesystem error instead of being reported as
// invalid UTF-8.
test('loadExchangeIdentity reports a missing keyring as a read error, not invalid UTF-8', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-missing-'));
  try {
    const { pemPriv } = makeEd25519Fixture();
    const privPath = path.join(dir, 'key.pem');
    const keyringPath = path.join(dir, 'no-such-keyring.json');
    writeFileSync(privPath, pemPriv, 'utf8');
    await assert.rejects(
      () => loadExchangeIdentity(makeConfig(dir, keyringPath, privPath)),
      (error) => {
        assert.equal(error.code, 'ENOENT');
        assert.doesNotMatch(error.message, /not valid UTF-8/);
        return true;
      }
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
