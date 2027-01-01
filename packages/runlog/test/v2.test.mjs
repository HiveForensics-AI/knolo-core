import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile, cp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  FakeTimestampProvider,
  anchorRunCheckpoint,
  exportRunLog,
  proveRunEntry,
  readRunCheckpoints,
  renderRunReport,
  signRunCheckpoint,
  startRunLog,
  verifyRunEntry,
  verifyRunExport,
  verifyRunLog,
  verifyRunReport,
  verifyRunTree,
  runMerkleRoot,
} from '../dist/index.js';

const policyDigest = `sha256-${'ab'.repeat(32)}`;

function keys() {
  const pair = generateKeyPairSync('ed25519');
  const pkcs8 = pair.privateKey.export({ format: 'der', type: 'pkcs8' });
  const spki = pair.publicKey.export({ format: 'der', type: 'spki' });
  return {
    seed: pkcs8.subarray(pkcs8.length - 32),
    publicKey: spki.subarray(spki.length - 32),
    pkcs8,
  };
}

function keyring(publicKey, keyId = 'runlog-1') {
  return {
    keys: [
      {
        principal: 'auditor',
        keyId,
        publicKey: new Uint8Array(publicKey),
      },
    ],
  };
}

async function tempDir() {
  return mkdtemp(path.join(os.tmpdir(), 'knolo-runlog-v2-'));
}

async function recordPlain(dir, extras = {}) {
  const run = await startRunLog({
    dir,
    agentId: extras.agentId ?? 'support-agent',
    input: { task: 'refund policy' },
    policyDigest,
    clock: () => 1_767_225_600_000,
    parentRun: extras.parentRun,
  });
  const stepId = await run.step();
  await run.modelCall({
    stepId,
    provider: 'local',
    modelId: 'demo',
    params: { temperature: '0' },
    prompt: new TextEncoder().encode('refunds?'),
    response: new TextEncoder().encode('30 days'),
  });
  await run.toolCall({
    stepId,
    callId: extras.callId ?? 'call-1',
    tool: 'knolo_search',
    input: { query: 'refunds' },
  });
  await run.approval({
    callId: extras.callId ?? 'call-1',
    decision: 'allow',
    approver: 'operator',
  });
  await run.toolResult({
    callId: extras.callId ?? 'call-1',
    output: { hits: 1 },
    status: 'ok',
  });
  if (extras.child) {
    await run.recordChildRun({
      stepId,
      childRunId: extras.child.runId,
      agentId: extras.child.agentId,
    });
    await run.recordChildResult({
      childRunId: extras.child.runId,
      childRunRoot: extras.child.runRoot,
    });
  }
  if (extras.children) {
    for (const child of extras.children) {
      await run.recordChildRun({
        stepId,
        childRunId: child.runId,
        agentId: child.agentId,
      });
      await run.recordChildResult({
        childRunId: child.runId,
        childRunRoot: child.runRoot,
      });
    }
  }
  await run.completeStep(stepId);
  const seal = await run.complete({
    answer: extras.answer ?? 'Refunds are available within 30 days.',
    status: 'ok',
    retrievalSeqs: [],
  });
  return { run, seal, stepId };
}

