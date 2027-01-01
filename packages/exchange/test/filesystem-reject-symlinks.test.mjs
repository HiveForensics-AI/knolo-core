import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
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
  KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
  createKnowledgeImageV5,
} from '@knolo/core';
import {
  exportExchangeDirectory,
  importExchangeDirectory,
} from '../dist/index.js';

const NOW = 1_700_000_000_000;
const DIR_SYMLINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';

function tryCreateFileSymlink(target, linkPath) {
  try {
    symlinkSync(target, linkPath, 'file');
    return true;
  } catch (err) {
    if (
      process.platform === 'win32' &&
      (err?.code === 'EPERM' || err?.code === 'EACCES')
    ) {
      return false;
    }
    throw err;
  }
}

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
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-fs-sym-'));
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
        bytes: new TextEncoder().encode('exchange-symlink-hardening'),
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

test('exportExchangeDirectory and importExchangeDirectory refuse symlinks on directories and files', async (t) => {
  const fx = makeFixture();
  t.after(() => rmSync(fx.root, { recursive: true, force: true }));

  const validOutDir = path.join(fx.root, 'valid-out');
  const exported = await exportExchangeDirectory(fx.senderConfig, {
    imagePath: fx.imagePath,
    to: 'agent-b',
    outDir: validOutDir,
    now: NOW,
  });

  // 1. Directory symlink / junction rejected on both outDir and import directory.
  const realTargetDir = path.join(fx.root, 'real-dir');
  mkdirSync(realTargetDir, { recursive: true });
  const linkOutDir = path.join(fx.root, 'link-out-dir');
  symlinkSync(realTargetDir, linkOutDir, DIR_SYMLINK_TYPE);
  await assert.rejects(
    () =>
      exportExchangeDirectory(fx.senderConfig, {
        imagePath: fx.imagePath,
        to: 'agent-b',
        outDir: linkOutDir,
        now: NOW,
      }),
    /symbolic link/
  );

  const linkImportDir = path.join(fx.root, 'link-import-dir');
  symlinkSync(validOutDir, linkImportDir, DIR_SYMLINK_TYPE);
  await assert.rejects(
    () =>
      importExchangeDirectory(fx.recipientConfig, {
        directory: linkImportDir,
        now: NOW + 1000,
        homeDir: path.join(fx.root, 'home-dir-link'),
      }),
    /symbolic link/
  );

  // 2. File symlinks rejected on imagePath, offer.cbor, and <sha256>.knolo.
  const linkImage = path.join(fx.root, 'link-image.knolo');
  if (tryCreateFileSymlink(fx.imagePath, linkImage)) {
    await assert.rejects(
      () =>
        exportExchangeDirectory(fx.senderConfig, {
          imagePath: linkImage,
          to: 'agent-b',
          outDir: path.join(fx.root, 'out-from-link'),
          now: NOW,
        }),
      /symbolic link/
    );

    const symOfferDir = path.join(fx.root, 'sym-offer-dir');
    mkdirSync(symOfferDir, { recursive: true });
    symlinkSync(
      path.join(validOutDir, 'offer.cbor'),
      path.join(symOfferDir, 'offer.cbor'),
      'file'
    );
    symlinkSync(
      path.join(validOutDir, `${exported.sha256}.knolo`),
      path.join(symOfferDir, `${exported.sha256}.knolo`),
      'file'
    );
    await assert.rejects(
      () =>
        importExchangeDirectory(fx.recipientConfig, {
          directory: symOfferDir,
          now: NOW + 1000,
          homeDir: path.join(fx.root, 'home-sym-offer'),
        }),
      /symbolic link/
    );

    const symArtifactDir = path.join(fx.root, 'sym-artifact-dir');
    mkdirSync(symArtifactDir, { recursive: true });
    // Copy offer.cbor as regular file, symlink only the artifact .knolo.
    const { copyFileSync } = await import('node:fs');
    copyFileSync(
      path.join(validOutDir, 'offer.cbor'),
      path.join(symArtifactDir, 'offer.cbor')
    );
    symlinkSync(
      path.join(validOutDir, `${exported.sha256}.knolo`),
      path.join(symArtifactDir, `${exported.sha256}.knolo`),
      'file'
    );
    await assert.rejects(
      () =>
        importExchangeDirectory(fx.recipientConfig, {
          directory: symArtifactDir,
          now: NOW + 1000,
          homeDir: path.join(fx.root, 'home-sym-art'),
        }),
      /symbolic link/
    );
  }

  // 3. Regular directory + regular files still round-trip cleanly.
  const imported = await importExchangeDirectory(fx.recipientConfig, {
    directory: validOutDir,
    now: NOW + 1000,
    homeDir: path.join(fx.root, 'home-ok'),
  });
  assert.equal(imported.sha256, exported.sha256);
});

