import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire, syncBuiltinESMExports } from 'node:module';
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
const fsPromises = createRequire(import.meta.url)('node:fs/promises');

async function handoffFixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'knolo-exchange-handoff-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const keys = [];
  const pems = {};
  for (const principal of ['agent-a', 'agent-b']) {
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
    pems[principal] = path.join(root, `${principal}.pem`);
    await writeFile(
      pems[principal],
      `-----BEGIN PRIVATE KEY-----\n${pkcs8.toString('base64')}\n-----END PRIVATE KEY-----\n`
    );
    keys.push({
      principal,
      keyId: `${principal}-1`,
      publicKey: raw.toString('base64'),
    });
  }
  const keyring = path.join(root, 'keyring.json');
  await writeFile(keyring, JSON.stringify({ keys }));
  const config = (principal, peer) => ({
    identity: {
      principal,
      keyId: `${principal}-1`,
      privateKeyPath: pems[principal],
      keyringPath: keyring,
    },
    peers: {
      [peer]: {
        principal: peer,
        keyId: `${peer}-1`,
        url: 'https://127.0.0.1:9',
      },
    },
    policy: {
      receive: {
        senders: [peer],
        kinds: ['knowledge-image'],
        maxBytes: 1_000_000,
        namespaces: [],
      },
      adopt: 'deny',
    },
  });
  return {
    root,
    sender: config('agent-a', 'agent-b'),
    recipient: config('agent-b', 'agent-a'),
  };
}

async function exportImage(fixture) {
  const imagePath = path.join(fixture.root, 'image.knolo');
  await writeFile(
    imagePath,
    createKnowledgeImageV5({
      objects: [
        {
          kind: 'metadata',
          bytes: new TextEncoder().encode('handoff'),
          meta: {},
        },
      ],
    }).bytes
  );
  return exportExchangeDirectory(fixture.sender, {
    imagePath,
    to: 'agent-b',
    outDir: path.join(fixture.root, 'handoff'),
    now: NOW,
  });
}

test('an oversized offer.cbor is refused before it is read', async (t) => {
  const fixture = await handoffFixture(t);
  const directory = path.join(fixture.root, 'oversized');
  await mkdir(directory);
  await writeFile(
    path.join(directory, 'offer.cbor'),
    Buffer.alloc(KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 + 1)
  );
  const homeDir = path.join(fixture.root, 'home');
  await assert.rejects(
    importExchangeDirectory(fixture.recipient, {
      directory,
      now: NOW,
      homeDir,
    }),
    /V5 exchange offer exceeds wire size limit\./
  );
  assert.equal(existsSync(path.join(homeDir, 'exchange')), false);
});

test('a handoff image that grows after its size check is not buffered', async (t) => {
  const fixture = await handoffFixture(t);
  const exported = await exportImage(fixture);
  const imageName = `${exported.sha256}.knolo`;
  // Grow the image right after the importer checks its size, as a copy that
  // is still being written, or a swapped file, would. Both a path stat() and
  // a handle stat() count as the check, and every byte read is counted.
  const real = {
    open: fsPromises.open,
    readFile: fsPromises.readFile,
    stat: fsPromises.stat,
  };
  const isImage = (file) => path.basename(String(file)) === imageName;
  const grow = (file) => appendFile(file, Buffer.alloc(4 * 1024 * 1024));
  let imageBytesRead = 0;
  fsPromises.stat = async (file, ...rest) => {
    const info = await real.stat(file, ...rest);
    if (isImage(file)) await grow(file);
    return info;
  };
  fsPromises.readFile = async (file, ...rest) => {
    const bytes = await real.readFile(file, ...rest);
    if (isImage(file)) imageBytesRead += bytes.length;
    return bytes;
  };
  fsPromises.open = async (file, ...rest) => {
    const handle = await real.open(file, ...rest);
    if (!isImage(file)) return handle;
    const handleStat = handle.stat.bind(handle);
    const handleRead = handle.read.bind(handle);
    handle.stat = async (...args) => {
      const info = await handleStat(...args);
      await grow(file);
      return info;
    };
    handle.read = async (...args) => {
      const result = await handleRead(...args);
      imageBytesRead += result.bytesRead;
      return result;
    };
    return handle;
  };
  syncBuiltinESMExports();
  t.after(() => {
    Object.assign(fsPromises, real);
    syncBuiltinESMExports();
  });
  const homeDir = path.join(fixture.root, 'home');
  await assert.rejects(
    importExchangeDirectory(fixture.recipient, {
      directory: exported.directory,
      now: NOW,
      homeDir,
    }),
    /V5 exchange handoff file changed while it was read\./
  );
  assert.ok(imageBytesRead <= 1_000_000, `read ${imageBytesRead} bytes`);
  assert.equal(existsSync(path.join(homeDir, 'cache')), false);
  assert.equal(existsSync(path.join(homeDir, 'exchange')), false);
});

test('an unchanged handoff still imports', async (t) => {
  const fixture = await handoffFixture(t);
  const exported = await exportImage(fixture);
  const imported = await importExchangeDirectory(fixture.recipient, {
    directory: exported.directory,
    now: NOW,
    homeDir: path.join(fixture.root, 'home'),
  });
  assert.equal(imported.sha256, exported.sha256);
  assert.equal(imported.stateRoot, exported.stateRoot);
});

test(
  'a FIFO offer.cbor is refused without waiting for a writer',
  { skip: process.platform === 'win32' && 'Windows has no mkfifo' },
  async (t) => {
    const fixture = await handoffFixture(t);
    const directory = path.join(fixture.root, 'fifo');
    await mkdir(directory);
    execFileSync('mkfifo', [path.join(directory, 'offer.cbor')]);
    await assert.rejects(
      importExchangeDirectory(fixture.recipient, {
        directory,
        now: NOW,
        homeDir: path.join(fixture.root, 'home'),
      }),
      /V5 exchange handoff entry must be a regular file\./
    );
  }
);
