import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const fixtureScript = path.join(
  repoRoot,
  'examples/google_adk_python/prepare-fixture.mjs'
);

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}

function jsonLines(text) {
  return text
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line));
}

function waitFor(read, ready, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      const found = read().find(ready);
      if (found) {
        clearInterval(timer);
        resolve(found);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('timed out waiting for the server'));
      }
    }, 25);
  });
}

async function searchOnce(configPath) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const send = (message) => {
    child.stdin.write(`${JSON.stringify(message)}\n`);
  };
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'receipt-share-smoke', version: '0.0.0' },
      },
    });
    const initialized = await waitFor(
      () => jsonLines(stdout),
      (message) => message.id === 1,
      90000
    );
    assert.equal(initialized.result.serverInfo.name, 'knolo');
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 4 },
      },
    });
    const searched = await waitFor(
      () => jsonLines(stdout),
      (message) => message.id === 2,
      20000
    );
    assert.notEqual(searched.result.isError, true);
    const receipts = searched.result.structuredContent.receipts;
    assert.equal(receipts.length, 1);
    return receipts[0];
  } catch (error) {
    process.stderr.write(stderr);
    throw error;
  } finally {
    child.stdin.end();
    child.kill();
  }
}

test('search, redact, share, and verify a query receipt', async () => {
  const work = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-share-'));
  try {
    const fixture = await run(process.execPath, [fixtureScript, work]);
    assert.equal(fixture.code, 0, fixture.stderr);
    const configPath = fixture.stdout.trim();
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    const imagePath = config.mounts[0].path;

    // Step 1: a local search writes a query receipt in the audit dir.
    const receiptRef = await searchOnce(configPath);
    assert.match(receiptRef.receiptId, /^qr_/);
    const audit = JSON.parse(
      await readFile(
        path.join(config.auditDir, `${receiptRef.receiptId}.json`),
        'utf8'
      )
    );
    assert.equal(audit.version, 'openclaw-knolo-query-v1');
    assert.equal(audit.query, 'enterprise refunds');

    // Step 2: export without redaction. The caller is in the bundle.
    const plainPath = path.join(work, 'plain.bundle.json');
    const exported = await run(process.execPath, [
      cliBin,
      'receipt',
      'export',
      receiptRef.receiptId,
      '--config',
      configPath,
      '--out',
      plainPath,
    ]);
    assert.equal(exported.code, 0, exported.stderr);
    const plain = JSON.parse(await readFile(plainPath, 'utf8'));
    assert.equal(plain.receipt.caller.agentId, 'mcp');
    assert.equal(plain.receipt.query, 'enterprise refunds');
    assert.match(plain.receipt.recordDigest, /^sha256-/);

    // Step 3: export with --redact. The caller is omitted, the digest is
    // dropped, and the query text stays because the plan is part of the
    // proof.
    const redactedPath = path.join(work, 'redacted.bundle.json');
    const exportedRedacted = await run(process.execPath, [
      cliBin,
      'receipt',
      'export',
      receiptRef.receiptId,
      '--config',
      configPath,
      '--redact',
      '--out',
      redactedPath,
    ]);
    assert.equal(exportedRedacted.code, 0, exportedRedacted.stderr);
    const redacted = JSON.parse(await readFile(redactedPath, 'utf8'));
    assert.equal(redacted.receipt.caller, undefined);
    assert.equal(redacted.receipt.recordDigest, undefined);
    assert.deepEqual(redacted.redacted, { caller: true });
    assert.equal(redacted.receipt.query, 'enterprise refunds');

    // Step 4: the redacted bundle still verifies against the pinned image.
    const verified = await run(process.execPath, [
      cliBin,
      'receipt',
      'verify',
      redactedPath,
      '--pack',
      imagePath,
    ]);
    assert.equal(verified.code, 0, verified.stderr);
    const verdict = JSON.parse(verified.stdout);
    assert.equal(verdict.ok, true);
    assert.equal(verdict.redactedCaller, true);
    assert.equal(verdict.decision, 'allow');

    // Step 5: hiding the question fails closed. Rewriting the plan terms
    // (and the displayed query with them) breaks the replay, so verify
    // rejects the bundle instead of blessing a different question.
    const tampered = JSON.parse(JSON.stringify(redacted));
    tampered.receipt.query = 'monthly plans';
    tampered.receipt.queryResult.plan.textQuery.terms = [
      { text: 'monthly', phrase: false },
      { text: 'plans', phrase: false },
    ];
    const tamperedPath = path.join(work, 'tampered.bundle.json');
    await writeFile(tamperedPath, `${JSON.stringify(tampered, null, 2)}\n`);
    const rejected = await run(process.execPath, [
      cliBin,
      'receipt',
      'verify',
      tamperedPath,
      '--pack',
      imagePath,
    ]);
    assert.notEqual(rejected.code, 0);
    assert.match(rejected.stderr, /result root mismatch/);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});
