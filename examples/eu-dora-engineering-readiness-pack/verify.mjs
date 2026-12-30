// Exercise the committed DORA image through the real local MCP server, then export,
// verify, cite, and tamper-check receipts (both byteSha256 and stateRoot) with the CLI.
// Usage: node examples/eu-dora-engineering-readiness-pack/verify.mjs [--save-receipts]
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

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-eu-dora-verify-'));
const auditDir = path.join(tmp, 'audit');
const configPath = path.join(tmp, 'knolo-mcp.json');
const config = {
  agentId: 'dora-readiness-review',
  auditDir,
  mounts: [
    {
      id: 'skills',
      path: imagePath,
      sha256: byteSha256,
      stateRoot,
      policyPath,
      agents: ['dora-readiness-review'],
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

const queries = [
  'DORA RTS 2025/301 major incident 4 hours 72 hours 1 month',
  'lex specialis DORA NIS2 CRA Register of Information 2024/2956',
];

try {
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'eu-dora-readiness-pack', version: '1.0.0' },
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
    assert.ok(names.includes(name), `MCP server exposes ${name}`);
  }

  let primaryReceiptId = '';
  let primaryHits = 0;
  for (let i = 0; i < queries.length; i += 1) {
    const searchResult = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query: queries[i], limit: 5 },
    });
    assert.ok(!searchResult.isError, JSON.stringify(searchResult));
    const search = parseToolResult(searchResult);
    assert.ok(
      Array.isArray(search.hits) && search.hits.length > 0,
      `MCP search ${i + 1} returns a hit`
    );
    const receiptId =
      search.receipts?.[0]?.receiptId ?? search.hits[0]?.receiptId;
    assert.match(receiptId ?? '', /^qr_/, 'MCP search returns a real receipt id');
    const rawReceipt = JSON.parse(
      readFileSync(path.join(auditDir, `${receiptId}.json`), 'utf8')
    );
    assert.equal(rawReceipt.version, 'openclaw-knolo-query-v1');
    assert.equal(rawReceipt.byteSha256, byteSha256);
    assert.equal(rawReceipt.stateRoot, stateRoot);
    if (i === 0) {
      primaryReceiptId = receiptId;
      primaryHits = search.hits.length;
    }
  }

  const bundleOut = path.join(tmp, 'search.receipt.json');
  const exported = runCli(
    [
      'receipt',
      'export',
      primaryReceiptId,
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

  // Negative control 1: tampered byteSha256
  const tamperedBytePath = path.join(tmp, 'tampered-byte.receipt.json');
  const tamperedByteBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedByteBundle.pack.byteSha256 = '0'.repeat(64);
  writeFileSync(
    tamperedBytePath,
    `${JSON.stringify(tamperedByteBundle, null, 2)}\n`
  );
  const tamperedByte = runCli(
    ['receipt', 'verify', tamperedBytePath, '--pack', imagePath],
    repo
  );
  assert.notEqual(tamperedByte.status, 0, 'tampered byteSha256 must fail verify');
  assert.match(
    tamperedByte.stderr,
    /receipt bundle pack byte digest mismatch/i
  );

  // Negative control 2: tampered stateRoot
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
  assert.notEqual(tamperedRoot.status, 0, 'tampered stateRoot must fail verify');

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
          byteSha256Tamper: {
            ok: false,
            exitCode: tamperedByte.status,
            error: (tamperedByte.stderr || '').trim(),
          },
          stateRootTamper: {
            ok: false,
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
        queriesRun: queries.length,
        primaryQuery: queries[0],
        mcpTools: names,
        hitCount: primaryHits,
        receiptId: primaryReceiptId,
        byteSha256,
        stateRoot,
        bundleSha256: citeReport.bundleSha256,
        verifyOk: verifyReport.ok,
        tamperedByteRejected: tamperedByte.status !== 0,
        tamperedStateRootRejected: tamperedRoot.status !== 0,
        tamperByteFailure: tamperedByte.stderr.trim(),
        tamperStateRootFailure: tamperedRoot.stderr.trim(),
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
