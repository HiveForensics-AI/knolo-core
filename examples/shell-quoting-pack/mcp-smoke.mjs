// End-to-end MCP smoke for the Shell Quoting & Argument-Safety Pack.
// Spawns the real @knolo/mcp stdio server against verification/skills.v5,
// calls the read-only tools, then exports/verifies/cites the resulting audit
// receipts with the CLI and proves a tampered bundle is rejected.
// Usage: node examples/shell-quoting-pack/mcp-smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pins = JSON.parse(readFileSync(path.join(verifyDir, 'pins.json'), 'utf8'));
const pin = pins.scopes.skills;

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-shell-quote-mcp-'));
const auditDir = path.join(tmp, 'audit');
const configPath = path.join(tmp, 'knolo-mcp.json');
const env = { ...process.env, HOME: tmp, USERPROFILE: tmp };

function runCli(args, cwd = repo) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    env,
    encoding: 'utf8',
  });
}

function exitOk(result, label) {
  assert.equal(result.status, 0, `${label}: ${result.stderr || result.stdout}`);
  return result.stdout;
}

let child;
let nextId = 1;
const pending = new Map();

function startMcp() {
  child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repo,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });
  const rl = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  rl.on('line', (line) => {
    let message;
    try {
      message = JSON.parse(line.trim());
    } catch {
      return;
    }
    if (message.id !== undefined && pending.has(message.id)) {
      const { resolve, reject, timer } = pending.get(message.id);
      pending.delete(message.id);
      clearTimeout(timer);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    }
  });
  child.on('exit', (code) => {
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer);
      reject(new Error(`MCP server exited ${code}: ${stderr.trim()}`));
    }
    pending.clear();
  });
}

