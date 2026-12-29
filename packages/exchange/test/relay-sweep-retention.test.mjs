import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  encodeKnowledgeExchangeDecisionV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import { sweepRelay } from '../dist/relay.js';

const NOW = 1_700_000_000_000;

function relayConfig(storePath, retentionMs) {
  return {
    configPath: path.join(storePath, 'relay.json'),
    listen: { host: '127.0.0.1', port: 0 },
    tls: { certPath: '', keyPath: '' },
    storePath,
    maxBytes: 1024 * 1024,
    retentionMs,
    senders: ['agent-a-1'],
  };
}

test('sweepRelay keeps a fresh orphan blob for the upload grace without pending state', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-relay-sweep-'));
  try {
    const blobs = path.join(dir, 'blobs');
    mkdirSync(blobs, { recursive: true });
    const fresh = path.join(blobs, `${'a'.repeat(64)}.knolo`);
    const stale = path.join(blobs, `${'b'.repeat(64)}.knolo`);
    writeFileSync(fresh, 'fresh');
    writeFileSync(stale, 'stale');
    const now = Date.now();
    // Uploaded 5s ago, then the relay restarted: the in-memory pending map
    // is gone, but the README keeps an offer-less blob for at least 30s.
    utimesSync(fresh, new Date(now - 5_000), new Date(now - 5_000));
    utimesSync(stale, new Date(now - 31_000), new Date(now - 31_000));
    await sweepRelay(relayConfig(dir, 0), now);
    assert.equal(existsSync(fresh), true);
    assert.equal(existsSync(stale), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sweepRelay drops decisions past expiry plus retention', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-relay-sweep-'));
  try {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
      'sign',
      'verify',
    ]);
    const offer = await signKnowledgeExchangeOfferWithEd25519(
      createKnowledgeExchangeOfferV1({
        sender: 'agent-a',
        recipient: 'agent-b',
        artifactKind: 'knowledge-image',
        sha256: 'a'.repeat(64),
        stateRoot: `sha256-${'b'.repeat(64)}`,
        sizeBytes: 10,
        algorithm: 'Ed25519',
        keyId: 'agent-a-1',
        nonce: new Uint8Array(16).fill(1),
        issuedAt: NOW,
        expiresAt: NOW + 10_000,
      }),
      pair.privateKey,
      crypto
    );
    const decision = await signKnowledgeExchangeDecisionWithEd25519(
      createKnowledgeExchangeDecisionV1({
        offer,
        decision: 'accept',
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        nonce: new Uint8Array(16).fill(2),
        issuedAt: NOW,
        expiresAt: NOW + 10_000,
      }),
      pair.privateKey,
      crypto
    );
    const decisions = path.join(dir, 'decisions');
    mkdirSync(decisions, { recursive: true });
    const file = path.join(decisions, `${decision.decisionId}.cbor`);
    writeFileSync(file, encodeKnowledgeExchangeDecisionV1(decision));
    const malformed = path.join(decisions, `sha256-${'c'.repeat(64)}.cbor`);
    writeFileSync(malformed, 'not cbor');

    // Inside expiry + retention the stored decision stays.
    await sweepRelay(relayConfig(dir, 1_000), NOW + 10_999);
    assert.equal(existsSync(file), true);
    // Past expiry + retention it is swept, like offers and blobs.
    await sweepRelay(relayConfig(dir, 1_000), NOW + 11_000);
    assert.equal(existsSync(file), false);
    assert.equal(existsSync(malformed), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
