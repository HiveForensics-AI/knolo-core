import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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
