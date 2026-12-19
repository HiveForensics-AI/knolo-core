// Mount verification/skills.v5 through @knolo/mcp over stdio, query it to
// produce a real audit receipt, export a caller-redacted receipt bundle with
// `knolo receipt export`, verify it with `knolo receipt verify`, cite it with
// `knolo receipt cite`, and assert that tampering fails verification.
//
// Usage:
//   node examples/grpc-reliability-pack/verify.mjs           # verify committed + live MCP roundtrip
//   node examples/grpc-reliability-pack/verify.mjs --write   # refresh verification/*.json artifacts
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

const writeArtifacts = process.argv.includes('--write');
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');

assert.ok(
  existsSync(mcpBin),
  'Missing @knolo/mcp binary; build workspace packages first.'
);

const coreUrl = pathToFileURL(
  path.join(repo, 'packages/core/dist/index.js')
).href;
const core = await import(coreUrl);

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
}

function parseToolPayload(result) {
  if (result.isError) throw new Error(JSON.stringify(result));
  if (
    result.structuredContent &&
    typeof result.structuredContent === 'object'
  ) {
    return result.structuredContent;
  }
  const text =
    (result.content || []).find((p) => p.type === 'text')?.text || '';
  return JSON.parse(text);
}

async function runLiveMcpSearch(configPath, query) {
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
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }

  try {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'grpc-reliability-pack-verify', version: '1.0.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );

    const verified = parseToolPayload(
      await request('tools/call', {
        name: 'knolo_verify',
        arguments: { imageId: 'grpc-reliability' },
      })
    );
    assert.equal(verified.results?.[0]?.valid, true, 'knolo_verify valid');

    const search = parseToolPayload(
      await request('tools/call', {
        name: 'knolo_search',
        arguments: { query, limit: 5 },
      })
    );
    assert.ok(
      Array.isArray(search.hits) && search.hits.length > 0,
      `expected hits for "${query}"`
    );
    const hit = search.hits[0];
    const receiptId = search.receipts?.[0]?.receiptId || '';
    assert.ok(
      receiptId.startsWith('qr_'),
      `expected qr_ receiptId, got ${JSON.stringify(search.receipts)}`
    );

    const got = parseToolPayload(
      await request('tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: hit.imageId,
          stateRoot: hit.stateRoot,
          objectId: hit.objectId,
          start: hit.start,
          end: hit.end,
        },
      })
    );
    assert.equal(got.content, hit.excerpt, 'knolo_get exact excerpt match');

    return { receiptId, hit };
  } finally {
    rl.close();
    child.kill();
  }
}

const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));
const principal =
  policy.rules?.find((r) => r.effect === 'allow' && r.action === 'query')
    ?.principal || 'box:reader';

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'stateRoot pin');

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-grpc-pack-'));
try {
  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });
  const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
  writeFileSync(
    mcpConfigPath,
    `${JSON.stringify(
      {
        agentId: 'grpc-verifier',
        auditDir,
        mounts: [
          {
            id: 'grpc-reliability',
            path: imagePath,
            sha256: byteSha256,
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['grpc-verifier'],
            principal,
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const query = 'ENHANCE_YOUR_CALM keepalive';
  const { receiptId } = await runLiveMcpSearch(mcpConfigPath, query);

  const liveBundlePath = path.join(tmp, 'search.receipt.json');
  const exported = runCli([
    'receipt',
    'export',
    receiptId,
    '--audit-dir',
    auditDir,
    '--policy',
    policyPath,
    '--redact',
    '--out',
    liveBundlePath,
  ]);
  assert.equal(exported.status, 0, exported.stderr);

  const verified = runCli([
    'receipt',
    'verify',
    liveBundlePath,
    '--pack',
    imagePath,
  ]);
  assert.equal(verified.status, 0, verified.stderr);
  const verifyReport = JSON.parse(verified.stdout);
  assert.equal(verifyReport.ok, true);
  assert.equal(verifyReport.integrity, 'record-and-replay');
  assert.equal(verifyReport.redactedCaller, true);

  const cited = runCli([
    'receipt',
    'cite',
    liveBundlePath,
    '--pack',
    imagePath,
  ]);
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, image.stateRoot);

  // Tamper check: changing a query term must fail verification.
  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(liveBundlePath, 'utf8'));
  tamperedBundle.receipt.query = 'unrelated tampered query';
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli([
    'receipt',
    'verify',
    tamperedPath,
    '--pack',
    imagePath,
  ]);
  assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');
  const tamperedReport = {
    ok: false,
    exitCode: tampered.status,
    error: (tampered.stderr || '').trim(),
  };

  if (writeArtifacts) {
    writeFileSync(
      path.join(verifyDir, 'search.receipt.json'),
      readFileSync(liveBundlePath, 'utf8')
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
  } else {
    const committedBundle = path.join(verifyDir, 'search.receipt.json');
    if (existsSync(committedBundle)) {
      const committedVerify = runCli([
        'receipt',
        'verify',
        committedBundle,
        '--pack',
        imagePath,
      ]);
      assert.equal(committedVerify.status, 0, committedVerify.stderr);
      const committedCite = runCli([
        'receipt',
        'cite',
        committedBundle,
        '--pack',
        imagePath,
      ]);
      assert.equal(committedCite.status, 0, committedCite.stderr);
    }
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        query,
        receiptId,
        byteSha256,
        stateRoot: image.stateRoot,
        bundleSha256: citeReport.bundleSha256,
        verifyOk: verifyReport.ok,
        tamperedRejected: tampered.status !== 0,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
