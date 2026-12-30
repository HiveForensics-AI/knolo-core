// Exercise the committed image through the real local MCP server across two queries,
// then export, verify, cite, and run negative-control tamper checks via the CLI.
// Usage: node examples/eu-nis2-engineering-readiness-pack/verify.mjs [--save-receipts]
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
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');

function runCli(args, cwd) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function parseToolResult(result) {
  const text = result.content?.find((part) => part.type === 'text')?.text ?? '';
  const payload = result.structuredContent ?? JSON.parse(text);
  assert.equal(typeof payload, 'object');
  return payload;
}

const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
const stateRoot = pins.scopes.skills.stateRoot;

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
assert.match(stateRoot, /^sha256-[a-f0-9]{64}$/);
assert.ok(
  readme.includes(byteSha256),
  'README documents the current image sha256'
);
assert.ok(readme.includes(stateRoot), 'README documents the current stateRoot');
assert.ok(
  existsSync(mcpBin),
  'build @knolo/mcp before running this verification'
);

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-eu-nis2-verify-'));
const auditDir = path.join(tmp, 'audit');
const configPath = path.join(tmp, 'knolo-mcp.json');
const config = {
  agentId: 'nis2-readiness-review',
  auditDir,
  mounts: [
    {
      id: 'skills',
      path: imagePath,
      sha256: byteSha256,
      stateRoot,
      policyPath,
      agents: ['nis2-readiness-review'],
      principal: 'box:reader',
    },
  ],
};
mkdirSync(auditDir, { recursive: true });
writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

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
      reject(new Error(`Timed out waiting for MCP ${method}\n${stderr}`));
    }, 15000);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
    );
  });
}

function notify(method, params = {}) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
}

const primaryQuery = 'Article 23 significant incident 24 hours 72 hours CSIRT';
const secondaryQuery = 'NIS2 CRA crosswalk Single Reporting Platform';

try {
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'eu-nis2-verify', version: '1.0.0' },
  });
  notify('notifications/initialized', {});

  const listed = await request('tools/list', {});
  const names = (listed.tools ?? []).map((t) => t.name).sort();
  assert.ok(names.includes('knolo_search'), `tools missing knolo_search: ${names}`);

  const runSearch = async (query) => {
    const result = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query, limit: 5 },
    });
    assert.ok(!result.isError, JSON.stringify(result));
    const payload = parseToolResult(result);
    assert.ok(
      Array.isArray(payload.hits) && payload.hits.length > 0,
      `MCP search returned no hits for: ${query}`
    );
    const receiptId =
      payload.receipts?.[0]?.receiptId ?? payload.hits[0]?.receiptId;
    assert.match(receiptId ?? '', /^qr_/, 'MCP search returns a real receipt id');
    const rawReceipt = JSON.parse(
      readFileSync(path.join(auditDir, `${receiptId}.json`), 'utf8')
    );
    assert.equal(rawReceipt.version, 'openclaw-knolo-query-v1');
    assert.equal(rawReceipt.byteSha256, byteSha256);
    assert.equal(rawReceipt.stateRoot, stateRoot);
    return { hitCount: payload.hits.length, receiptId };
  };

  const primary = await runSearch(primaryQuery);
  const secondary = await runSearch(secondaryQuery);

  const bundleOut = path.join(tmp, 'search.receipt.json');
  const exported = runCli(
    [
      'receipt',
      'export',
      primary.receiptId,
      '--config',
      configPath,
      '--redact',
      '--out',
      bundleOut,
    ],
    repo
  );
  assert.equal(exported.status, 0, exported.stderr || exported.stdout);

  const verified = runCli(
    ['receipt', 'verify', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(verified.status, 0, verified.stderr);
  const verifyReport = JSON.parse(verified.stdout);
  assert.equal(verifyReport.ok, true);
  assert.equal(verifyReport.integrity, 'record-and-replay');
  assert.equal(verifyReport.redactedCaller, true);
  assert.equal(verifyReport.byteSha256, byteSha256);
  assert.equal(verifyReport.stateRoot, stateRoot);

  const cited = runCli(
    ['receipt', 'cite', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, stateRoot);

  // Negative control 1: tampered pack byteSha256 must fail verification.
  const tamperedDigestPath = path.join(tmp, 'tampered-digest.receipt.json');
  const tamperedDigestBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedDigestBundle.pack.byteSha256 = '0'.repeat(64);
  writeFileSync(
    tamperedDigestPath,
    `${JSON.stringify(tamperedDigestBundle, null, 2)}\n`
  );
  const tamperedDigest = runCli(
    ['receipt', 'verify', tamperedDigestPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(
    tamperedDigest.status,
    0,
    'tampered byteSha256 bundle must fail verify'
  );
  assert.match(
    tamperedDigest.stderr,
    /receipt bundle pack byte digest mismatch/i
  );

  // Negative control 2: tampered stateRoot must fail verification.
  const tamperedRootPath = path.join(tmp, 'tampered-root.receipt.json');
  const tamperedRootBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedRootBundle.pack.stateRoot = `sha256-${'f'.repeat(64)}`;
  writeFileSync(
    tamperedRootPath,
    `${JSON.stringify(tamperedRootBundle, null, 2)}\n`
  );
  const tamperedRoot = runCli(
    ['receipt', 'verify', tamperedRootPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(
    tamperedRoot.status,
    0,
    'tampered stateRoot bundle must fail verify'
  );

  const saveFlag = process.argv.includes('--save-receipts');
  if (saveFlag) {
    writeFileSync(
      path.join(verifyDir, 'search.receipt.json'),
      readFileSync(bundleOut)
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
      `${JSON.stringify(
        {
          ok: false,
          tamperedByteDigest: {
            exitCode: tamperedDigest.status,
            error: (tamperedDigest.stderr || '').trim(),
          },
          tamperedStateRoot: {
            exitCode: tamperedRoot.status,
            error: (tamperedRoot.stderr || '').trim(),
          },
        },
        null,
        2
      )}\n`
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        mcpTools: names,
        primaryQuery,
        primaryHitCount: primary.hitCount,
        primaryReceiptId: primary.receiptId,
        secondaryQuery,
        secondaryHitCount: secondary.hitCount,
        secondaryReceiptId: secondary.receiptId,
        byteSha256,
        stateRoot,
        bundleSha256: citeReport.bundleSha256,
        verifyOk: verifyReport.ok,
        tamperedByteDigestRejected: tamperedDigest.status !== 0,
        tamperedStateRootRejected: tamperedRoot.status !== 0,
        generatedArtifacts: saveFlag
          ? 'saved under verification/'
          : 'temporary directory only',
      },
      null,
      2
    )
  );
} finally {
  for (const entry of pending.values()) clearTimeout(entry.timer);
  rl.close();
  child.kill();
  rmSync(tmp, { recursive: true, force: true });
}
