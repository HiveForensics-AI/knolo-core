// Mount verification/skills.v5 over local stdio @knolo/mcp, execute a query,
// export a redacted receipt bundle, verify and cite it with @knolo/cli,
// and confirm a byte-flipped image copy fails verification.
// Pass --write to refresh the committed verification JSON files.
// Usage: node examples/archive-xml-ingestion-security-pack/verify.mjs [--write]
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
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

const writeCommitted = process.argv.includes('--write');
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repo,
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
  const rl = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  const pending = new Map();
  let nextId = 1;
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (msg.id !== undefined && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) entry.reject(new Error(JSON.stringify(msg.error)));
      else entry.resolve(msg.result);
    }
  });
  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for ${method}: ${stderr}`));
      }, 15000);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }
  try {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: {
        name: 'archive-xml-ingestion-security-pack',
        version: '1.0.0',
      },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );
    const search = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query, limit: 3 },
    });
    assert.equal(Boolean(search.isError), false, JSON.stringify(search));
    const text =
      (search.content || []).find((part) => part.type === 'text')?.text || '';
    const payload = search.structuredContent || JSON.parse(text);
    const receiptId =
      payload.receipts?.[0]?.receiptId || payload.hits?.[0]?.receiptId || '';
    assert.match(receiptId, /^qr_[0-9a-f]{24}$/, `bad receipt id: ${receiptId}`);
    return { payload, receiptId };
  } finally {
    rl.close();
    child.kill();
  }
}

const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-archive-xml-verify-'));
try {
  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });
  const configPath = path.join(tmp, 'knolo-mcp.json');
  writeFileSync(
    configPath,
    JSON.stringify(
      {
        agentId: 'pack-reader',
        auditDir,
        mounts: [
          {
            id: 'skills',
            path: imagePath,
            sha256: byteSha256,
            stateRoot: pins.scopes.skills.stateRoot,
            policyPath,
            agents: ['pack-reader'],
            principal: 'box:reader',
          },
        ],
      },
      null,
      2
    )
  );

  const query = 'Zip Slip sibling';
  const { payload, receiptId } = await queryViaMcp(configPath, query);
  assert.ok((payload.hits || []).length > 0, 'expected hits for query');

  const bundleOut = path.join(tmp, 'search.receipt.json');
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
  assert.equal(exported.status, 0, exported.stderr);

  const verified = runCli(['receipt', 'verify', bundleOut, '--pack', imagePath]);
  assert.equal(verified.status, 0, verified.stderr);
  const verifyReport = JSON.parse(verified.stdout);
  assert.equal(verifyReport.ok, true);
  assert.equal(verifyReport.integrity, 'record-and-replay');
  assert.equal(verifyReport.redactedCaller, true);
  assert.equal(verifyReport.decision, 'allow');

  const cited = runCli(['receipt', 'cite', bundleOut, '--pack', imagePath]);
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, pins.scopes.skills.stateRoot);

  const tamperedImage = path.join(tmp, 'skills-tampered.v5');
  const tamperedBytes = Buffer.from(bytes);
  tamperedBytes[tamperedBytes.length - 1] ^= 0x01;
  writeFileSync(tamperedImage, tamperedBytes);
  const tampered = runCli([
    'receipt',
    'verify',
    bundleOut,
    '--pack',
    tamperedImage,
  ]);
  assert.notEqual(tampered.status, 0, 'tampered image must fail verify');
  const tamperedReport = {
    ok: false,
    exitCode: tampered.status,
    error: (tampered.stderr || '').trim(),
  };

  if (writeCommitted) {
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
      `${JSON.stringify(tamperedReport, null, 2)}\n`
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        query,
        receiptId,
        byteSha256,
        stateRoot: pins.scopes.skills.stateRoot,
        bundleSha256: citeReport.bundleSha256,
        verifyOk: verifyReport.ok,
        tamperedRejected: true,
        wroteCommitted: writeCommitted,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
