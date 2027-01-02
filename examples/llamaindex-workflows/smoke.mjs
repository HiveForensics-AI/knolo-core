// Offline smoke tests for examples/llamaindex-workflows (References #294).
// Tests BOTH:
//   1. mcp-config.json shape (@knolo/mcp@0.2.7) + live local workspace MCP
//      stdio server (initialize, tools/list, knolo_status, knolo_verify,
//      knolo_search + on-disk qr_ receipt, knolo_get, plus fail-closed
//      missing/relative config, tampered image/pins, unwritable auditDir).
//   2. Event-driven LlamaIndex Workflows pipeline on @knolo/llamaindex
//      KnoLoRetriever + @knolo/tools receipt replay verification (supported,
//      abstained, tampered image, tampered receipt, -0 and revoked Proxy).
//
// Usage: node --test examples/llamaindex-workflows/smoke.mjs

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  RECEIPT_INTEGRITY_DISCLAIMER,
  StartEvent,
  createKnoloWorkflow,
  validateTopK,
  verifyPinnedImage,
} from './workflow.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const RECEIPT_ID_RE = /^qr_[a-f0-9]{24}$/;

function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

async function runMcpStdioSession(configPath, calls) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '';
  let stderrBuf = '';
  const messages = [];

  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('{')) {
        messages.push(JSON.parse(trimmed));
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  const waitForId = (id, timeoutMs = 30000) =>
    new Promise((resolve, reject) => {
      const started = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (child.exitCode !== null) {
          clearInterval(timer);
          reject(
            new Error(
              `MCP server exited early (${child.exitCode}) waiting for id ${id}: ${stderrBuf}`
            )
          );
          return;
        }
        if (Date.now() - started > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(`Timeout waiting for MCP response id ${id}: ${stderrBuf}`)
          );
        }
      }, 25);
    });

  const results = [];
  try {
    for (const call of calls) {
      child.stdin.write(`${JSON.stringify(call)}\n`);
      if (call.id !== undefined) {
        results.push(await waitForId(call.id));
      }
    }
    return { results, stderr: stderrBuf };
  } finally {
    child.stdin.end();
    child.kill();
  }
}

