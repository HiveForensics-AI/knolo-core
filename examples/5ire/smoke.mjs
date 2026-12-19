import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const knoloMcp = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const knoloCli = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');

function waitFor(read, pred, timeoutMs = 15000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      const hit = read().find(pred);
      if (hit) {
        clearInterval(timer);
        resolve(hit);
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Timed out waiting for MCP response'));
      }
    }, 25);
  });
}

// 1. Validate committed 5ire MCP server config template.
const hostConfig = JSON.parse(
  readFileSync(path.join(here, 'mcp-servers.json'), 'utf8')
);
assert.ok(Array.isArray(hostConfig.servers) && hostConfig.servers.length === 1);
assert.equal(hostConfig.servers[0].key, 'knolo');
assert.equal(hostConfig.servers[0].command, 'npx');
assert.ok(hostConfig.servers[0].args.includes('@knolo/mcp@0.2.5'));

// 2. Build a real V5 image, launch @knolo/mcp over stdio, search, export & verify receipt.
const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-5ire-smoke-'));
try {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal: 'agent:5ire', kind: 'chunk' },
      { effect: 'allow', action: 'read', principal: 'agent:5ire', kind: 'chunk' },
    ],
  };
  const image = createKnowledgeImageV5({
    actor: '5ire-smoke',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('5ire verified local knowledge chunk'),
        meta: { path: 'docs/guide.md' },
      },
    ],
  });
  const imagePath = path.join(tmpDir, 'docs.v5');
  const policyPath = path.join(tmpDir, 'policy.json');
  const auditDir = path.join(tmpDir, 'audit');
  const mcpConfigPath = path.join(tmpDir, 'knolo-mcp.json');
  writeFileSync(imagePath, image.bytes);
  writeFileSync(policyPath, JSON.stringify(policy), 'utf8');

  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  writeFileSync(
    mcpConfigPath,
    JSON.stringify(
      {
        agentId: '5ire',
        auditDir,
        mounts: [
          {
            id: 'docs',
            path: imagePath,
            sha256,
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['5ire'],
            principal: 'agent:5ire',
          },
        ],
      },
      null,
      2
    )
  );

  const mcp = spawn(process.execPath, [knoloMcp, '--config', mcpConfigPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  mcp.stdout.setEncoding('utf8');
  mcp.stderr.setEncoding('utf8');
  mcp.stdout.on('data', (d) => (stdout += d));
  mcp.stderr.on('data', (d) => (stderr += d));
  const readMessages = () =>
    stdout
      .split(/\r?\n/)
      .filter((l) => l.startsWith('{'))
      .map((l) => JSON.parse(l));
  const send = (msg) => mcp.stdin.write(`${JSON.stringify(msg)}\n`);

  let receiptId;
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: '5ire-smoke', version: '1.0.0' },
      },
    });
    await waitFor(readMessages, (m) => m.id === 1);
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });

    send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { query: '5ire verified local', imageIds: ['docs'], limit: 2 },
      },
    });
    const searchRes = await waitFor(readMessages, (m) => m.id === 2);
    assert.notEqual(searchRes.result.isError, true, stderr);
    assert.ok(searchRes.result.structuredContent.hits.length > 0);
    receiptId = searchRes.result.structuredContent.receipts[0].receiptId;
  } finally {
    mcp.kill();
  }

  const receiptFile = path.join(tmpDir, 'receipt.json');
  const exp = spawnSync(
    process.execPath,
    [knoloCli, 'receipt', 'export', receiptId, '--config', mcpConfigPath, '--out', receiptFile],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(exp.status, 0, exp.stderr);

  const ver = spawnSync(
    process.execPath,
    [knoloCli, 'receipt', 'verify', receiptFile, '--pack', imagePath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(ver.status, 0, ver.stderr);
  assert.equal(JSON.parse(ver.stdout).ok, true);

  const tampered = path.join(tmpDir, 'tampered.v5');
  copyFileSync(imagePath, tampered);
  const bytes = readFileSync(tampered);
  bytes[bytes.length - 1] ^= 0x01;
  writeFileSync(tampered, bytes);
  const bad = spawnSync(
    process.execPath,
    [knoloCli, 'receipt', 'verify', receiptFile, '--pack', tampered],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(bad.status, 0, '1-bit tampered image must fail closed');
  console.log('5ire MCP offline smoke test passed.');
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
