// Offline end-to-end verification and receipt smoke test for examples/ebpf-verifier-patterns-pack.
// Usage: node --test examples/ebpf-verifier-patterns-pack/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const exportReportPath = path.join(verifyDir, 'export-report.json');
const sampleReceiptPath = path.join(verifyDir, 'search.receipt.json');

const RECORD_SAMPLES = process.argv.includes('--record-samples');
const QUERY = 'packet bounds data_end verifier scalar range map lookup';

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
}

function parseToolResult(result) {
  const text = result.content?.find((part) => part.type === 'text')?.text ?? '';
  const payload = result.structuredContent ?? JSON.parse(text);
  assert.equal(typeof payload, 'object');
  return payload;
}

function waitChildExit(child, timeoutMs = 5000) {
  if (child.exitCode !== null || child.signalCode !== null)
    return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* ignore */
      }
      resolve();
    }, timeoutMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

test('ebpf-verifier-patterns-pack verifies pinned image, MCP stdio search, and redacted receipts offline', async () => {
  const licenseText = readFileSync(path.join(here, 'LICENSE'), 'utf8');
  assert.ok(
    licenseText.includes('Apache License'),
    'LICENSE must be Apache-2.0'
  );
  assert.ok(
    licenseText.includes('Version 2.0'),
    'LICENSE must specify Version 2.0'
  );

  const bytes = readFileSync(imagePath);
  const byteSha256 = createHash('sha256').update(bytes).digest('hex');
  const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
  const exportReport = JSON.parse(readFileSync(exportReportPath, 'utf8'));
  const stateRoot = pins.scopes.skills.stateRoot;

  assert.equal(
    byteSha256,
    pins.scopes.skills.sha256,
    'skills.v5 sha256 pin mismatch'
  );
  assert.match(stateRoot, /^sha256-[a-f0-9]{64}$/);
  assert.equal(exportReport.ok, true, 'export-report must be ok');
  assert.equal(
    exportReport.license,
    'Apache-2.0',
    'export-report license must be Apache-2.0'
  );
  assert.ok(
    isArraySafe(exportReport.findings) && exportReport.findings.length === 0,
    'export-report must have zero findings'
  );
  assert.ok(
    isArraySafe(exportReport.overrides) && exportReport.overrides.length === 0,
    'export-report must have zero overrides'
  );
  assert.ok(existsSync(mcpBin), 'build @knolo/mcp before running smoke.mjs');

  if (!RECORD_SAMPLES) {
    const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
    assert.ok(
      readme.includes(byteSha256),
      'README must document current skills.v5 sha256'
    );
    assert.ok(
      readme.includes(stateRoot),
      'README must document current stateRoot'
    );
    assert.ok(
      readme.includes('@knolo/mcp@0.2.6'),
      'README must pin @knolo/mcp@0.2.6'
    );

    const sampleVerify = runCli([
      'receipt',
      'verify',
      sampleReceiptPath,
      '--pack',
      imagePath,
    ]);
    assert.equal(sampleVerify.status, 0, sampleVerify.stderr);
    const sampleVerifyJson = JSON.parse(sampleVerify.stdout);
    assert.equal(sampleVerifyJson.ok, true);
    assert.equal(sampleVerifyJson.byteSha256, byteSha256);
    assert.equal(sampleVerifyJson.stateRoot, stateRoot);

    const sampleCite = runCli([
      'receipt',
      'cite',
      sampleReceiptPath,
      '--pack',
      imagePath,
    ]);
    assert.equal(sampleCite.status, 0, sampleCite.stderr);
    const sampleCiteJson = JSON.parse(sampleCite.stdout);
    assert.equal(sampleCiteJson.version, 'knolo-verified-answer-v1');
    assert.equal(sampleCiteJson.pack.byteSha256, byteSha256);
  }

  const tmp = mkdtempSync(
    path.join(os.tmpdir(), 'knolo-ebpf-verifier-patterns-pack-smoke-')
  );
  const auditDir = path.join(tmp, 'audit');
  const configPath = path.join(tmp, 'knolo-mcp.json');
  const config = {
    agentId: 'ebpf-verifier-patterns-pack-verifier',
    auditDir,
    mounts: [
      {
        id: 'skills',
        path: imagePath,
        sha256: byteSha256,
        stateRoot,
        policyPath,
        agents: ['ebpf-verifier-patterns-pack-verifier'],
        principal: 'box:reader',
      },
    ],
  };
  mkdirSync(auditDir, { recursive: true });
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const missingCfg = spawnSync(
    process.execPath,
    [mcpBin, '--config', path.join(tmp, 'missing-knolo-mcp.json')],
    { cwd: repo, encoding: 'utf8' }
  );
  assert.notEqual(missingCfg.status, 0, 'missing MCP config must fail closed');

  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repo,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const pending = new Map();
  let nextId = 1;
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const rl = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  rl.on('line', (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
    else entry.resolve(message.result);
  });

  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(
          new Error(`Timed out waiting for MCP ${method}
${stderr}`)
        );
      }, 15000);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }
  function notify(method, params = {}) {
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`
    );
  }

  try {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: {
        name: 'ebpf-verifier-patterns-pack-smoke',
        version: '1.0.0',
      },
    });
    notify('notifications/initialized');
    const listed = await request('tools/list');
    const names = (listed.tools ?? []).map((tool) => tool.name).sort();
    for (const name of [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]) {
      assert.ok(names.includes(name), `MCP server must expose ${name}`);
    }
    const statusResult = await request('tools/call', {
      name: 'knolo_status',
      arguments: {},
    });
    assert.ok(!statusResult.isError, JSON.stringify(statusResult));
    const verifyToolResult = await request('tools/call', {
      name: 'knolo_verify',
      arguments: { imageId: 'skills' },
    });
    assert.ok(!verifyToolResult.isError, JSON.stringify(verifyToolResult));

    const searchResult = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query: QUERY, limit: 5 },
    });
    assert.ok(!searchResult.isError, JSON.stringify(searchResult));
    const search = parseToolResult(searchResult);
    assert.ok(
      isArraySafe(search.hits) && search.hits.length > 0,
      'MCP search must return at least one hit'
    );
    const receiptId =
      search.receipts?.[0]?.receiptId ?? search.hits[0]?.receiptId;
    assert.match(
      receiptId ?? '',
      /^qr_[a-f0-9]{24}$/,
      'MCP search must return a qr_ receipt id'
    );

    const rawReceipt = JSON.parse(
      readFileSync(path.join(auditDir, `${receiptId}.json`), 'utf8')
    );
    assert.equal(rawReceipt.version, 'openclaw-knolo-query-v1');
    assert.equal(rawReceipt.byteSha256, byteSha256);
    assert.equal(rawReceipt.stateRoot, stateRoot);

    const outBase = RECORD_SAMPLES ? verifyDir : tmp;
    const bundleOut = path.join(outBase, 'search.receipt.json');
    if (RECORD_SAMPLES) rmSync(bundleOut, { force: true });
    const exported = runCli([
      'receipt',
      'export',
      receiptId,
      '--config',
      configPath,
      '--redact',
      '--out',
      bundleOut,
    ]);
    assert.equal(exported.status, 0, exported.stderr || exported.stdout);

    const verified = runCli([
      'receipt',
      'verify',
      bundleOut,
      '--pack',
      imagePath,
    ]);
    assert.equal(verified.status, 0, verified.stderr);
    const verifyReport = JSON.parse(verified.stdout);
    assert.equal(verifyReport.ok, true);
    assert.equal(verifyReport.integrity, 'record-and-replay');
    assert.equal(verifyReport.redactedCaller, true);
    assert.equal(verifyReport.byteSha256, byteSha256);
    assert.equal(verifyReport.stateRoot, stateRoot);

    const cited = runCli(['receipt', 'cite', bundleOut, '--pack', imagePath]);
    assert.equal(cited.status, 0, cited.stderr);
    const citeReport = JSON.parse(cited.stdout);
    assert.equal(citeReport.version, 'knolo-verified-answer-v1');
    assert.equal(citeReport.pack.byteSha256, byteSha256);
    assert.equal(citeReport.pack.stateRoot, stateRoot);

    const tamperedPath = path.join(tmp, 'tampered.receipt.json');
    const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
    tamperedBundle.pack.byteSha256 = '0'.repeat(64);
    writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
    const tampered = runCli([
      'receipt',
      'verify',
      tamperedPath,
      '--pack',
      imagePath,
    ]);
    assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');
    assert.match(tampered.stderr, /receipt bundle pack byte digest mismatch/i);

    const tamperReport = {
      ok: false,
      exitCode: tampered.status,
      error: (tampered.stderr || '').trim(),
    };
    if (RECORD_SAMPLES) {
      writeFileSync(
        path.join(verifyDir, 'search.verify.json'),
        `${JSON.stringify(verifyReport, null, 2)}\n`
      );
      writeFileSync(
        path.join(verifyDir, 'search.cite.json'),
        `${JSON.stringify(citeReport, null, 2)}\n`
      );
      writeFileSync(
        path.join(verifyDir, 'search.verify-tampered.json'),
        `${JSON.stringify(tamperReport, null, 2)}\n`
      );
    }
  } finally {
    for (const entry of pending.values()) clearTimeout(entry.timer);
    rl.close();
    child.kill();
    await waitChildExit(child);
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  }
});