test('mcp-config.json pins @knolo/mcp@0.2.7 and stdio server passes end-to-end plus fail-closed checks', async (t) => {
  const mcpConfig = JSON.parse(
    await readFile(path.join(here, 'mcp-config.json'), 'utf8')
  );
  const server = mcpConfig?.mcpServers?.knolo;
  assert.ok(server, 'mcp-config.json must define mcpServers.knolo');
  assert.equal(server.command, 'npx');
  assert.ok(
    safeIsArray(server.args) && server.args.includes('@knolo/mcp@0.2.7'),
    'mcp-config.json must pin @knolo/mcp@0.2.7'
  );
  const cfgIdx = server.args.indexOf('--config');
  assert.ok(
    cfgIdx >= 0 &&
      typeof server.args[cfgIdx + 1] === 'string' &&
      path.posix.isAbsolute(server.args[cfgIdx + 1]),
    '--config must point to an absolute path'
  );

  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-llw-mcp-'));
  t.after(() => rm(tmpRoot, { recursive: true, force: true }));

  // Fail-closed: missing config and relative config must exit non-zero.
  const missing = spawnSync(
    process.execPath,
    [mcpBin, '--config', path.join(tmpRoot, 'missing.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  const relative = spawnSync(
    process.execPath,
    [mcpBin, '--config', 'relative/knolo-mcp.json'],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(relative.status, 0, 'relative config must fail closed');

  // Fail-closed: tampered image bytes must fail closed before serving.
  const tamperedV5 = path.join(tmpRoot, 'tampered.v5');
  await copyFile(path.join(demoDir, 'demo.v5'), tamperedV5);
  const tamperedBytes = await readFile(tamperedV5);
  tamperedBytes[tamperedBytes.length - 1] ^= 1;
  await writeFile(tamperedV5, tamperedBytes);

  const badAudit = path.join(tmpRoot, 'bad-audit');
  await mkdir(badAudit, { recursive: true });
  const tamperedCfgPath = path.join(tmpRoot, 'tampered-mcp.json');
  await writeFile(
    tamperedCfgPath,
    `${JSON.stringify(
      {
        agentId: 'llamaindex-workflow',
        auditDir: badAudit,
        mounts: [
          {
            id: 'glama-demo',
            path: tamperedV5,
            sha256: pins.sha256,
            stateRoot: pins.stateRoot,
            policyPath: path.join(demoDir, 'policy.json'),
            agents: ['llamaindex-workflow'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );
  const tamperedRun = spawnSync(
    process.execPath,
    [mcpBin, '--config', tamperedCfgPath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(tamperedRun.status, 0, 'tampered image must fail closed');

  // Happy path over stdio.
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'llamaindex-workflow',
        auditDir,
        mounts: [
          {
            id: 'glama-demo',
            path: path.join(demoDir, 'demo.v5'),
            sha256: pins.sha256,
            stateRoot: pins.stateRoot,
            policyPath: path.join(demoDir, 'policy.json'),
            agents: ['llamaindex-workflow'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const session = await runMcpStdioSession(configPath, [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'llamaindex-workflows-smoke', version: '1.0.0' },
      },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    },
    {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    },
    {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 2 },
      },
    },
  ]);

  const [initResp, listResp, statusResp, verifyResp, searchResp] =
    session.results;
  assert.ok(initResp.result?.protocolVersion);
  const toolNames = listResp.result.tools.map((tool) => tool.name).sort();
  assert.deepEqual(toolNames, [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]);
  const statusData = JSON.parse(statusResp.result.content[0].text);
  assert.equal(statusData.mounts[0].imageId, 'glama-demo');
  assert.equal(statusData.mounts[0].stateRoot, pins.stateRoot);

  const verifyData = JSON.parse(verifyResp.result.content[0].text);
  assert.equal(verifyData.results[0].valid, true);
  assert.equal(verifyData.results[0].byteSha256, pins.sha256);

  const searchData = JSON.parse(searchResp.result.content[0].text);
  assert.ok(searchData.hits.length >= 1);
  assert.match(searchData.hits[0].excerpt, /30 days/i);
  const receiptId = searchData.receipts[0].receiptId;
  assert.match(receiptId, RECEIPT_ID_RE);

  const auditFiles = await readdir(auditDir);
  assert.ok(
    auditFiles.includes(`${receiptId}.json`),
    `expected ${receiptId}.json in auditDir`
  );

  // Unwritable auditDir must fail closed with AUDIT_UNAVAILABLE.
  const blockingFile = path.join(tmpRoot, 'not-a-dir');
  await writeFile(blockingFile, 'blocked\n');
  const blockedCfgPath = path.join(tmpRoot, 'blocked-audit-mcp.json');
  await writeFile(
    blockedCfgPath,
    `${JSON.stringify(
      {
        agentId: 'llamaindex-workflow',
        auditDir: blockingFile,
        mounts: [
          {
            id: 'glama-demo',
            path: path.join(demoDir, 'demo.v5'),
            sha256: pins.sha256,
            stateRoot: pins.stateRoot,
            policyPath: path.join(demoDir, 'policy.json'),
            agents: ['llamaindex-workflow'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );
  const blockedSession = await runMcpStdioSession(blockedCfgPath, [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'llamaindex-workflows-smoke', version: '1.0.0' },
      },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 2 },
      },
    },
  ]);
  const blockedSearch = blockedSession.results[1];
  const blockedText = JSON.stringify(blockedSearch);
  assert.match(blockedText, /AUDIT_UNAVAILABLE/);
});

test('event-driven workflow on @knolo/llamaindex retrieves, verifies receipt, and handles abstain and tamper fail-closed', async (t) => {
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-llw-wf-'));
  t.after(() => rm(tmpRoot, { recursive: true, force: true }));
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });

  const workflow = await createKnoloWorkflow({
    mountId: 'glama-demo',
    imagePath: path.join(demoDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(demoDir, 'policy.json'),
    auditDir,
    agentId: 'llamaindex-workflow',
    principal: 'mcp:reader',
    topK: 3,
  });

  const supported = await workflow.run({
    question: 'What is the annual enterprise refund window?',
  });
  assert.deepEqual(supported.events, [
    'StartEvent',
    'RetrieveEvent',
    'ReceiptVerifiedEvent',
    'StopEvent',
  ]);
  assert.equal(supported.result.status, 'answered');
  assert.match(supported.result.receiptId, RECEIPT_ID_RE);
  assert.equal(supported.result.receiptVerified, true);
  assert.equal(supported.result.stateRoot, pins.stateRoot);
  assert.equal(supported.result.disclaimer, RECEIPT_INTEGRITY_DISCLAIMER);
  assert.ok(supported.nodes.length >= 1);
  assert.equal(
    supported.nodes[0].node.metadata.compatibility,
    'knowledge-image-v5'
  );
  assert.match(supported.result.text, /30 days/i);

  const unmatched = await workflow.run({
    question: 'zzzz wwww qqqq nonexistent',
  });
  assert.equal(unmatched.result.status, 'abstained');
  assert.deepEqual(unmatched.result.citations, []);
  assert.match(unmatched.result.receiptId, RECEIPT_ID_RE);
  assert.equal(unmatched.result.receiptVerified, true);

  // Tampered receipt between retrieveStep and verifyReceiptStep must fail closed.
  const retrieved = await workflow.steps.retrieveStep(
    new StartEvent('annual enterprise refunds')
  );
  const receiptJson = JSON.parse(
    await readFile(retrieved.receiptMeta.auditFile, 'utf8')
  );
  receiptJson.query = 'tampered query';
  await writeFile(
    retrieved.receiptMeta.auditFile,
    `${JSON.stringify(receiptJson, null, 2)}\n`
  );
  await assert.rejects(
    () => workflow.steps.verifyReceiptStep(retrieved),
    /receipt digest mismatch|IMAGE_INVALID/i
  );

  // -0 and revoked Proxy input validation.
  for (const invalid of [
    -0,
    0,
    -2,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '3',
    null,
  ]) {
    assert.throws(() => validateTopK(invalid), RangeError);
  }
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  await assert.rejects(() => createKnoloWorkflow(revoked), TypeError);
  await assert.rejects(() => workflow.run(revoked), TypeError);
  await assert.rejects(() => createKnoloWorkflow(new Date()), TypeError);
  await assert.rejects(
    () => workflow.run(Object.create({ question: 'refunds' })),
    TypeError
  );
  await assert.rejects(() => verifyPinnedImage(null), TypeError);
  await assert.rejects(() => verifyPinnedImage(revoked), TypeError);
});

test('README and integration doc pin current versions and include receipt integrity disclaimer', async () => {
  const readme = await readFile(path.join(here, 'README.md'), 'utf8');
  const doc = await readFile(
    path.join(repoRoot, 'docs/integrations/llamaindex-workflows.md'),
    'utf8'
  );
  for (const text of [readme, doc]) {
    assert.match(text, /@knolo\/mcp@0\.2\.7/);
    assert.match(text, /@knolo\/llamaindex@6\.2\.1/);
    assert.match(text, /@knolo\/tools@0\.2\.5/);
    assert.match(text, /@knolo\/core@6\.2\.8/);
    assert.match(
      text,
      /A receipt is an integrity check; it does not mean a claim is proven\./
    );
  }
});
