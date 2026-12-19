import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

function image(text) {
  return createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: encoder.encode(text), meta: {} }],
  });
}

// A recipient home with one accepted, verified receipt and its cached image.
async function fixture(root) {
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
  const incoming = image('The received image.\n');
  const artifact = describeKnowledgeExchangeArtifactV1(incoming.bytes);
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
    incoming.bytes
  );
  return { config, home, receipt };
}

test('adopt does not report a store another writer created as its own', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-adopt-race-'));
  const realStat = fsp.stat;
  t.after(async () => {
    fsp.stat = realStat;
    syncBuiltinESMExports();
    await rm(root, { recursive: true, force: true });
  });
  const { config, home, receipt } = await fixture(root);
  const storePath = path.join(root, 'store.knolo');
  const other = image('A different image another writer adopted.\n');

  // adopt sees no store, then another writer creates it before adopt opens
  // the path. Patching the builtin makes that interleaving deterministic.
  fsp.stat = async (target, ...rest) => {
    try {
      return await realStat(target, ...rest);
    } catch (error) {
      if (path.resolve(String(target)) === storePath)
        await writeFile(storePath, other.bytes);
      throw error;
    }
  };
  syncBuiltinESMExports();

  await assert.rejects(
    adoptExchangeReceipt(config, {
      receiptId: receipt.receiptId,
      storePath,
      homeDir: home,
      now: NOW,
    }),
    /created by another writer/
  );
  const onDisk = mountKnowledgeImageV5(new Uint8Array(readFileSync(storePath)));
  assert.equal(onDisk.stateRoot, other.stateRoot);
  assert.notEqual(onDisk.stateRoot, receipt.stateRoot);
});

test('adopt still creates a missing store from the received image', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-adopt-race-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { config, home, receipt } = await fixture(root);
  const storePath = path.join(root, 'store.knolo');
  const result = await adoptExchangeReceipt(config, {
    receiptId: receipt.receiptId,
    storePath,
    homeDir: home,
    now: NOW,
  });
  assert.equal(result.relation, 'created');
  assert.equal(result.stateRoot, receipt.stateRoot);
  const onDisk = mountKnowledgeImageV5(new Uint8Array(readFileSync(storePath)));
  assert.equal(onDisk.stateRoot, receipt.stateRoot);
});
