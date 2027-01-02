import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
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
  KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
  createKnowledgeImageV5,
} from '@knolo/core';
import {
  exportExchangeDirectory,
  importExchangeDirectory,
} from '../dist/index.js';

const NOW = 1_700_000_000_000;

function makeEd25519Identity(root, principal, keyId) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const rawPublic = publicKey
    .export({ type: 'spki', format: 'der' })
    .subarray(-32);
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const privateKeyPath = path.join(root, `${principal}.key.pem`);
  writeFileSync(privateKeyPath, privatePem, 'utf8');
  return {
    principal,
    keyId,
    privateKeyPath,
    keyringEntry: {
      principal,
      keyId,
      publicKey: Buffer.from(rawPublic).toString('base64'),
    },
  };
}

function makeFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-fs-'));
  const sender = makeEd25519Identity(root, 'agent-a', 'agent-a-1');
  const recipient = makeEd25519Identity(root, 'agent-b', 'agent-b-1');
  const keyringPath = path.join(root, 'keyring.json');
  writeFileSync(
    keyringPath,
    JSON.stringify({ keys: [sender.keyringEntry, recipient.keyringEntry] }),
    'utf8'
  );
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('filesystem-validation-fixture'),
        meta: {},
      },
    ],
  });
  const imagePath = path.join(root, 'sample.knolo');
  writeFileSync(imagePath, image.bytes);

  const senderConfig = {
    identity: {
      principal: sender.principal,
      keyId: sender.keyId,
      privateKeyPath: sender.privateKeyPath,
      keyringPath,
    },
    listen: { host: '127.0.0.1', port: 0 },
    tls: { certPath: '', keyPath: '', caPath: '' },
    peers: {
      'agent-b': {
        principal: recipient.principal,
        url: 'https://127.0.0.1:9443',
      },
    },
    policy: {
      receive: {
        senders: [recipient.principal],
        kinds: ['knowledge-image'],
        maxBytes: 1_000_000,
        namespaces: [],
      },
      adopt: 'deny',
    },
  };
  const recipientConfig = {
    identity: {
      principal: recipient.principal,
      keyId: recipient.keyId,
      privateKeyPath: recipient.privateKeyPath,
      keyringPath,
    },
    listen: { host: '127.0.0.1', port: 0 },
    tls: { certPath: '', keyPath: '', caPath: '' },
    peers: {
      'agent-a': {
        principal: sender.principal,
        url: 'https://127.0.0.1:9444',
      },
    },
    policy: {
      receive: {
        senders: [sender.principal],
        kinds: ['knowledge-image'],
        maxBytes: 1_000_000,
        namespaces: [],
      },
      adopt: 'deny',
    },
  };
  return { root, imagePath, senderConfig, recipientConfig };
}

test('exportExchangeDirectory validates now, ttlMs, and expiresAt safe-integer bounds', async (t) => {
  const fx = makeFixture();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));
  const outDir = path.join(fx.root, 'out');

  for (const badNow of [-1, -0, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(
      () =>
        exportExchangeDirectory(fx.senderConfig, {
          imagePath: fx.imagePath,
          to: 'agent-b',
          outDir,
          now: badNow,
        }),
      /non-negative safe integer/
    );
  }

  for (const badTtl of [0, -100, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(
      () =>
        exportExchangeDirectory(fx.senderConfig, {
          imagePath: fx.imagePath,
          to: 'agent-b',
          outDir,
          now: NOW,
          ttlMs: badTtl,
        }),
      /positive safe integer/
    );
  }

  await assert.rejects(
    () =>
      exportExchangeDirectory(fx.senderConfig, {
        imagePath: fx.imagePath,
        to: 'agent-b',
        outDir,
        now: Number.MAX_SAFE_INTEGER - 10,
        ttlMs: 100,
      }),
    /expiresAt exceeds safe integer range/
  );
});

