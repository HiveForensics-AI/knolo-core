// End-to-end verification for the PostgreSQL RLS Multi-Tenant Isolation Pack:
// 1. Verify skills.v5 byte sha256 and V5 stateRoot against verification/pins.json.
// 2. Mount verification/skills.v5 over live @knolo/mcp stdio, call knolo_status,
//    knolo_verify, and knolo_search, and capture the emitted qr_ receipt.
// 3. Export a redacted portable receipt bundle via `knolo receipt export --redact`.
// 4. Verify the bundle with `knolo receipt verify --pack` and cite it with `knolo receipt cite --pack`.
// 5. Confirm a tampered bundle fails `knolo receipt verify` with a non-zero exit code.
//
// Usage:
//   node examples/postgres-rls-multi-tenant-pack/verify.mjs
//   node examples/postgres-rls-multi-tenant-pack/verify.mjs --write-artifacts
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
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const writeArtifacts = process.argv.includes('--write-artifacts');

if (!existsSync(mcpBin)) {
  throw new Error('Missing MCP binary. Run npm run build --workspace @knolo/mcp first.');
}

const coreUrl = pathToFileURL(
  path.join(repo, 'packages/core/dist/index.js')
).href;
const core = await import(coreUrl);

function runCli(args, cwd) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

async function queryViaMcp(configPath, query) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  const pending = new Map();
  let nextId = 1;

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (message.id !== undefined && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
      else entry.resolve(message.result);
    }
  });

  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for ${method}\n${stderr}`));
      }, 15000);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  function parseToolResult(res) {
    if (res.isError) throw new Error(`MCP tool error: ${JSON.stringify(res)}`);
    if (res.structuredContent) return res.structuredContent;
    const text = (res.content || []).find((part) => part.type === 'text')?.text || '';
    return JSON.parse(text);
  }

  try {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'postgres-rls-pack-verify', version: '1.0.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );

    const status = parseToolResult(
      await request('tools/call', { name: 'knolo_status', arguments: {} })
    );
    const verified = parseToolResult(
      await request('tools/call', { name: 'knolo_verify', arguments: { id: 'skills' } })
    );
    const search = parseToolResult(
      await request('tools/call', {
        name: 'knolo_search',
        arguments: { query, limit: 5 },
      })
    );
    return { status, verified, search };
  } finally {
    rl.close();
    child.kill();
  }
}

// 1. Verify image bytes and pin match.
const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin mismatch');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'skills.v5 stateRoot pin mismatch');

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-pg-rls-verify-'));
try {
  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });

  const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
  writeFileSync(
    mcpConfigPath,
    `${JSON.stringify(
      {
        agentId: 'postgres-rls-auditor',
        auditDir,
        mounts: [
          {
            id: 'skills',
            path: imagePath,
            sha256: byteSha256,
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['postgres-rls-auditor'],
            principal: 'box:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  // 2. Mount and query over live @knolo/mcp stdio.
  const searchQuery = 'FORCE ROW LEVEL SECURITY BYPASSRLS';
  const mcp = await queryViaMcp(mcpConfigPath, searchQuery);
  assert.ok(mcp.search.hits && mcp.search.hits.length > 0, 'expected MCP search hits');

  const receiptId =
    mcp.search.receipts?.[0]?.receiptId || mcp.search.hits?.[0]?.receiptId || '';
  assert.ok(
    receiptId.startsWith('qr_'),
    `expected qr_ receiptId from @knolo/mcp, got: ${JSON.stringify(mcp.search)}`
  );

  // 3. Export redacted portable receipt bundle.
  const bundleOut = path.join(tmp, 'search.receipt.json');
  const exported = runCli(
    [
      'receipt',
      'export',
      receiptId,
      '--audit-dir',
      auditDir,
      '--policy',
      policyPath,
      '--redact',
      '--out',
      bundleOut,
    ],
    repo
  );
  assert.equal(exported.status, 0, exported.stderr);

  // 4. Verify and cite the receipt bundle against skills.v5.
  const verified = runCli(
    ['receipt', 'verify', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(verified.status, 0, verified.stderr);
  const verifyReport = JSON.parse(verified.stdout);
  assert.equal(verifyReport.ok, true);
  assert.equal(verifyReport.integrity, 'record-and-replay');
  assert.equal(verifyReport.redactedCaller, true);

  const cited = runCli(
    ['receipt', 'cite', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, image.stateRoot);

  // 5. Tamper check: altering a replayed query plan term must fail verification.
  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.receipt.queryResult.plan.terms = ['nonexistentrlsclause'];
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli(
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');
  const tamperedReport = {
    ok: false,
    exitCode: tampered.status,
    error: (tampered.stderr || '').trim(),
  };

  if (writeArtifacts) {
    writeFileSync(
      path.join(verifyDir, 'search.receipt.json'),
      readFileSync(bundleOut, 'utf8')
    );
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
      `${JSON.stringify(tamperedReport, null, 2)}\n`
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        mcpQuery: searchQuery,
        mcpHitCount: mcp.search.hits.length,
        receiptId,
        byteSha256,
        stateRoot: image.stateRoot,
        bundleSha256: citeReport.bundleSha256,
        verifyOk: verifyReport.ok,
        integrity: verifyReport.integrity,
        redactedCaller: verifyReport.redactedCaller,
        tamperedRejected: tampered.status !== 0,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
