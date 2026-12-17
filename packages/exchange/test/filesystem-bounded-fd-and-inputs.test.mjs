import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  exportExchangeDirectory,
  importExchangeDirectory,
} from '../dist/index.js';

const NOW = 1_700_000_000_000;

function makeFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-fs-fd-'));
  const makeId = (principal, keyId) => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const rawPublic = publicKey
      .export({ type: 'spki', format: 'der' })
      .subarray(-32);
    const keyPath = path.join(root, `${principal}.key.pem`);
    writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }));
    return {
      principal,
      keyId,
      keyPath,
      entry: {
        principal,
        keyId,
        publicKey: Buffer.from(rawPublic).toString('base64'),
      },
    };
  };
  const sender = makeId('agent-a', 'agent-a-1');
  const recipient = makeId('agent-b', 'agent-b-1');
  const keyringPath = path.join(root, 'keyring.json');
  writeFileSync(
    keyringPath,
    JSON.stringify({ keys: [sender.entry, recipient.entry] })
  );
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('fd-bounded-fixture'),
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
      privateKeyPath: sender.keyPath,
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
      privateKeyPath: recipient.keyPath,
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

test('exportExchangeDirectory and importExchangeDirectory validate input objects, own properties, and non-blank paths', async () => {
  const { root, imagePath, senderConfig, recipientConfig } = makeFixture();
  try {
    const outDir = path.join(root, 'handoff');
    await assert.rejects(
      () => exportExchangeDirectory(senderConfig, null),
      /input must be an object/i
    );
    await assert.rejects(
      () => importExchangeDirectory(recipientConfig, null),
      /input must be an object/i
    );
    await assert.rejects(
      () =>
        exportExchangeDirectory(senderConfig, {
          imagePath,
          to: 'agent-b',
          outDir: '   ',
          now: NOW,
        }),
      /outDir must be a non-empty string/i
    );
    await assert.rejects(
      () =>
        importExchangeDirectory(recipientConfig, {
          directory: '',
          now: NOW,
          homeDir: path.join(root, 'home'),
        }),
      /directory must be a non-empty string/i
    );
    await assert.rejects(
      () =>
        importExchangeDirectory(recipientConfig, {
          directory: outDir,
          now: NOW,
          homeDir: null,
        }),
      /homeDir must be a non-empty string/i
    );
    const inheritedExport = Object.create({
      imagePath,
      to: 'agent-b',
      outDir,
      now: NOW,
    });
    await assert.rejects(
      () => exportExchangeDirectory(senderConfig, inheritedExport),
      /non-negative safe integer/i
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('exportExchangeDirectory and importExchangeDirectory reject non-regular files (directories and FIFOs) without hanging', async () => {
  const { root, senderConfig, recipientConfig } = makeFixture();
  try {
    const dirAsImage = path.join(root, 'dir-image');
    mkdirSync(dirAsImage, { recursive: true });
    await assert.rejects(
      () =>
        exportExchangeDirectory(senderConfig, {
          imagePath: dirAsImage,
          to: 'agent-b',
          outDir: path.join(root, 'out-dir-img'),
          now: NOW,
        }),
      /regular file/i
    );

    const handoffDir = path.join(root, 'fifo-handoff');
    mkdirSync(handoffDir, { recursive: true });
    if (process.platform !== 'win32') {
      const fifoOffer = path.join(handoffDir, 'offer.cbor');
      execFileSync('mkfifo', [fifoOffer]);
      await assert.rejects(
        () =>
          importExchangeDirectory(recipientConfig, {
            directory: handoffDir,
            now: NOW,
            homeDir: path.join(root, 'home'),
          }),
        /regular file/i
      );
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
