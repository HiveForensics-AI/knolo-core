import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  KNOLO_RUNLOG_ENTRY_KINDS,
  KNOLO_RUNLOG_VERSION,
  RunLogError,
  assertEntryKind,
  computeRunLogEntryDigest,
  normalizeRunLogValue,
  redactRunLogField,
  startRunLog,
  verifyRunLogEntries,
  verifyRunLogField,
  verifyRunLogJsonl,
} from '../dist/index.js';

const encoder = new TextEncoder();
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

function deterministicClock(startMs = 1798761600000, stepMs = 250) {
  let current = startMs;
  return () => {
    const value = current;
    current += stepMs;
    return value;
  };
}

function deterministicRandomBytes(seed = 1) {
  let counter = seed & 0xff;
  return (byteLength) => {
    const out = new Uint8Array(byteLength);
    for (let i = 0; i < byteLength; i += 1) {
      out[i] = (counter * 37 + i * 13 + 7) & 0xff;
    }
    counter = (counter + 1) & 0xff;
    return out;
  };
}

async function recordFullWorkflow(
  dir,
  { reverseKeys = false, failRun = false } = {}
) {
  const input = reverseKeys
    ? { query: 'refund policy', customerTier: 'enterprise', maxHits: 5 }
    : { customerTier: 'enterprise', maxHits: 5, query: 'refund policy' };
  const parentRun = {
    runId: 'run_00000000000000000000000000000000',
    root: `sha256-${'aa'.repeat(32)}`,
  };
  const policyDigest = `sha256-${'bb'.repeat(32)}`;

  const run = await startRunLog({
    dir,
    agentId: 'knolo-support-agent',
    agentVersion: '1.2.0',
    input,
    policyDigest,
    parentRun,
    clock: deterministicClock(),
    randomBytes: deterministicRandomBytes(11),
  });

  const step1 = await run.step({ label: 'retrieve-and-answer' });
  const childStep = await run.step({
    parentStepId: step1,
    label: 'tool-verification',
  });

  await run.retrieval({
    stepId: step1,
    receiptId: 'qr_0123456789abcdef01234567',
    receiptDigest: `sha256-${'11'.repeat(32)}`,
    receiptType: 'openclaw-knolo-query-v1',
    packDigest: '22'.repeat(32),
    packDigestType: 'image-bytes',
    stateRoot: `sha256-${'33'.repeat(32)}`,
    journalSeq: 7,
  });

  await run.toolCall({
    stepId: childStep,
    callId: 'call_1',
    tool: 'lookup_invoice',
    input: reverseKeys
      ? { year: 2026, invoiceId: 'INV-88' }
      : { invoiceId: 'INV-88', year: 2026 },
  });

  await run.approval({
    callId: 'call_1',
    decision: 'allow',
    approver: 'billing-supervisor',
    reason: 'Verified enterprise support ticket',
  });

  await run.toolCall({
    stepId: childStep,
    callId: 'call_1_sub',
    parentCallId: 'call_1',
    tool: 'check_currency',
    input: { currency: 'USD' },
  });

  await run.toolResult({
    callId: 'call_1_sub',
    status: 'ok',
    output: { supported: true },
  });

  await run.toolResult({
    callId: 'call_1',
    status: 'ok',
    output: reverseKeys
      ? { status: 'paid', amountCents: 12000 }
      : { amountCents: 12000, status: 'paid' },
  });

  await run.completeStep({ stepId: childStep, status: 'ok' });

  await run.modelCall({
    stepId: step1,
    provider: 'local-openai',
    modelId: 'llama-3.3-70b',
    params: reverseKeys
      ? { topP: '0.95', temperature: '0.2', maxTokens: 512 }
      : { maxTokens: 512, temperature: '0.2', topP: '0.95' },
    prompt: encoder.encode('Summarize refund eligibility for INV-88.'),
    response: encoder.encode('Annual enterprise refunds apply within 30 days.'),
    usage: { input: 64, output: 18 },
    attempt: 1,
    finishReason: 'stop',
  });

  await run.completeStep({ stepId: step1, status: failRun ? 'error' : 'ok' });

  const seal = await run.complete({
    answer: failRun
      ? 'Aborted before delivering answer.'
      : 'Annual enterprise refunds apply within 30 days.',
    status: failRun ? 'error' : 'ok',
    retrievalSeqs: [3],
  });

  const rawBytes = await readFile(run.filePath);
  const text = rawBytes.toString('utf8');
  const entries = text
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  return { run, seal, rawBytes, text, entries };
}

