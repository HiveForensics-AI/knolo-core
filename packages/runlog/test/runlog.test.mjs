import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { canonicalCbor, digestDomain } from '@knolo/core';

import {
  commitRunField,
  digestEntry,
  readRunLog,
  startRunLog,
} from '../dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const policyDigest = `sha256-${'ab'.repeat(32)}`;
const encoder = new TextEncoder();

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
  return mkdtemp(path.join(os.tmpdir(), 'knolo-runlog-'));
}

async function recordSample(dir, extras = {}) {
  const clock = extras.clock ?? (() => 1_767_225_600_000);
  const randomBytes = extras.randomBytes ?? fixedRandom();
  const run = await startRunLog({
    dir,
    agentId: 'support-agent',
    agentVersion: '1.0.0',
    input: { task: 'refund policy' },
    policyDigest,
    clock,
    randomBytes,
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
  await run.retrieval({
    stepId,
    receiptId: 'qr_0123456789abcdef01234567',
    receiptDigest: `sha256-${'11'.repeat(32)}`,
    packDigest: `sha256-${'22'.repeat(32)}`,
    packDigestType: 'image-bytes',
    stateRoot: `sha256-${'33'.repeat(32)}`,
    journalSeq: 0,
  });
  await run.completeStep(stepId);
  const seal = await run.complete({
    answer: 'Refunds are available within 30 days.',
    status: 'ok',
    retrievalSeqs: [6],
  });
  return { run, seal };
}

test('fixed clock, random bytes, and inputs produce identical run log bytes', async () => {
  const left = await tempDir();
  const right = await tempDir();
  try {
    await recordSample(left);
    await recordSample(right);
    assert.equal(
      await readFile(path.join(left, 'run.jsonl'), 'utf8'),
      await readFile(path.join(right, 'run.jsonl'), 'utf8')
    );
    assert.equal(
      await readFile(path.join(left, 'run.secrets.jsonl'), 'utf8'),
      await readFile(path.join(right, 'run.secrets.jsonl'), 'utf8')
    );
  } finally {
    await rm(left, { recursive: true, force: true });
    await rm(right, { recursive: true, force: true });
  }
});

test('golden vectors cover every entry kind and ignore object key order', async () => {
  const dir = await tempDir();
  try {
    const { seal } = await recordSample(dir);
    const entries = await readRunLog(dir);
    assert.deepEqual(
      entries.map((entry) => entry.kind),
      [
        'run.started',
        'step.started',
        'model.call',
        'tool.call',
        'approval',
        'tool.result',
        'retrieval',
        'step.completed',
        'run.completed',
      ]
    );
    const golden = JSON.parse(
      await readFile(path.join(here, 'golden', 'sample-run.json'), 'utf8')
    );
    assert.equal(seal.runRoot, golden.runRoot);
    assert.deepEqual(
      entries.map((entry) => entry.entryDigest),
      golden.entryDigests
    );
    const first = entries[0];
    const reordered = {
      entryDigest: first.entryDigest,
      data: first.data,
      clock: first.clock,
      kind: first.kind,
      recordedAt: first.recordedAt,
      seq: first.seq,
      runId: first.runId,
      stepId: first.stepId,
      parentStepId: first.parentStepId,
      prevEntryDigest: first.prevEntryDigest,
      version: first.version,
    };
    const { entryDigest: _digest, ...body } = reordered;
    assert.equal(digestEntry(body), first.entryDigest);
    assert.equal(
      digestDomain('runlog-entry', canonicalCbor(body)),
      first.entryDigest
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('concurrent appends produce contiguous sequence numbers and a valid chain', async () => {
  const dir = await tempDir();
  try {
    const run = await startRunLog({
      dir,
      agentId: 'support-agent',
      input: { task: 'concurrent' },
      policyDigest,
      clock: () => 1_767_225_600_000,
      randomBytes: fixedRandom(7),
    });
    const stepId = await run.step();
    await Promise.all(
      [0, 1, 2, 3].map((index) =>
        run.toolCall({
          stepId,
          callId: `call-${index}`,
          tool: 'knolo_search',
          input: { query: `q${index}` },
        })
      )
    );
    const entries = await readRunLog(dir);
    assert.deepEqual(
      entries.map((entry) => entry.seq),
      entries.map((_, index) => index)
    );
    for (let index = 1; index < entries.length; index += 1) {
      assert.equal(
        entries[index].prevEntryDigest,
        entries[index - 1].entryDigest
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('writing after completion, unknown values, and duplicate call ids fail', async () => {
  const dir = await tempDir();
  try {
    const run = await startRunLog({
      dir,
      agentId: 'support-agent',
      input: { task: 'fail-closed' },
      policyDigest,
      clock: () => 1_767_225_600_000,
      randomBytes: fixedRandom(3),
    });
    const stepId = await run.step();
    await run.toolCall({
      stepId,
      callId: 'call-1',
      tool: 'knolo_search',
      input: { query: 'refunds' },
    });
    await assert.rejects(
      () =>
        run.toolCall({
          stepId,
          callId: 'call-1',
          tool: 'knolo_search',
          input: { query: 'again' },
        }),
      /duplicated/
    );
    await run.toolResult({
      callId: 'call-1',
      output: { hits: 0 },
      status: 'ok',
    });
    await assert.rejects(
      () =>
        run.modelCall({
          stepId,
          provider: 'local',
          modelId: 'demo',
          params: { temperature: 0.2 },
          prompt: encoder.encode('q'),
          response: encoder.encode('a'),
        }),
      /decimal strings/
    );
    await run.complete({
      answer: 'done',
      status: 'ok',
      retrievalSeqs: [],
    });
    await assert.rejects(() => run.step(), /already complete/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a failed disk write rejects and the writer refuses further appends', async () => {
  const dir = await tempDir();
  try {
    const run = await startRunLog({
      dir,
      agentId: 'support-agent',
      input: { task: 'disk' },
      policyDigest,
      clock: () => 1_767_225_600_000,
      randomBytes: fixedRandom(9),
    });
    await rm(path.join(dir, 'run.jsonl'));
    await writeFile(path.join(dir, 'run.jsonl'), 'blocked');
    await chmod(path.join(dir, 'run.jsonl'), 0o400);
    await assert.rejects(() => run.step());
    await assert.rejects(() => run.step(), /refused further appends/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('salted field commitments change when the field or sequence changes', () => {
  const value = { query: 'refunds' };
  const salt = '11'.repeat(32);
  const first = commitRunField(
    { runId: 'run_0123456789abcdef01234567', seq: 1, field: 'input' },
    value,
    salt
  );
  const second = commitRunField(
    { runId: 'run_0123456789abcdef01234567', seq: 2, field: 'input' },
    value,
    salt
  );
  const third = commitRunField(
    { runId: 'run_0123456789abcdef01234567', seq: 1, field: 'output' },
    value,
    salt
  );
  assert.notEqual(first, second);
  assert.notEqual(first, third);
});

test('the CLI workspace can import @knolo/runlog', () => {
  const cliDir = path.resolve(here, '../../cli');
  const result = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import { KNOLO_RUNLOG_VERSION } from '@knolo/runlog'; if (KNOLO_RUNLOG_VERSION !== 'knolo-runlog-v1') process.exit(2);",
    ],
    { cwd: cliDir, encoding: 'utf8' }
  );
  assert.equal(result.status, 0, result.stderr);
});

test('run log files are owner-only', async () => {
  const dir = await tempDir();
  try {
    await recordSample(dir);
    const { stat } = await import('node:fs/promises');
    assert.equal((await stat(path.join(dir, 'run.jsonl'))).mode & 0o777, 0o600);
    assert.equal(
      (await stat(path.join(dir, 'run.secrets.jsonl'))).mode & 0o777,
      0o600
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
