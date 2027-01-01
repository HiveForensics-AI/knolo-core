import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeRunV1,
  signKnowledgeRunAuthorityWithEd25519,
  verifyKnowledgeRunAuthorityWithEd25519,
} from '../dist/index.js';

const digest = (digit) => `sha256-${digit.repeat(64)}`;

test('the signer refuses a run authority envelope that no verifier accepts', async () => {
  const { privateKey, publicKey } = await webcrypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify']
  );
  const run = createKnowledgeRunV1({
    agentId: 'agent',
    imageStateRoot: digest('b'),
    input: { task: 'run' },
    createdAt: 1,
  });
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'agent',
    runId: run.runId,
    runRoot: run.runRoot,
    imageStateRoot: run.imageStateRoot,
    keyringRoot: digest('a'),
    issuedAt: 10,
    expiresAt: 30,
    algorithm: 'Ed25519',
    keyId: 'root-1',
    signature: new Uint8Array(),
  };
  const sign = (change) =>
    signKnowledgeRunAuthorityWithEd25519(
      { ...envelope, ...change },
      privateKey,
      webcrypto
    );

  for (const change of [
    { issuedAt: '2026-01-01T00:00:00Z', expiresAt: '2027-01-01T00:00:00Z' },
    { issuedAt: -1 },
    { issuedAt: 30, expiresAt: 10 },
    { issuedAt: 30 },
    { expiresAt: null },
    { issuer: ' ' },
    { subject: { id: 'agent' } },
    { version: 2 },
    { runRoot: run.runRoot.slice('sha256-'.length) },
    { keyId: '' },
    { keyringRoot: null },
  ]) {
    await assert.rejects(
      sign(change),
      /^Error: Malformed or expired V5 run authority envelope\./,
      JSON.stringify(change)
    );
  }

  const raw = await webcrypto.subtle.exportKey('raw', publicKey);
  const keys = [
    { principal: 'root', keyId: 'root-1', publicKey: new Uint8Array(raw) },
  ];
  const { valid } = await verifyKnowledgeRunAuthorityWithEd25519(
    run,
    await sign({}),
    { keyringRoot: envelope.keyringRoot, keys },
    10,
    webcrypto
  );
  assert.equal(valid, true);
});