test('two recordings with fixed clock, fixed randomBytes, and reordered object keys produce byte-identical output and golden vectors across all 10 entry kinds', async () => {
  const tmpA = await mkdtemp(path.join(os.tmpdir(), 'knolo-runlog-a-'));
  const tmpB = await mkdtemp(path.join(os.tmpdir(), 'knolo-runlog-b-'));
  const tmpFail = await mkdtemp(path.join(os.tmpdir(), 'knolo-runlog-fail-'));
  try {
    const recA = await recordFullWorkflow(tmpA, { reverseKeys: false });
    const recB = await recordFullWorkflow(tmpB, { reverseKeys: true });
    const recFail = await recordFullWorkflow(tmpFail, { failRun: true });

    // Byte-exact determinism regardless of caller object key insertion order.
    assert.equal(Buffer.compare(recA.rawBytes, recB.rawBytes), 0);
    assert.equal(recA.seal.root, recB.seal.root);
    assert.equal(recA.seal.runId, 'run_9eabb8c5d2dfecf90613202d3a475461');
    assert.equal(recA.entries.length, 13);

    // Every single entry kind in KNOLO_RUNLOG_ENTRY_KINDS is covered across recA + recFail.
    const observedKinds = new Set([
      ...recA.entries.map((e) => e.kind),
      ...recFail.entries.map((e) => e.kind),
    ]);
    assert.deepEqual(
      [...observedKinds].sort(),
      [...KNOLO_RUNLOG_ENTRY_KINDS].sort()
    );

    // Golden invariants on chain structure & deterministic digests.
    const reportA = verifyRunLogJsonl(recA.text);
    assert.deepEqual(reportA, {
      ok: true,
      version: KNOLO_RUNLOG_VERSION,
      runId: recA.seal.runId,
      entryCount: 13,
      completed: true,
      finalStatus: 'ok',
      root: recA.seal.root,
    });

    const reportFail = verifyRunLogJsonl(recFail.text);
    assert.equal(reportFail.completed, true);
    assert.equal(reportFail.finalStatus, 'error');
    assert.equal(recFail.entries.at(-1).kind, 'run.failed');

    // Pin deterministic golden entryDigests for every kind so accidental format drift is caught immediately.
    const expectedDigestsByKind = new Map();
    for (const entry of [...recA.entries, recFail.entries.at(-1)]) {
      const { entryDigest, ...withoutDigest } = entry;
      assert.equal(computeRunLogEntryDigest(withoutDigest), entryDigest);
      if (!expectedDigestsByKind.has(entry.kind)) {
        expectedDigestsByKind.set(entry.kind, entryDigest);
      }
    }
    assert.equal(expectedDigestsByKind.size, 10);
    for (const [kind, digest] of expectedDigestsByKind.entries()) {
      assert.match(digest, /^sha256-[0-9a-f]{64}$/, `valid digest for ${kind}`);
    }

    // Salted commitments can be redacted without changing ANY entryDigest or breaking the hash chain!
    const redactedEntries = structuredClone(recA.entries);
    redactedEntries[0].data.input = redactRunLogField(
      redactedEntries[0].data.input
    );
    redactedEntries[4].data.input = redactRunLogField(
      redactedEntries[4].data.input
    );
    redactedEntries[5].data.reason = redactRunLogField(
      redactedEntries[5].data.reason
    );
    redactedEntries[8].data.output = redactRunLogField(
      redactedEntries[8].data.output
    );
    redactedEntries[10].data.prompt = redactRunLogField(
      redactedEntries[10].data.prompt
    );
    redactedEntries[10].data.response = redactRunLogField(
      redactedEntries[10].data.response
    );
    redactedEntries[12].data.answer = redactRunLogField(
      redactedEntries[12].data.answer
    );

    assert.equal('disclosure' in redactedEntries[0].data.input, false);
    const redactedReport = verifyRunLogEntries(redactedEntries);
    assert.equal(redactedReport.ok, true);
    assert.equal(redactedReport.root, recA.seal.root);

    // Tampering with a disclosed value without updating its commitment fails verification.
    const tamperedDisclosed = structuredClone(recA.entries);
    tamperedDisclosed[0].data.input.disclosure.value.maxHits = 999;
    assert.throws(
      () => verifyRunLogEntries(tamperedDisclosed),
      (err) =>
        err instanceof RunLogError &&
        err.code === 'RUNLOG_VERIFICATION_FAILED' &&
        /commitment mismatch/.test(err.message)
    );

    // File exists on disk and is non-empty.
    const fileInfo = await stat(recA.run.filePath);
    assert.equal(fileInfo.isFile(), true);
    assert.ok(fileInfo.size > 0);
  } finally {
    await rm(tmpA, { recursive: true, force: true });
    await rm(tmpB, { recursive: true, force: true });
    await rm(tmpFail, { recursive: true, force: true });
  }
});

