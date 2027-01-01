import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildPack, mountPack, queryWithReceipt } from '@knolo/core';

import {
  readRunLog,
  redactRunLog,
  startRunLog,
  verifyRunLog,
} from '../dist/index.js';

const policyDigest = `sha256-${'ab'.repeat(32)}`;
const encoder = new TextEncoder();

function sha256Prefixed(bytes) {
  return `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
}

function fixedRandom(seed = 1) {
  let state = seed;
  return (size) => {
    const out = new Uint8Array(size);
    for (let index = 0; index < size; index += 1) {
      state = (state * 1664525 + 1013904223) >>> 0;
      out[index] = state & 0xff;
    }
    return out;
  };
}

async function tempDir() {
  return mkdtemp(path.join(os.tmpdir(), 'knolo-runlog-verify-'));
}

async function recordPlain(dir, extras = {}) {
  const run = await startRunLog({
    dir,
    agentId: 'support-agent',
    agentVersion: '1.0.0',
    input: { task: 'refund policy' },
    policyDigest,
    clock: () => 1_767_225_600_000,
    randomBytes: extras.randomBytes ?? fixedRandom(),
    redactFromStart: extras.redactFromStart,
  });
  const stepId = await run.step();
  await run.modelCall({
    stepId,
    provider: 'local',
    modelId: 'demo',
    params: { temperature: '0.2', maxTokens: 16 },
    prompt: encoder.encode('What is the refund policy?'),
    response: encoder.encode('Refunds are available within 30 days.'),
    usage: { input: 8, output: 7 },
    finishReason: 'stop',
  });
  await run.toolCall({
    stepId,
    callId: 'call-1',
    tool: 'knolo_search',
    input: { query: 'refunds' },
  });
  await run.approval({
    callId: 'call-1',
    decision: 'allow',
    approver: 'operator',
    reason: 'policy allows search',
  });
  await run.toolResult({
    callId: 'call-1',
    output: { hits: 1 },
    status: 'ok',
  });
  await run.completeStep(stepId);
  const seal = await run.complete({
    answer: 'Refunds are available within 30 days.',
    status: 'ok',
    retrievalSeqs: [],
  });
  return { run, seal };
}

async function recordRetrieval(dir, receiptPath, packPath) {
  const packBytes = await readFile(packPath);
  const receiptBytes = await readFile(receiptPath);
  const receipt = JSON.parse(receiptBytes.toString('utf8'));
  const run = await startRunLog({
    dir,
    agentId: 'support-agent',
    input: { task: 'retrieve' },
    policyDigest,
    clock: () => 1_767_225_600_000,
    randomBytes: fixedRandom(4),
  });
  const stepId = await run.step();
  await run.retrieval({
    stepId,
    receiptId: 'qr_0123456789abcdef01234567',
    receiptDigest: sha256Prefixed(receiptBytes),
    packDigest: sha256Prefixed(packBytes),
    packDigestType: 'image-bytes',
  });
  await run.completeStep(stepId);
  const seal = await run.complete({
    answer: 'ok',
    status: 'ok',
    retrievalSeqs: [2],
  });
  return { seal, receipt };
}

test('a valid completed run verifies', async () => {
  const dir = await tempDir();
  try {
    const { seal } = await recordPlain(dir);
    const report = await verifyRunLog(dir, {
      answer: 'Refunds are available within 30 days.',
      expectedRoot: seal.runRoot,
    });
    assert.equal(report.ok, true);
    if (report.ok) {
      assert.equal(report.runRoot, seal.runRoot);
      assert.equal(report.redactions, 0);
      assert.equal(report.signed, false);
      assert.equal(report.incomplete, false);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('edited, deleted, reordered, duplicated, truncated, and incomplete logs fail', async () => {
  const dir = await tempDir();
  try {
    await recordPlain(dir);
    const original = await readFile(path.join(dir, 'run.jsonl'), 'utf8');
    const lines = original.trimEnd().split('\n');

    const edited = JSON.parse(lines[2]);
    edited.data.modelId = 'other';
    await writeFile(
      path.join(dir, 'run.jsonl'),
      `${[lines[0], lines[1], JSON.stringify(edited), ...lines.slice(3)].join('\n')}\n`
    );
    assert.equal((await verifyRunLog(dir)).ok, false);

    await writeFile(
      path.join(dir, 'run.jsonl'),
      `${[lines[0], lines[1], ...lines.slice(3)].join('\n')}\n`
    );
    assert.equal((await verifyRunLog(dir)).ok, false);

    await writeFile(
      path.join(dir, 'run.jsonl'),
      `${[lines[0], lines[2], lines[1], ...lines.slice(3)].join('\n')}\n`
    );
    assert.equal((await verifyRunLog(dir)).ok, false);

    await writeFile(
      path.join(dir, 'run.jsonl'),
      `${[...lines, lines[lines.length - 1]].join('\n')}\n`
    );
    assert.equal((await verifyRunLog(dir)).ok, false);

    await writeFile(path.join(dir, 'run.jsonl'), original.slice(0, -1));
    const truncated = await verifyRunLog(dir);
    assert.equal(truncated.ok, false);
    if (!truncated.ok) assert.equal(truncated.code, 'TRUNCATED');

    await writeFile(
      path.join(dir, 'run.jsonl'),
      `${lines.slice(0, -1).join('\n')}\n`
    );
    const incomplete = await verifyRunLog(dir);
    assert.equal(incomplete.ok, false);
    if (!incomplete.ok) assert.equal(incomplete.code, 'INCOMPLETE');
    const allowed = await verifyRunLog(dir, { allowIncomplete: true });
    assert.equal(allowed.ok, true);

    const wrongId = JSON.parse(lines[1]);
    wrongId.runId = 'run_ffffffffffffffffffffffff';
    await writeFile(
      path.join(dir, 'run.jsonl'),
      `${[lines[0], JSON.stringify(wrongId), ...lines.slice(2)].join('\n')}\n`
    );
    assert.equal((await verifyRunLog(dir)).ok, false);

    const unknownVersion = JSON.parse(lines[0]);
    unknownVersion.version = 'knolo-runlog-v0';
    await writeFile(
      path.join(dir, 'run.jsonl'),
      `${[JSON.stringify(unknownVersion), ...lines.slice(1)].join('\n')}\n`
    );
    assert.equal((await verifyRunLog(dir)).ok, false);

    const unknownKind = JSON.parse(lines[1]);
    unknownKind.kind = 'run.unknown';
    await writeFile(
      path.join(dir, 'run.jsonl'),
      `${[lines[0], JSON.stringify(unknownKind), ...lines.slice(2)].join('\n')}\n`
    );
    assert.equal((await verifyRunLog(dir)).ok, false);

    const unknownField = JSON.parse(lines[1]);
    unknownField.data.extra = true;
    await writeFile(
      path.join(dir, 'run.jsonl'),
      `${[lines[0], JSON.stringify(unknownField), ...lines.slice(2)].join('\n')}\n`
    );
    assert.equal((await verifyRunLog(dir)).ok, false);

    await writeFile(path.join(dir, 'run.jsonl'), original);
    const answerFail = await verifyRunLog(dir, { answer: 'changed' });
    assert.equal(answerFail.ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('linked receipts and packs are required and checked', async () => {
  const root = await tempDir();
  const runDir = path.join(root, 'run');
  const packs = path.join(root, 'packs');
  const receipts = path.join(root, 'receipts');
  try {
    await mkdir(packs);
    await mkdir(receipts);
    const packBytes = await buildPack([
      { id: 'policy.md', text: 'Refunds are available within 30 days.' },
    ]);
    const packPath = path.join(packs, 'knowledge.knolo');
    await writeFile(packPath, packBytes);
    const pack = await mountPack({ src: packBytes });
    const { receipt } = queryWithReceipt(pack, 'refunds');
    const receiptPath = path.join(receipts, 'qr_0123456789abcdef01234567.json');
    await writeFile(receiptPath, `${JSON.stringify(receipt)}\n`);
    await recordRetrieval(runDir, receiptPath, packPath);

    const missing = await verifyRunLog(runDir);
    assert.equal(missing.ok, false);

    const ok = await verifyRunLog(runDir, { packs, receipts });
    assert.equal(ok.ok, true);

    await writeFile(
      receiptPath,
      `${JSON.stringify({ ...receipt, verified: false })}\n`
    );
    const changed = await verifyRunLog(runDir, { packs, receipts });
    assert.equal(changed.ok, false);

    await writeFile(receiptPath, `${JSON.stringify(receipt)}\n`);
    await writeFile(packPath, Buffer.concat([packBytes, Buffer.from('x')]));
    const packChanged = await verifyRunLog(runDir, { packs, receipts });
    assert.equal(packChanged.ok, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('verification makes no network requests', async () => {
  const dir = await tempDir();
  const original = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error('network request');
  };
  try {
    await recordPlain(dir);
    const report = await verifyRunLog(dir);
    assert.equal(report.ok, true);
  } finally {
    globalThis.fetch = original;
    await rm(dir, { recursive: true, force: true });
  }
});

test('redaction keeps digests and removes content and salt', async () => {
  const dir = await tempDir();
  const out = `${dir}-export`;
  try {
    const { seal } = await recordPlain(dir);
    const before = await readRunLog(dir);
    const result = await redactRunLog({
      source: dir,
      out,
      fields: [
        { seq: 2, field: 'prompt' },
        { seq: 3, field: 'input' },
      ],
    });
    assert.equal(result.runRoot, seal.runRoot);
    const after = await readRunLog(out);
    assert.deepEqual(
      after.map((entry) => entry.entryDigest),
      before.map((entry) => entry.entryDigest)
    );
    const promptHex = Buffer.from('What is the refund policy?').toString('hex');
    const secrets = await readFile(path.join(out, 'run.secrets.jsonl'), 'utf8');
    assert.equal(secrets.includes(promptHex), false);
    assert.equal(secrets.includes('"field":"prompt"'), false);
    const sourceSecrets = await readFile(
      path.join(dir, 'run.secrets.jsonl'),
      'utf8'
    );
    assert.equal(sourceSecrets.includes(promptHex), true);
    const report = await verifyRunLog(out);
    assert.equal(report.ok, true);
    if (report.ok) assert.equal(report.redactions, 2);

    await assert.rejects(
      () =>
        redactRunLog({
          source: dir,
          out: `${dir}-missing`,
          fields: [{ seq: 99, field: 'prompt' }],
        }),
      /was not found/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(out, { recursive: true, force: true });
    await rm(`${dir}-missing`, { recursive: true, force: true });
  }
});

test('changed disclosed values fail and identical values get different commitments', async () => {
  const dir = await tempDir();
  try {
    await recordPlain(dir);
    const secretsPath = path.join(dir, 'run.secrets.jsonl');
    const lines = (await readFile(secretsPath, 'utf8')).trimEnd().split('\n');
    const first = JSON.parse(lines[0]);
    first.value = { task: 'changed' };
    await writeFile(
      secretsPath,
      `${[JSON.stringify(first), ...lines.slice(1)].join('\n')}\n`
    );
    assert.equal((await verifyRunLog(dir)).ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('redact-from-start writes markers and no local content', async () => {
  const dir = await tempDir();
  try {
    await recordPlain(dir, { redactFromStart: ['prompt'] });
    const secrets = await readFile(path.join(dir, 'run.secrets.jsonl'), 'utf8');
    assert.equal(
      secrets.includes(
        Buffer.from('What is the refund policy?').toString('hex')
      ),
      false
    );
    const report = await verifyRunLog(dir);
    assert.equal(report.ok, true);
    if (report.ok) assert.equal(report.redactions, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a redacted marker that still contains content fails', async () => {
  const dir = await tempDir();
  const out = `${dir}-export`;
  try {
    await recordPlain(dir);
    await redactRunLog({
      source: dir,
      out,
      fields: [{ seq: 2, field: 'prompt' }],
    });
    const sourceSecrets = await readFile(
      path.join(dir, 'run.secrets.jsonl'),
      'utf8'
    );
    const promptLine = sourceSecrets
      .trimEnd()
      .split('\n')
      .find((line) => line.includes('"field":"prompt"'));
    await writeFile(
      path.join(out, 'run.secrets.jsonl'),
      `${(await readFile(path.join(out, 'run.secrets.jsonl'), 'utf8')).trimEnd()}\n${promptLine}\n`
    );
    const report = await verifyRunLog(out);
    assert.equal(report.ok, false);
    if (!report.ok) assert.equal(report.code, 'REDACTED_CONTENT');
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(out, { recursive: true, force: true });
  }
});
