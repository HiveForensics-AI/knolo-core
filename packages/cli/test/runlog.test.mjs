import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildPack, mountPack, queryWithReceipt } from '@knolo/core';
import { startRunLog } from '@knolo/runlog';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);
const policyDigest = `sha256-${'ab'.repeat(32)}`;

function runCli(args, cwd) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

async function recordPlain(dir) {
  const run = await startRunLog({
    dir,
    agentId: 'support-agent',
    input: { task: 'refund policy' },
    policyDigest,
    clock: () => 1_767_225_600_000,
  });
  const stepId = await run.step();
  await run.toolCall({
    stepId,
    callId: 'call-1',
    tool: 'knolo_search',
    input: { query: 'refunds' },
  });
  await run.toolResult({
    callId: 'call-1',
    output: { hits: 1 },
    status: 'ok',
  });
  await run.completeStep(stepId);
  return run.complete({
    answer: 'Refunds are available within 30 days.',
    status: 'ok',
    retrievalSeqs: [],
  });
}

test('verify-run help, json, usage, and exit codes', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-cli-runlog-'));
  try {
    const help = runCli(['verify-run', '--help'], cwd);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /Usage: knolo verify-run/);

    const usage = runCli(['verify-run'], cwd);
    assert.equal(usage.status, 2);

    const seal = await recordPlain(path.join(cwd, 'run'));
    const ok = runCli(
      ['verify-run', 'run', '--json', '--expect-root', seal.runRoot],
      cwd
    );
    assert.equal(ok.status, 0, ok.stderr);
    const report = JSON.parse(ok.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.runRoot, seal.runRoot);

    await writeFile(path.join(cwd, 'answer.txt'), 'changed');
    const answer = runCli(['verify-run', 'run', '--answer', 'answer.txt'], cwd);
    assert.notEqual(answer.status, 0);

    const missing = runCli(['verify-run', 'missing'], cwd);
    assert.notEqual(missing.status, 0);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('run redact writes a new export and refuses to overwrite the source', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-cli-redact-'));
  try {
    const help = runCli(['run', '--help'], cwd);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /Usage: knolo run redact/);

    await recordPlain(path.join(cwd, 'run'));
    const overwrite = runCli(
      [
        'run',
        'redact',
        'run',
        '--seq',
        '2',
        '--field',
        'input',
        '--out',
        'run',
      ],
      cwd
    );
    assert.notEqual(overwrite.status, 0);

    const redacted = runCli(
      [
        'run',
        'redact',
        'run',
        '--seq',
        '2',
        '--field',
        'input',
        '--out',
        'export',
      ],
      cwd
    );
    assert.equal(redacted.status, 0, redacted.stderr);
    const secrets = await readFile(
      path.join(cwd, 'export', 'run.secrets.jsonl'),
      'utf8'
    );
    assert.equal(secrets.includes('refunds'), false);
    const verify = runCli(['verify-run', 'export', '--json'], cwd);
    assert.equal(verify.status, 0, verify.stderr);
    assert.equal(JSON.parse(verify.stdout).redactions, 1);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('run seal rejects invalid anchor options before writing a checkpoint', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-cli-seal-preflight-'));
  try {
    const { generateKeyPairSync } = await import('node:crypto');
    await recordPlain(path.join(cwd, 'run'));
    const pair = generateKeyPairSync('ed25519');
    await writeFile(
      path.join(cwd, 'key.json'),
      JSON.stringify({
        privateKey: pair.privateKey
          .export({ format: 'der', type: 'pkcs8' })
          .toString('base64'),
      })
    );
    const checkpointPath = path.join(cwd, 'run', 'run.checkpoints.jsonl');
    const baseArgs = ['run', 'seal', 'run', '--key', 'key.json'];
    const invalid = [
      ['--anchor', 'unknown', '--tsa', 'https://example.test'],
      ['--anchor', 'rfc3161'],
      ['--tsa', 'https://example.test'],
      ['--anchor', 'rfc3161', '--tsa', 'file:///not-a-timestamp-server'],
      ['--anchor', 'rfc3161', '--tsa', 'https://'],
    ];
    for (const args of invalid) {
      const result = runCli([...baseArgs, ...args], cwd);
      assert.equal(result.status, 2, args.join(' '));
      assert.match(result.stderr, /(?:anchor requires|timestamp URL)/i);
      await assert.rejects(readFile(checkpointPath), { code: 'ENOENT' });
    }

    const sealed = runCli(baseArgs, cwd);
    assert.equal(sealed.status, 0, sealed.stderr);
    const before = await readFile(checkpointPath);
    const invalidRetry = runCli([...baseArgs, '--anchor', 'rfc3161'], cwd);
    assert.equal(invalidRetry.status, 2);
    assert.deepEqual(await readFile(checkpointPath), before);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('run seal, export, report, and verify-run stay offline', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-cli-runlog-v2-'));
  try {
    const { generateKeyPairSync } = await import('node:crypto');
    await recordPlain(path.join(cwd, 'run'));
    const pair = generateKeyPairSync('ed25519');
    await writeFile(
      path.join(cwd, 'key.json'),
      JSON.stringify({
        privateKey: pair.privateKey
          .export({ format: 'der', type: 'pkcs8' })
          .toString('base64'),
      })
    );
    const spki = pair.publicKey.export({ format: 'der', type: 'spki' });
    await writeFile(
      path.join(cwd, 'keys.json'),
      JSON.stringify({
        keys: [
          {
            principal: 'auditor',
            keyId: 'runlog-1',
            publicKey: spki.subarray(spki.length - 32).toString('base64'),
          },
        ],
      })
    );
    const sealed = runCli(
      ['run', 'seal', 'run', '--key', 'key.json', '--key-id', 'runlog-1'],
      cwd
    );
    assert.equal(sealed.status, 0, sealed.stderr);
    const unsignedRequired = runCli(
      ['verify-run', 'run', '--require-signature'],
      cwd
    );
    assert.notEqual(unsignedRequired.status, 0);
    const verified = runCli(
      ['verify-run', 'run', '--keys', 'keys.json', '--json'],
      cwd
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal(JSON.parse(verified.stdout).signed, true);

    const exported = runCli(['run', 'export', 'run', '--out', 'export'], cwd);
    assert.equal(exported.status, 0, exported.stderr);
    const exportVerify = runCli(
      ['verify-run', 'export', '--keys', 'keys.json'],
      cwd
    );
    assert.equal(exportVerify.status, 0, exportVerify.stderr);
    const report = runCli(
      ['run', 'report', 'export', '--out', 'report.html'],
      cwd
    );
    assert.equal(report.status, 0, report.stderr);
    const reportVerify = runCli(
      [
        'run',
        'report',
        'verify',
        '--report',
        'report.html',
        '--from',
        'export',
      ],
      cwd
    );
    assert.equal(reportVerify.status, 0, reportVerify.stderr);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('epic records model, retrieval, tool, approval, and answer then verifies the export offline', async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-cli-runlog-epic-'));
  try {
    const packs = path.join(cwd, 'packs');
    const receipts = path.join(cwd, 'receipts');
    await mkdir(packs);
    await mkdir(receipts);
    const packBytes = await buildPack([
      { id: 'policy.md', text: 'Refunds are available within 30 days.' },
    ]);
    await writeFile(path.join(packs, 'knowledge.knolo'), packBytes);
    const pack = await mountPack({ src: packBytes });
    const { receipt } = queryWithReceipt(pack, 'refunds');
    const receiptId =
      typeof receipt.receiptId === 'string' &&
      /^(?:qr|er)_[a-f0-9]{24}$/u.test(receipt.receiptId)
        ? receipt.receiptId
        : 'qr_0123456789abcdef01234567';
    const receiptBytes = Buffer.from(`${JSON.stringify(receipt)}\n`);
    await writeFile(path.join(receipts, `${receiptId}.json`), receiptBytes);

    const run = await startRunLog({
      dir: path.join(cwd, 'run'),
      agentId: 'support-agent',
      input: { task: 'refund policy' },
      policyDigest,
      clock: () => 1_767_225_600_000,
    });
    const stepId = await run.step();
    await run.modelCall({
      stepId,
      provider: 'local',
      modelId: 'demo',
      params: { temperature: '0' },
      prompt: new TextEncoder().encode('What is the refund policy?'),
      response: new TextEncoder().encode(
        'Refunds are available within 30 days.'
      ),
    });
    await run.retrieval({
      stepId,
      receiptId,
      receiptDigest: `sha256-${createHash('sha256').update(receiptBytes).digest('hex')}`,
      packDigest: `sha256-${createHash('sha256').update(packBytes).digest('hex')}`,
      packDigestType: 'image-bytes',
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
      retrievalSeqs: [3],
    });

    await writeFile(
      path.join(cwd, 'answer.txt'),
      'Refunds are available within 30 days.'
    );
    const verified = runCli(
      [
        'verify-run',
        'run',
        '--packs',
        'packs',
        '--receipts',
        'receipts',
        '--answer',
        'answer.txt',
        '--expect-root',
        seal.runRoot,
        '--json',
      ],
      cwd
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal(JSON.parse(verified.stdout).ok, true);

    const exported = runCli(
      [
        'run',
        'export',
        'run',
        '--out',
        'export',
        '--packs',
        'packs',
        '--receipts',
        'receipts',
      ],
      cwd
    );
    assert.equal(exported.status, 0, exported.stderr);
    const exportVerify = runCli(
      ['verify-run', 'export', '--packs', 'packs', '--json'],
      cwd
    );
    assert.equal(exportVerify.status, 0, exportVerify.stderr);
    const report = JSON.parse(exportVerify.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.runRoot, seal.runRoot);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