test('unsigned logs verify and require-signature fails closed', async () => {
  const dir = await tempDir();
  try {
    await recordPlain(dir);
    const unsigned = await verifyRunLog(dir);
    assert.equal(unsigned.ok, true);
    assert.equal(unsigned.signed, false);
    const required = await verifyRunLog(dir, { requireSignature: true });
    assert.equal(required.ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('signed checkpoints verify and reject tampering, untrusted keys, and truncation', async () => {
  const dir = await tempDir();
  try {
    const material = keys();
    await recordPlain(dir);
    const checkpoint = await signRunCheckpoint(dir, {
      keyId: 'runlog-1',
      sign: async (bytes) => {
        const { sign, createPrivateKey } = await import('node:crypto');
        const key = createPrivateKey({
          key: Buffer.concat([
            Buffer.from('302e020100300506032b657004220420', 'hex'),
            material.seed,
          ]),
          format: 'der',
          type: 'pkcs8',
        });
        return new Uint8Array(sign(null, Buffer.from(bytes), key));
      },
    });
    const unbound = await verifyRunLog(dir);
    assert.equal(unbound.ok, true, unbound.ok ? '' : unbound.message);
    assert.equal(unbound.signed, false);
    const required = await verifyRunLog(dir, { requireSignature: true });
    assert.equal(required.ok, false);

    const ok = await verifyRunLog(dir, { keys: keyring(material.publicKey) });
    assert.equal(ok.ok, true, ok.ok ? '' : ok.message);
    assert.equal(ok.signed, true);

    const untrusted = await verifyRunLog(dir, {
      keys: keyring(keys().publicKey),
    });
    assert.equal(untrusted.ok, false);

    const checkpoints = await readRunCheckpoints(dir);
    checkpoints[0].signature.value = Buffer.alloc(64).toString('base64');
    await writeFile(
      path.join(dir, 'run.checkpoints.jsonl'),
      `${JSON.stringify(checkpoints[0])}\n`
    );
    const changed = await verifyRunLog(dir, {
      keys: keyring(material.publicKey),
    });
    assert.equal(changed.ok, false);

    await writeFile(
      path.join(dir, 'run.checkpoints.jsonl'),
      `${JSON.stringify(checkpoint)}\n`
    );
    const lines = (await readFile(path.join(dir, 'run.jsonl'), 'utf8'))
      .trim()
      .split('\n');
    await writeFile(
      path.join(dir, 'run.jsonl'),
      `${lines.slice(0, -1).join('\n')}\n`
    );
    const truncated = await verifyRunLog(dir, {
      keys: keyring(material.publicKey),
      allowIncomplete: true,
    });
    assert.equal(truncated.ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('timestamp anchors verify offline and reject a different digest', async () => {
  const dir = await tempDir();
  const originalFetch = globalThis.fetch;
  try {
    const material = keys();
    const tsa = keys();
    await recordPlain(dir);
    const checkpoint = await signRunCheckpoint(dir, {
      keyId: 'runlog-1',
      sign: async (bytes) => {
        const { sign, createPrivateKey } = await import('node:crypto');
        const key = createPrivateKey({
          key: Buffer.concat([
            Buffer.from('302e020100300506032b657004220420', 'hex'),
            material.seed,
          ]),
          format: 'der',
          type: 'pkcs8',
        });
        return new Uint8Array(sign(null, Buffer.from(bytes), key));
      },
    });
    const provider = new FakeTimestampProvider({
      privateKey: tsa.seed,
      publicKey: tsa.publicKey,
      clock: () => 1_767_225_600_000,
    });
    await anchorRunCheckpoint(dir, checkpoint, provider);
    globalThis.fetch = async () => {
      throw new Error('network');
    };
    const ok = await verifyRunLog(dir, {
      keys: keyring(material.publicKey),
      timestampRoots: [new Uint8Array(tsa.publicKey)],
      requireAnchor: true,
    });
    assert.equal(ok.ok, true, ok.ok ? '' : ok.message);
    assert.equal(ok.anchored, true);

    const checkpoints = await readRunCheckpoints(dir);
    const last = checkpoints[checkpoints.length - 1];
    const token = JSON.parse(
      Buffer.from(last.anchors[0].token, 'base64').toString()
    );
    token.digest = `sha256-${'00'.repeat(32)}`;
    last.anchors[0].token = Buffer.from(JSON.stringify(token)).toString(
      'base64'
    );
    await writeFile(
      path.join(dir, 'run.checkpoints.jsonl'),
      `${checkpoints.map((item) => JSON.stringify(item)).join('\n')}\n`
    );
    const bad = await verifyRunLog(dir, {
      keys: keyring(material.publicKey),
      timestampRoots: [new Uint8Array(tsa.publicKey)],
    });
    assert.equal(bad.ok, false);
  } finally {
    globalThis.fetch = originalFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test('export verifies after copy, report escapes HTML, and tampering fails', async () => {
  const dir = await tempDir();
  try {
    await recordPlain(dir, {
      answer: 'Refunds <script>alert(1)</script> within 30 days.',
    });
    const exported = path.join(dir, 'export');
    await exportRunLog(path.join(dir), { out: exported });
    const copied = path.join(dir, 'copied');
    await cp(exported, copied, { recursive: true });
    const verified = await verifyRunExport(copied);
    assert.equal(verified.ok, true, verified.ok ? '' : verified.message);

    const html = await renderRunReport(copied, { format: 'html' });
    assert.match(html, /model.call/);
    assert.match(html, /tool.call/);
    assert.match(html, /approval/);
    assert.match(html, /run.completed/);
    assert.equal(html.includes('<script>alert(1)</script>'), false);
    const reportPath = path.join(dir, 'report.html');
    await writeFile(reportPath, html);
    const reportOk = await verifyRunReport(reportPath, copied);
    assert.equal(reportOk.ok, true, reportOk.message);

    await writeFile(path.join(copied, 'run.json'), '{}\n');
    await assert.rejects(() => verifyRunExport(copied));
    await assert.rejects(() => exportRunLog(path.join(dir), { out: exported }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('parent with two children verifies and missing, mismatched, or cyclic children fail', async () => {
  const root = await tempDir();
  try {
    const childA = path.join(root, 'child-a');
    const childB = path.join(root, 'child-b');
    const parent = path.join(root, 'parent');
    const first = await recordPlain(childA, {
      agentId: 'child-a',
      parentRun: { runId: 'run_aaaaaaaaaaaaaaaaaaaaaaaa' },
    });
    const second = await recordPlain(childB, {
      agentId: 'child-b',
      parentRun: { runId: 'run_aaaaaaaaaaaaaaaaaaaaaaaa' },
    });
    // Recreate children with the real parent id after parent starts.
    await rm(childA, { recursive: true, force: true });
    await rm(childB, { recursive: true, force: true });
    const parentRun = await startRunLog({
      dir: parent,
      agentId: 'parent',
      input: { task: 'parent' },
      policyDigest,
      clock: () => 1_767_225_600_000,
    });
    const a = await recordPlain(childA, {
      agentId: 'child-a',
      parentRun: { runId: parentRun.runId },
    });
    const b = await recordPlain(childB, {
      agentId: 'child-b',
      parentRun: { runId: parentRun.runId },
    });
    const stepId = await parentRun.step();
    await parentRun.recordChildRun({
      stepId,
      childRunId: a.seal.runId,
      agentId: 'child-a',
    });
    await parentRun.recordChildResult({
      childRunId: a.seal.runId,
      childRunRoot: a.seal.runRoot,
    });
    await parentRun.recordChildRun({
      stepId,
      childRunId: b.seal.runId,
      agentId: 'child-b',
    });
    await parentRun.recordChildResult({
      childRunId: b.seal.runId,
      childRunRoot: b.seal.runRoot,
    });
    await parentRun.completeStep(stepId);
    await parentRun.complete({
      answer: 'done',
      status: 'ok',
      retrievalSeqs: [],
    });
    const runs = {
      [a.seal.runId]: childA,
      [b.seal.runId]: childB,
    };
    const ok = await verifyRunTree(parent, {
      resolveRun: async (runId) => runs[runId] ?? null,
    });
    assert.equal(ok.ok, true, ok.ok ? '' : ok.message);

    const missing = await verifyRunTree(parent, {
      resolveRun: async () => null,
    });
    assert.equal(missing.ok, false);

    const mismatched = await verifyRunTree(parent, {
      resolveRun: async (runId) =>
        runId === a.seal.runId ? childB : (runs[runId] ?? null),
    });
    assert.equal(mismatched.ok, false);

    const cyclicParent = path.join(root, 'cycle-parent');
    const cyclicChild = path.join(root, 'cycle-child');
    const cycleParentRun = await startRunLog({
      dir: cyclicParent,
      agentId: 'cycle-parent',
      input: { task: 'cycle' },
      policyDigest,
      clock: () => 1_767_225_600_000,
    });
    const cycleChild = await recordPlain(cyclicChild, {
      agentId: 'cycle-child',
      parentRun: { runId: cycleParentRun.runId },
    });
    const cycleStep = await cycleParentRun.step();
    await cycleParentRun.recordChildRun({
      stepId: cycleStep,
      childRunId: cycleChild.seal.runId,
      agentId: 'cycle-child',
    });
    await cycleParentRun.recordChildResult({
      childRunId: cycleChild.seal.runId,
      childRunRoot: cycleChild.seal.runRoot,
    });
    await cycleParentRun.completeStep(cycleStep);
    await cycleParentRun.complete({
      answer: 'cycle',
      status: 'ok',
      retrievalSeqs: [],
    });
    // Point the child resolver at the parent to force a cycle through parent id mismatch or revisit.
    const cycle = await verifyRunTree(cyclicParent, {
      resolveRun: async () => cyclicParent,
    });
    assert.equal(cycle.ok, false);
    void first;
    void second;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('inclusion proofs verify unchanged entries and fail for changed entries', async () => {
  const dir = await tempDir();
  try {
    await recordPlain(dir);
    const proof = await proveRunEntry(dir, 1);
    const root = await runMerkleRoot(dir);
    assert.equal(verifyRunEntry(proof, root), true);
    proof.entryDigest = `sha256-${'11'.repeat(32)}`;
    assert.equal(verifyRunEntry(proof, root), false);
    const plain = await verifyRunLog(dir);
    assert.equal(plain.ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('journal links verify after archive and fail when a receipt disappears without prune', async () => {
  const dir = await tempDir();
  try {
    const auditDir = path.join(dir, 'audit');
    await mkdir(auditDir);
    const receiptId = 'qr_0123456789abcdef01234567';
    const receipt = {
      receiptId,
      version: 'openclaw-knolo-query-v1',
      byteSha256: '00',
    };
    await writeFile(
      path.join(auditDir, `${receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(auditDir, 'journal.jsonl'),
      `${JSON.stringify({
        version: 'knolo-receipt-journal-v1',
        seq: 0,
        kind: 'receipt',
        receiptId,
        receiptSha256: '00'.repeat(32),
        prevEntrySha256: null,
        recordedAt: '2026-12-01T00:00:00.000Z',
        entrySha256: '11'.repeat(32),
      })}\n`
    );
    const runDir = path.join(dir, 'run');
    const run = await startRunLog({
      dir: runDir,
      agentId: 'support-agent',
      input: { task: 'refund policy' },
      policyDigest,
      clock: () => 1_767_225_600_000,
    });
    const stepId = await run.step();
    await run.retrieval({
      stepId,
      receiptId,
      receiptDigest: `sha256-${'22'.repeat(32)}`,
      packDigest: `sha256-${'33'.repeat(32)}`,
      packDigestType: 'image-bytes',
      journalSeq: 0,
    });
    await run.completeStep(stepId);
    await run.complete({
      answer: 'done',
      status: 'ok',
      retrievalSeqs: [2],
    });
    await mkdir(path.join(auditDir, 'archive'));
    await writeFile(
      path.join(auditDir, 'archive', `${receiptId}.json`),
      await readFile(path.join(auditDir, `${receiptId}.json`))
    );
    await rm(path.join(auditDir, `${receiptId}.json`));
    const archived = await verifyRunLog(runDir, {
      journal: auditDir,
      requireLinkedEvidence: false,
    });
    assert.equal(archived.ok, true, archived.ok ? '' : archived.message);
    await rm(path.join(auditDir, 'archive', `${receiptId}.json`));
    const missing = await verifyRunLog(runDir, {
      journal: auditDir,
      requireLinkedEvidence: false,
    });
    assert.equal(missing.ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
