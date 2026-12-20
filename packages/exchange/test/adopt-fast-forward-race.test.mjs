import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import fsp, { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeReceiptV1,
  mountKnowledgeImageV5,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
} from '@knolo/core';
import { adoptExchangeReceipt } from '../dist/index.js';

const NOW = Date.now();
const encoder = new TextEncoder();

async function fixture(root, baseImage, targetImage) {
  const sender = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const recipient = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const pkcs8 = Buffer.from(
    await crypto.subtle.exportKey('pkcs8', recipient.privateKey)
  );
  const privateKeyPath = path.join(root, 'agent-b.pem');
  await writeFile(
    privateKeyPath,
    `-----BEGIN PRIVATE KEY-----\n${pkcs8.toString('base64')}\n-----END PRIVATE KEY-----\n`
  );
  const keyringPath = path.join(root, 'keyring.json');
  await writeFile(
    keyringPath,
    JSON.stringify({
      keys: [
        {
          principal: 'agent-b',
          keyId: 'agent-b-1',
          publicKey: Buffer.from(
            await crypto.subtle.exportKey('raw', recipient.publicKey)
          ).toString('base64'),
        },
      ],
    })
  );
  const config = {
    identity: {
      principal: 'agent-b',
      keyId: 'agent-b-1',
      privateKeyPath,
      keyringPath,
    },
    policy: {
      adopt: 'allow',
      receive: {
        senders: ['agent-a'],
        kinds: ['knowledge-image'],
        maxBytes: 1 << 24,
        namespaces: [],
      },
    },
  };
  const artifact = describeKnowledgeExchangeArtifactV1(targetImage.bytes);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: artifact.sha256,
      stateRoot: artifact.stateRoot,
      sizeBytes: artifact.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'agent-a-1',
      nonce: new Uint8Array([1, 2, 3, 4]),
      issuedAt: NOW - 1000,
      expiresAt: NOW + 300_000,
    }),
    sender.privateKey,
    crypto
  );
  const receipt = await signKnowledgeExchangeReceiptWithEd25519(
    createKnowledgeExchangeReceiptV1({
      offer,
      role: 'recipient',
      decision: 'accept',
      verification: 'verified',
      policy: 'receive',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      nonce: new Uint8Array([5, 6, 7, 8]),
      issuedAt: NOW - 500,
      expiresAt: offer.expiresAt,
    }),
    recipient.privateKey,
    crypto
  );
  const home = path.join(root, 'home');
  await mkdir(path.join(home, 'exchange', 'receipts'), { recursive: true });
  await mkdir(path.join(home, 'cache', 'sha256'), { recursive: true });
  await writeFile(
    path.join(home, 'exchange', 'receipts', `${receipt.receiptId}.cbor`),
    encodeKnowledgeExchangeReceiptV1(receipt)
  );
  await writeFile(
    path.join(home, 'cache', 'sha256', `${artifact.sha256}.knolo`),
    targetImage.bytes
  );
  const storePath = path.join(root, 'store.knolo');
  await writeFile(storePath, baseImage.bytes);
  return { config, home, receipt, storePath };
}

test('adopt returns equal if another writer fast-forwards the store before lock acquisition', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-adopt-ff-race-'));
  const realReadFile = fsp.readFile;
  t.after(async () => {
    fsp.readFile = realReadFile;
    syncBuiltinESMExports();
    await rm(root, { recursive: true, force: true });
  });

  const base = createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: encoder.encode('base\n'), meta: {} }],
  });
  const target = createKnowledgeImageV5({
    baseImage: base,
    objects: [{ kind: 'chunk', bytes: encoder.encode('next\n'), meta: {} }],
  });
  const { config, home, receipt, storePath } = await fixture(
    root,
    base,
    target
  );

  fsp.readFile = async (file, ...rest) => {
    const data = await realReadFile(file, ...rest);
    if (path.resolve(String(file)) === storePath) {
      await writeFile(storePath, target.bytes);
    }
    return data;
  };
  syncBuiltinESMExports();

  const result = await adoptExchangeReceipt(config, {
    receiptId: receipt.receiptId,
    storePath,
    homeDir: home,
    now: NOW,
  });
  assert.equal(result.relation, 'equal');
  assert.equal(result.stateRoot, target.stateRoot);
  assert.equal(existsSync(`${storePath}.lock`), false);
  const onDisk = mountKnowledgeImageV5(new Uint8Array(readFileSync(storePath)));
  assert.equal(onDisk.stateRoot, target.stateRoot);
});

test('adopt refuses with adopt error if another writer diverges the store before lock acquisition', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-adopt-div-race-'));
  const realReadFile = fsp.readFile;
  t.after(async () => {
    fsp.readFile = realReadFile;
    syncBuiltinESMExports();
    await rm(root, { recursive: true, force: true });
  });

  const base = createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: encoder.encode('base\n'), meta: {} }],
  });
  const target = createKnowledgeImageV5({
    baseImage: base,
    objects: [{ kind: 'chunk', bytes: encoder.encode('target\n'), meta: {} }],
  });
  const diverged = createKnowledgeImageV5({
    baseImage: base,
    objects: [{ kind: 'chunk', bytes: encoder.encode('other\n'), meta: {} }],
  });
  const { config, home, receipt, storePath } = await fixture(
    root,
    base,
    target
  );

  fsp.readFile = async (file, ...rest) => {
    const data = await realReadFile(file, ...rest);
    if (path.resolve(String(file)) === storePath) {
      await writeFile(storePath, diverged.bytes);
    }
    return data;
  };
  syncBuiltinESMExports();

  await assert.rejects(
    () =>
      adoptExchangeReceipt(config, {
        receiptId: receipt.receiptId,
        storePath,
        homeDir: home,
        now: NOW,
      }),
    /V5 exchange adopt refused a diverged store\./
  );
  assert.equal(existsSync(`${storePath}.lock`), false);
  const onDisk = mountKnowledgeImageV5(new Uint8Array(readFileSync(storePath)));
  assert.equal(onDisk.stateRoot, diverged.stateRoot);
});
