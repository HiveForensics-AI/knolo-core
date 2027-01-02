import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeDecisionV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import { sweepRelay } from '../dist/index.js';

const NOW = 1_700_000_000_000;
const KEYRING_ROOT = `sha256-${'ab'.repeat(32)}`;

async function makeSignedDecision(offer, expiresAt, nonceFill) {
  const pair = await globalThis.crypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify']
  );
  const decision = await signKnowledgeExchangeDecisionWithEd25519(
    createKnowledgeExchangeDecisionV1({
      offer,
      decision: 'accept',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      keyringRoot: KEYRING_ROOT,
      nonce: new Uint8Array(16).fill(nonceFill),
      issuedAt: NOW,
      expiresAt,
    }),
    pair.privateKey,
    globalThis.crypto
  );
  return {
    decision,
    bytes: Buffer.from(encodeKnowledgeExchangeDecisionV1(decision)),
  };
}

test('sweepRelay removes expired and corrupt decision files while retaining active decisions', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-relay-decisions-'));
  try {
    const storePath = path.join(root, 'relay-store');
    const decisionsDir = path.join(storePath, 'decisions');
    mkdirSync(decisionsDir, { recursive: true });

    const senderPair = await globalThis.crypto.subtle.generateKey(
      { name: 'Ed25519' },
      true,
      ['sign', 'verify']
    );
    const image = createKnowledgeImageV5({
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode('relay decision retention test'),
          meta: { namespace: 'test' },
        },
      ],
    });
    const described = describeKnowledgeExchangeArtifactV1(image.bytes);
    const offer = await signKnowledgeExchangeOfferWithEd25519(
      createKnowledgeExchangeOfferV1({
        sender: 'agent-a',
        recipient: 'agent-b',
        artifactKind: 'knowledge-image',
        sha256: described.sha256,
        stateRoot: described.stateRoot,
        sizeBytes: described.sizeBytes,
        algorithm: 'Ed25519',
        keyId: 'agent-a-1',
        keyringRoot: KEYRING_ROOT,
        nonce: new Uint8Array(16).fill(1),
        issuedAt: NOW,
        expiresAt: NOW + 60_000,
      }),
      senderPair.privateKey,
      globalThis.crypto
    );

    const shortDecision = await makeSignedDecision(offer, NOW + 5_000, 2);
    const longDecision = await makeSignedDecision(offer, NOW + 30_000, 3);
    const shortPath = path.join(
      decisionsDir,
      `${shortDecision.decision.decisionId}.cbor`
    );
    const longPath = path.join(
      decisionsDir,
      `${longDecision.decision.decisionId}.cbor`
    );
    const corruptPath = path.join(decisionsDir, 'corrupt.cbor');
    const ignoredPath = path.join(decisionsDir, 'readme.txt');

    writeFileSync(shortPath, shortDecision.bytes);
    writeFileSync(longPath, longDecision.bytes);
    writeFileSync(corruptPath, Buffer.from([0xff, 0xfe, 0xfd]));
    writeFileSync(ignoredPath, 'keep non-cbor file');

    const config = {
      configPath: path.join(root, 'relay.json'),
      listen: { host: '127.0.0.1', port: 0 },
      tls: {
        certPath: path.join(root, 'c.pem'),
        keyPath: path.join(root, 'k.pem'),
      },
      storePath,
      maxBytes: 1_000_000,
      retentionMs: 1_000,
      senders: ['agent-a-1'],
    };

    // Before short decision reaches expiresAt + retentionMs: both valid decisions stay; corrupt is dropped.
    await sweepRelay(config, NOW + 5_999);
    assert.equal(existsSync(shortPath), true);
    assert.equal(existsSync(longPath), true);
    assert.equal(existsSync(corruptPath), false);
    assert.equal(existsSync(ignoredPath), true);

    // At shortDecision.expiresAt + retentionMs: short decision is swept, long decision stays.
    await sweepRelay(config, NOW + 6_000);
    assert.equal(existsSync(shortPath), false);
    assert.equal(existsSync(longPath), true);

    // At longDecision.expiresAt + retentionMs: long decision is also swept.
    await sweepRelay(config, NOW + 31_000);
    assert.equal(existsSync(longPath), false);
    assert.equal(existsSync(ignoredPath), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