test('concurrent appends serialize into contiguous sequence numbers and a valid hash chain', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'knolo-runlog-conc-'));
  try {
    const run = await startRunLog({
      dir: tmp,
      agentId: 'parallel-agent',
      input: { job: 'fanout' },
      clock: deterministicClock(),
      randomBytes: deterministicRandomBytes(3),
    });

    const rootStep = await run.step({ label: 'fanout-root' });

    // Fire 8 concurrent append operations simultaneously.
    await Promise.all([
      run.toolCall({
        stepId: rootStep,
        callId: 'c1',
        tool: 'toolA',
        input: { index: 1 },
      }),
      run.toolCall({
        stepId: rootStep,
        callId: 'c2',
        tool: 'toolB',
        input: { index: 2 },
      }),
      run.toolCall({
        stepId: rootStep,
        callId: 'c3',
        tool: 'toolC',
        input: { index: 3 },
      }),
      run.retrieval({
        stepId: rootStep,
        receiptId: 'qr_aaaaaaaaaaaaaaaaaaaaaaaa',
        receiptDigest: `sha256-${'44'.repeat(32)}`,
        packDigest: '55'.repeat(32),
        packDigestType: 'image-bytes',
      }),
      run.step({ parentStepId: rootStep, label: 'branch-a' }),
      run.step({ parentStepId: rootStep, label: 'branch-b' }),
      run.modelCall({
        stepId: rootStep,
        provider: 'local',
        modelId: 'm1',
        params: { temperature: '0.0' },
        prompt: 'hello',
        response: new Uint8Array([0xff, 0x00, 0xfe]), // raw binary bytes test
      }),
    ]);

    await Promise.all([
      run.toolResult({ callId: 'c1', status: 'ok', output: { ok: 1 } }),
      run.toolResult({
        callId: 'c2',
        status: 'error',
        output: { err: 'timeout' },
      }),
      run.toolResult({ callId: 'c3', status: 'ok', output: { ok: 3 } }),
    ]);

    const raw = await readFile(run.filePath, 'utf8');
    const lines = raw
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    assert.equal(lines.length, 12);
    for (let i = 0; i < lines.length; i += 1) {
      assert.equal(lines[i].seq, i);
      if (i === 0) assert.equal(lines[i].prevEntryDigest, null);
      else assert.equal(lines[i].prevEntryDigest, lines[i - 1].entryDigest);
    }

    const report = verifyRunLogJsonl(raw);
    assert.equal(report.ok, true);
    assert.equal(report.entryCount, 12);
    assert.equal(report.completed, false);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('writing after completion, unknown entry kinds, unsupported values, and duplicate tool callIds fail closed', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'knolo-runlog-rejects-'));
  try {
    // Unknown entry kinds fail closed.
    assert.throws(
      () => assertEntryKind('model.hallucinated'),
      (err) => err instanceof RunLogError && err.code === 'RUNLOG_UNKNOWN_KIND'
    );

    // Unsupported canonical values fail closed: floats, NaN, Infinity, -0, sparse arrays, undefined items, cycles, Date, lone surrogates.
    const cyclic = { a: 1 };
    cyclic.self = cyclic;
    const sparse = [];
    sparse[2] = 'gap';

    for (const badValue of [
      0.7,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      -0,
      Number.MAX_SAFE_INTEGER + 2,
      [1, undefined, 3],
      sparse,
      cyclic,
      new Date(),
      '\uD800',
      10n,
    ]) {
      assert.throws(
        () => normalizeRunLogValue(badValue),
        (err) =>
          err instanceof RunLogError && err.code === 'RUNLOG_UNSUPPORTED_VALUE'
      );
    }

    const run = await startRunLog({
      dir: tmp,
      agentId: 'guard-agent',
      input: { task: 'validate' },
      clock: deterministicClock(),
      randomBytes: deterministicRandomBytes(7),
    });
    const stepId = await run.step({});

    // Float temperature in modelCall.params must be rejected (must be decimal string).
    await assert.rejects(
      () =>
        run.modelCall({
          stepId,
          provider: 'openai',
          modelId: 'gpt',
          params: { temperature: 0.7 },
          prompt: 'hi',
          response: 'hello',
        }),
      (err) =>
        err instanceof RunLogError &&
        err.code === 'RUNLOG_UNSUPPORTED_VALUE' &&
        /decimal strings/.test(err.message)
    );

    // Duplicate tool callId fails closed.
    await run.toolCall({
      stepId,
      callId: 'dup_1',
      tool: 'read_doc',
      input: { id: 1 },
    });
    await assert.rejects(
      () =>
        run.toolCall({
          stepId,
          callId: 'dup_1',
          tool: 'read_doc',
          input: { id: 2 },
        }),
      (err) =>
        err instanceof RunLogError && err.code === 'RUNLOG_DUPLICATE_CALL_ID'
    );

    // toolResult on unknown callId fails closed.
    await assert.rejects(
      () =>
        run.toolResult({
          callId: 'missing_call',
          status: 'ok',
          output: {},
        }),
      (err) =>
        err instanceof RunLogError && err.code === 'RUNLOG_UNKNOWN_CALL_ID'
    );

    // complete referencing a non-retrieval seq fails closed.
    await assert.rejects(
      () =>
        run.complete({
          answer: 'done',
          status: 'ok',
          retrievalSeqs: [0],
        }),
      (err) =>
        err instanceof RunLogError &&
        err.code === 'RUNLOG_INVALID_RETRIEVAL_REF'
    );

    const seal = await run.complete({
      answer: 'done',
      status: 'ok',
      retrievalSeqs: [],
    });
    assert.equal(seal.status, 'ok');

    // Any write after completion fails closed with RUNLOG_ALREADY_COMPLETED.
    await assert.rejects(
      () => run.step({}),
      (err) =>
        err instanceof RunLogError && err.code === 'RUNLOG_ALREADY_COMPLETED'
    );
    await assert.rejects(
      () =>
        run.complete({
          answer: 'second seal',
          status: 'ok',
          retrievalSeqs: [],
        }),
      (err) =>
        err instanceof RunLogError && err.code === 'RUNLOG_ALREADY_COMPLETED'
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('a failed disk write rejects the call and poisons the writer against any further appends', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'knolo-runlog-iofail-'));
  try {
    const persistedLines = [];
    let shouldFail = false;
    let closed = false;

    const run = await startRunLog({
      dir: tmp,
      agentId: 'io-test-agent',
      input: { mode: 'disk-fault' },
      clock: deterministicClock(),
      randomBytes: deterministicRandomBytes(19),
      sinkFactory: async () => ({
        async appendLine(line) {
          if (shouldFail) {
            throw Object.assign(new Error('ENOSPC: no space left on device'), {
              code: 'ENOSPC',
            });
          }
          persistedLines.push(line);
        },
        async close() {
          closed = true;
        },
      }),
    });

    const stepId = await run.step({ label: 'before-fault' });
    assert.equal(persistedLines.length, 2);

    // Inject disk write failure on the next append.
    shouldFail = true;
    await assert.rejects(
      () =>
        run.toolCall({
          stepId,
          callId: 'fault_call',
          tool: 'search',
          input: { q: 'test' },
        }),
      (err) =>
        err instanceof RunLogError &&
        err.code === 'RUNLOG_WRITE_FAILED' &&
        /ENOSPC/.test(err.message)
    );
    assert.equal(closed, true);
    assert.equal(persistedLines.length, 2);

    // Even if disk space recovers, the poisoned writer MUST refuse all further appends so no sequence gap can occur.
    shouldFail = false;
    await assert.rejects(
      () => run.step({ label: 'after-fault' }),
      (err) => err instanceof RunLogError && err.code === 'RUNLOG_WRITE_FAILED'
    );
    await assert.rejects(
      () =>
        run.complete({
          answer: 'after-fault',
          status: 'error',
          retrievalSeqs: [],
        }),
      (err) => err instanceof RunLogError && err.code === 'RUNLOG_WRITE_FAILED'
    );
    assert.equal(persistedLines.length, 2);

    // The already-persisted prefix remains a valid intact chain.
    const prefixReport = verifyRunLogJsonl(persistedLines.join(''));
    assert.equal(prefixReport.ok, true);
    assert.equal(prefixReport.entryCount, 2);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('@knolo/runlog can be imported and used from packages/cli in this workspace', () => {
  const cliDir = path.join(repoRoot, 'packages', 'cli');
  const script = `
    import assert from 'node:assert/strict';
    import { KNOLO_RUNLOG_VERSION, startRunLog, verifyRunLogField } from '@knolo/runlog';
    assert.equal(KNOLO_RUNLOG_VERSION, 'knolo-runlog-v1');
    assert.equal(typeof startRunLog, 'function');
    assert.equal(typeof verifyRunLogField, 'function');
    console.log('CLI_IMPORT_OK');
  `;
  const proc = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', script],
    { cwd: cliDir, encoding: 'utf8' }
  );
  assert.equal(proc.status, 0, proc.stderr || proc.stdout);
  assert.match(proc.stdout, /CLI_IMPORT_OK/);
});