test('importExchangeDirectory rejects invalid now and oversized offer.cbor before reading, while normal handoff succeeds', async (t) => {
  const fx = makeFixture();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));
  const homeDir = path.join(fx.root, 'home');
  const oversizedDir = path.join(fx.root, 'oversized');
  mkdirSync(oversizedDir, { recursive: true });
  writeFileSync(
    path.join(oversizedDir, 'offer.cbor'),
    Buffer.alloc(KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 + 1, 0x61)
  );

  await assert.rejects(
    () =>
      importExchangeDirectory(fx.recipientConfig, {
        directory: oversizedDir,
        now: -0,
        homeDir,
      }),
    /non-negative safe integer/
  );

  await assert.rejects(
    () =>
      importExchangeDirectory(fx.recipientConfig, {
        directory: oversizedDir,
        now: NOW,
        homeDir,
      }),
    /exceeds wire size limit/
  );

  const handoffDir = path.join(fx.root, 'handoff');
  const exported = await exportExchangeDirectory(fx.senderConfig, {
    imagePath: fx.imagePath,
    to: 'agent-b',
    outDir: handoffDir,
    now: NOW,
    ttlMs: 60_000,
  });
  const imported = await importExchangeDirectory(fx.recipientConfig, {
    directory: handoffDir,
    now: NOW,
    homeDir,
  });
  assert.equal(imported.sha256, exported.sha256);
});

test('failed artifact publication leaves the previous offline handoff importable', async (t) => {
  const fx = makeFixture();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));
  const outDir = path.join(fx.root, 'handoff');
  const input = { imagePath: fx.imagePath, to: 'agent-b', outDir, now: NOW };
  const first = await exportExchangeDirectory(fx.senderConfig, input);
  const offerPath = path.join(outDir, 'offer.cbor');
  const previousOffer = readFileSync(offerPath);
  const secondImage = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('updated offline handoff'),
        meta: {},
      },
    ],
  });
  const secondPath = path.join(fx.root, 'updated.knolo');
  writeFileSync(secondPath, secondImage.bytes);
  const secondSha = createHash('sha256')
    .update(secondImage.bytes)
    .digest('hex');
  assert.notEqual(secondSha, first.sha256);
  const blockedTarget = path.join(outDir, `${secondSha}.knolo`);
  mkdirSync(blockedTarget);
  await assert.rejects(() =>
    exportExchangeDirectory(fx.senderConfig, {
      ...input,
      imagePath: secondPath,
    })
  );
  assert.deepEqual(readFileSync(offerPath), previousOffer);
  const imported = await importExchangeDirectory(fx.recipientConfig, {
    directory: outDir,
    now: NOW,
    homeDir: path.join(fx.root, 'home'),
  });
  assert.equal(imported.sha256, first.sha256);
  assert.equal(imported.stateRoot, first.stateRoot);

  rmSync(blockedTarget, { recursive: true });
  const updated = await exportExchangeDirectory(fx.senderConfig, {
    ...input,
    imagePath: secondPath,
  });
  const next = await importExchangeDirectory(fx.recipientConfig, {
    directory: outDir,
    now: NOW,
    homeDir: path.join(fx.root, 'home'),
  });
  assert.equal(next.sha256, updated.sha256);
  assert.equal(next.stateRoot, updated.stateRoot);
});

test('a failed first artifact publication does not create an offer', async (t) => {
  const fx = makeFixture();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));
  const sha256 = createHash('sha256')
    .update(readFileSync(fx.imagePath))
    .digest('hex');
  const outDir = path.join(fx.root, 'handoff');
  mkdirSync(path.join(outDir, `${sha256}.knolo`), { recursive: true });
  await assert.rejects(() =>
    exportExchangeDirectory(fx.senderConfig, {
      imagePath: fx.imagePath,
      to: 'agent-b',
      outDir,
      now: NOW,
    })
  );
  assert.equal(existsSync(path.join(outDir, 'offer.cbor')), false);
});
