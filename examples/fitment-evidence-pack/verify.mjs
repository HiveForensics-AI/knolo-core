// Exercise a real local MCP server, then export, verify and cite its receipt.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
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
import { assessFitment } from './fitment.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const verifyDir = path.join(here, 'verification');
const image = path.join(verifyDir, 'skills.v5');
const policy = path.join(verifyDir, 'policy.json');
const pins = JSON.parse(readFileSync(path.join(verifyDir, 'pins.json'), 'utf8'))
  .scopes.skills;
const sha256 = createHash('sha256').update(readFileSync(image)).digest('hex');
assert.equal(sha256, pins.sha256, 'image must match the stored pin');
const temp = mkdtempSync(path.join(os.tmpdir(), 'knolo-fitment-verify-'));
const auditDir = path.join(temp, 'audit');
const configPath = path.join(temp, 'knolo-mcp.json');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');
const serverBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
mkdirSync(auditDir);
writeFileSync(
  configPath,
  JSON.stringify(
    {
      agentId: 'fitment-reviewer',
      auditDir,
      mounts: [
        {
          id: 'skills',
          path: image,
          sha256,
          stateRoot: pins.stateRoot,
          policyPath: policy,
          agents: ['fitment-reviewer'],
          principal: 'box:reader',
        },
      ],
    },
    null,
    2
  )
);

function runCli(args) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
}
function successfulCli(args) {
  const result = runCli(args);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

const child = spawn(process.execPath, [serverBin, '--config', configPath], {
  cwd: repo,
  stdio: ['pipe', 'pipe', 'pipe'],
});
let stderr = '';
child.stderr.on('data', (chunk) => {
  stderr += chunk.toString();
});
const pending = new Map();
const lines = readline.createInterface({ input: child.stdout });
lines.on('line', (line) => {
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
child.on('exit', (code) => {
  for (const entry of pending.values()) {
    clearTimeout(entry.timer);
    entry.reject(new Error(`MCP server exited ${code}: ${stderr}`));
  }
  pending.clear();
});
let id = 0;
function request(method, params) {
  const requestId = ++id;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      reject(new Error(`MCP ${method} timed out: ${stderr}`));
    }, 20000);
    pending.set(requestId, { resolve, reject, timer });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params })}\n`
    );
  });
}
function notify(method) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`);
}

try {
  const fixture = JSON.parse(
    readFileSync(path.join(here, 'fixtures/demo.json'), 'utf8')
  );
  const contraryRecord = {
    ...fixture.records[0],
    sourceId: 'DEMO-CONFLICT',
    assertion: 'excludes',
  };
  const decision = assessFitment(
    fixture.request,
    [...fixture.records, contraryRecord],
    { asOf: fixture.asOf }
  );
  assert.equal(decision.status, 'conflict');
  assert.equal(decision.evidence.length, 2);
  const initialized = await request('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'fitment-pack-smoke', version: '1.0.0' },
  });
  assert.equal(initialized.protocolVersion, '2025-11-25');
  notify('notifications/initialized');
  const listed = await request('tools/list', {});
  assert.ok(listed.tools.some((tool) => tool.name === 'knolo_search'));
  const search = await request('tools/call', {
    name: 'knolo_search',
    arguments: { query: decision.status, imageIds: ['skills'] },
  });
  assert.notEqual(search.isError, true);
  assert.ok(
    search.structuredContent.hits.length > 0,
    'search should find the pack'
  );
  const hit = search.structuredContent.hits[0];
  const receiptId = search.structuredContent.receipts[0].receiptId;
  assert.match(receiptId, /^qr_/);
  const get = await request('tools/call', {
    name: 'knolo_get',
    arguments: {
      imageId: hit.imageId,
      objectId: hit.objectId,
      stateRoot: hit.stateRoot,
    },
  });
  assert.notEqual(get.isError, true);
  assert.match(get.structuredContent.content, /FITMENT_DEMO/);
  assert.match(get.structuredContent.content, /conflict/i);

  const bundle = path.join(temp, 'search.receipt.json');
  successfulCli([
    'receipt',
    'export',
    receiptId,
    '--config',
    configPath,
    '--redact',
    '--out',
    bundle,
  ]);
  const verify = successfulCli(['receipt', 'verify', bundle, '--pack', image]);
  assert.equal(verify.ok, true);
  assert.equal(verify.integrity, 'record-and-replay');
  assert.equal(verify.redactedCaller, true);
  const cite = successfulCli(['receipt', 'cite', bundle, '--pack', image]);
  assert.equal(cite.version, 'knolo-verified-answer-v1');
  assert.equal(cite.pack.byteSha256, pins.sha256);
  assert.equal(cite.pack.stateRoot, pins.stateRoot);

  const tampered = JSON.parse(readFileSync(bundle, 'utf8'));
  tampered.receipt.queryResult.plan.terms = ['tampered'];
  const tamperedPath = path.join(temp, 'tampered.receipt.json');
  writeFileSync(tamperedPath, JSON.stringify(tampered));
  assert.notEqual(
    runCli(['receipt', 'verify', tamperedPath, '--pack', image]).status,
    0,
    'modified receipt must be rejected'
  );
  const modifiedImage = path.join(temp, 'modified.v5');
  const bytes = readFileSync(image);
  bytes[bytes.length - 1] ^= 1;
  writeFileSync(modifiedImage, bytes);
  assert.notEqual(
    runCli(['receipt', 'verify', bundle, '--pack', modifiedImage]).status,
    0,
    'modified image must be rejected'
  );

  copyFileSync(bundle, path.join(verifyDir, 'search.receipt.json'));
  writeFileSync(
    path.join(verifyDir, 'search.verify.json'),
    `${JSON.stringify(verify, null, 2)}\n`
  );
  writeFileSync(
    path.join(verifyDir, 'search.cite.json'),
    `${JSON.stringify(cite, null, 2)}\n`
  );
  console.log(
    JSON.stringify(
      {
        ok: true,
        syntheticDecision: decision.status,
        matchingEvidence: decision.evidence.length,
        hitCount: search.structuredContent.hits.length,
        receiptId,
        sha256,
        stateRoot: pins.stateRoot,
        verified: verify.ok,
        tamperedReceiptRejected: true,
        tamperedImageRejected: true,
      },
      null,
      2
    )
  );
} finally {
  child.kill();
  lines.close();
  rmSync(temp, { recursive: true, force: true });
}