function request(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out waiting for ${method}`));
    }, 30000);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
    );
  });
}

function notify(method, params = {}) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
}

function toolPayload(result) {
  if (result.isError) {
    throw new Error(`tool error: ${JSON.stringify(result)}`);
  }
  if (result.structuredContent) return result.structuredContent;
  const text = (result.content || []).find((c) => c.type === 'text')?.text;
  return text ? JSON.parse(text) : result;
}

try {
  mkdirSync(auditDir, { recursive: true });
  exitOk(
    runCli([
      'mount',
      'add',
      `sha256:${pin.sha256}`,
      '--path',
      imagePath,
      '--policy',
      policyPath,
      '--config',
      configPath,
      '--id',
      'skills',
      '--agent',
      'mcp-smoke',
      '--audit-dir',
      auditDir,
    ]),
    'knolo mount add'
  );

  startMcp();
  await request('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'shell-quoting-mcp-smoke', version: '1.0.0' },
  });
  notify('notifications/initialized');

  const listed = await request('tools/list');
  const toolNames = (listed.tools || []).map((t) => t.name).sort();
  for (const required of [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]) {
    assert.ok(toolNames.includes(required), `missing MCP tool ${required}`);
  }

  const status = toolPayload(
    await request('tools/call', { name: 'knolo_status', arguments: {} })
  );
  const servedRoot = status.mounts?.[0]?.stateRoot ?? status.mounts?.[0]?.pin?.stateRoot;
  assert.equal(servedRoot, pin.stateRoot, 'MCP served stateRoot matches pin');

  const queries = [
    { args: { query: 'argv', limit: 5 }, expect: 'argv', expectedHits: 5 },
    {
      args: { query: 'single quote', limit: 5 },
      expect: 'single',
      expectedHits: 5,
    },
  ];
  const queryRecords = [];
  for (const q of queries) {
    const payload = toolPayload(
      await request('tools/call', { name: 'knolo_search', arguments: q.args })
    );
    const hits = payload.hits ?? payload.results ?? [];
    assert.equal(
      hits.length,
      q.expectedHits,
      `knolo_search ${JSON.stringify(q.args)} returned ${hits.length} hits`
    );
    const text = hits
      .map((h) => h.excerpt ?? h.text ?? '')
      .join('\n')
      .toLowerCase();
    assert.ok(
      text.includes(q.expect),
      `expected hits to mention ${q.expect}`
    );
    const receiptId = hits.find((h) => h.receiptId)?.receiptId;
    assert.ok(
      typeof receiptId === 'string' && receiptId.startsWith('qr_'),
      'knolo_search returned an audit receiptId'
    );
    queryRecords.push({ query: q.args.query, hits: hits.length, receiptId });
  }

  // The real server should have written the audit receipts under the temp dir.
  const auditFiles = readdirSync(auditDir).filter((f) => f.endsWith('.json'));
  assert.ok(auditFiles.length >= 2, 'MCP server wrote audit receipts');
  for (const rec of queryRecords) {
    assert.ok(
      auditFiles.includes(`${rec.receiptId}.json`),
      `receipt ${rec.receiptId} exists in auditDir`
    );
  }

  const receiptResults = [];
  for (const rec of queryRecords) {
    const bundle = path.join(tmp, `${rec.receiptId}.receipt.json`);
    exitOk(
      runCli([
        'receipt',
        'export',
        rec.receiptId,
        '--audit-dir',
        auditDir,
        '--policy',
        policyPath,
        '--redact',
        '--out',
        bundle,
      ]),
      `receipt export ${rec.receiptId}`
    );

    const verified = JSON.parse(
      exitOk(
        runCli(['receipt', 'verify', bundle, '--pack', imagePath]),
        `receipt verify ${rec.receiptId}`
      )
    );
    assert.equal(verified.ok, true);
    assert.equal(verified.integrity, 'record-and-replay');
    assert.equal(verified.redactedCaller, true);
    assert.equal(verified.stateRoot, pin.stateRoot);

    const cited = JSON.parse(
      exitOk(
        runCli(['receipt', 'cite', bundle, '--pack', imagePath]),
        `receipt cite ${rec.receiptId}`
      )
    );
    assert.equal(cited.version, 'knolo-verified-answer-v1');
    assert.equal(cited.pack.byteSha256, pin.sha256);
    assert.equal(cited.pack.stateRoot, pin.stateRoot);

    const tamperedPath = path.join(tmp, `${rec.receiptId}.tampered.json`);
    const tampered = JSON.parse(readFileSync(bundle, 'utf8'));
    tampered.receipt.queryResult.plan.terms = ['nonexistentterm'];
    writeFileSync(tamperedPath, `${JSON.stringify(tampered, null, 2)}\n`);
    const rejected = runCli([
      'receipt',
      'verify',
      tamperedPath,
      '--pack',
      imagePath,
    ]);
    assert.notEqual(
      rejected.status,
      0,
      `tampered ${rec.receiptId} must fail verify`
    );
    receiptResults.push({
      receiptId: rec.receiptId,
      verifyOk: verified.ok,
      bundleSha256: cited.bundleSha256,
      tamperedExitCode: rejected.status,
    });
  }

  const summary = {
    ok: true,
    transport: 'stdio',
    protocolVersion: '2025-11-25',
    toolNames,
    stateRoot: pin.stateRoot,
    queries: queryRecords.map(({ query, hits, receiptId }) => ({
      query,
      hits,
      receiptId,
    })),
    receipts: receiptResults,
    tamperedRejected: receiptResults.every((r) => r.tamperedExitCode !== 0),
  };
  writeFileSync(
    path.join(verifyDir, 'mcp-smoke.json'),
    `${JSON.stringify(summary, null, 2)}\n`
  );
  console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  if (child?.stderr) {
    let stderr = '';
    for await (const chunk of child.stderr) stderr += chunk.toString('utf8');
    process.stderr.write(stderr);
  }
  console.error(error?.stack || String(error));
  process.exitCode = 1;
} finally {
  child?.kill();
  rmSync(tmp, { recursive: true, force: true });
}