test('exportExchangeDirectory bounds oversized artifacts and both entrypoints reject NUL, -0, revoked proxies, throwing getters, and exotics', async (t) => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  const fx = makeFixture();
  t.after(() => {
    process.off('unhandledRejection', onUnhandled);
    rmSync(fx.root, { recursive: true, force: true });
  });

  // Oversized export image rejected before full read.
  const oversized = path.join(fx.root, 'oversized.knolo');
  writeFileSync(
    oversized,
    Buffer.alloc(KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 + 1)
  );
  await assert.rejects(
    () =>
      exportExchangeDirectory(fx.senderConfig, {
        imagePath: oversized,
        to: 'agent-b',
        outDir: path.join(fx.root, 'out-big'),
        now: NOW,
      }),
    /wire size limit/
  );

  // NUL / control chars / lone surrogates rejected.
  for (const badPath of ['', '   ', 'a\0b', 'a\nb', 'a\uD800b']) {
    await assert.rejects(
      () =>
        exportExchangeDirectory(fx.senderConfig, {
          imagePath: badPath,
          to: 'agent-b',
          outDir: path.join(fx.root, 'out-bad'),
          now: NOW,
        }),
      /valid file path/
    );
    await assert.rejects(
      () =>
        exportExchangeDirectory(fx.senderConfig, {
          imagePath: fx.imagePath,
          to: 'agent-b',
          outDir: badPath,
          now: NOW,
        }),
      /valid file path/
    );
    await assert.rejects(
      () =>
        importExchangeDirectory(fx.recipientConfig, {
          directory: badPath,
          now: NOW,
        }),
      /valid file path/
    );
  }

  // -0 ttlMs rejected.
  await assert.rejects(
    () =>
      exportExchangeDirectory(fx.senderConfig, {
        imagePath: fx.imagePath,
        to: 'agent-b',
        outDir: path.join(fx.root, 'out-negzero'),
        now: NOW,
        ttlMs: -0,
      }),
    /ttlMs/
  );

  // Revoked Proxy, throwing getters, and stripped exotics rejected cleanly.
  const NOOP = () => {};
  const strip = (obj) => Object.setPrototypeOf(obj, null);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const rejPromise = Promise.reject(new Error('probe'));
  rejPromise.catch(NOOP);
  for (const badInput of [
    null,
    [],
    revoked.proxy,
    strip(new Error('x')),
    strip(new WeakRef({})),
    strip(new FinalizationRegistry(NOOP)),
    strip(rejPromise),
    strip(new URL('https://example.com')),
    strip(new AbortController()),
    strip(new AbortController().signal),
    strip(new URLSearchParams('a=1')),
    Object.create({
      imagePath: fx.imagePath,
      to: 'agent-b',
      outDir: 'x',
      now: NOW,
    }),
  ]) {
    await assert.rejects(
      () => exportExchangeDirectory(fx.senderConfig, badInput),
      /plain object/
    );
    await assert.rejects(
      () => importExchangeDirectory(fx.recipientConfig, badInput),
      /plain object/
    );
  }

  await assert.rejects(
    () =>
      exportExchangeDirectory(fx.senderConfig, {
        get now() {
          throw new Error('getter-boom');
        },
      }),
    /could not be read/
  );

  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(unhandled, 0);
});
