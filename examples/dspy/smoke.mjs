// Offline Node smoke test for examples/dspy/.
// Verifies the DSPy example pin (@knolo/mcp@0.2.7), requirements pins, and
// dspy.Tool.from_mcp_tool usage, then exercises the workspace @knolo/mcp stdio
// server against the pinned examples/glama image including tampered-digest and
// unwritable-auditDir fail-closed checks.
// Usage: node --test examples/dspy/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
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

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function flipFirstHex(hex) {
  return `${hex[0] === '0' ? '1' : '0'}${hex.slice(1)}`;
}

function runCliSync(bin, args) {
  return spawnSync(process.execPath, [bin, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: 30000,
  });
}

async function runStdioSession(bin, configPath, fn) {
  const child = spawn(process.execPath, [bin, '--config', configPath], {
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

  const send = (payload) => {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  };
  const waitForId = (id, timeoutMs = 30000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(
              `Timed out waiting for MCP response id=${id}. stderr=${stderrBuf}`
            )
          );
        }
      }, 20);
    });

  try {
    return await fn({ send, waitForId });
  } finally {
    child.stdin.end();
    child.kill();
  }
}

test('dspy example pins @knolo/mcp@0.2.7 and passes offline stdio + fail-closed checks', async () => {
  const serverPy = await readFile(path.join(here, 'server.py'), 'utf8');
  const agentPy = await readFile(path.join(here, 'agent.py'), 'utf8');
  const requirements = await readFile(
    path.join(here, 'requirements.txt'),
    'utf8'
  );

  assert.match(
    serverPy,
    /PUBLISHED_PACKAGE\s*=\s*"@knolo\/mcp@0\.2\.7"/,
    'server.py must pin @knolo/mcp@0.2.7'
  );
  assert.match(
    serverPy,
    /dspy\.Tool\.from_mcp_tool/,
    'server.py must wrap tools with dspy.Tool.from_mcp_tool'
  );
  assert.match(agentPy, /dspy\.ReAct/, 'agent.py must demonstrate dspy.ReAct');
  assert.match(requirements, /^dspy==/m, 'requirements.txt must pin dspy');
  assert.match(requirements, /^mcp==/m, 'requirements.txt must pin mcp');

  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-dspy-node-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const baseConfig = {
      agentId: 'dspy',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['dspy'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(baseConfig, null, 2)}\n`);

    const missing = runCliSync(bin, [
      '--config',
      path.join(tmpRoot, 'missing-knolo-mcp.json'),
    ]);
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    const relative = runCliSync(bin, ['--config', 'relative/knolo-mcp.json']);
    assert.notEqual(relative.status, 0, 'relative config must fail closed');

    const tamperedShaPath = path.join(tmpRoot, 'tampered-sha256.json');
    const tamperedSha = structuredClone(baseConfig);
    tamperedSha.mounts[0].sha256 = flipFirstHex(pins.sha256);
    await writeFile(
      tamperedShaPath,
      `${JSON.stringify(tamperedSha, null, 2)}\n`
    );
    const shaRes = runCliSync(bin, ['--config', tamperedShaPath]);
    assert.notEqual(shaRes.status, 0, 'tampered sha256 must fail closed');
    assert.match(
      `${shaRes.stdout}\n${shaRes.stderr}`,
      /IMAGE_INVALID/,
      'tampered sha256 must report IMAGE_INVALID'
    );

    const tamperedRootPath = path.join(tmpRoot, 'tampered-stateroot.json');
    const tamperedRoot = structuredClone(baseConfig);
    tamperedRoot.mounts[0].stateRoot = `sha256-${flipFirstHex(
      pins.stateRoot.slice('sha256-'.length)
    )}`;
    await writeFile(
      tamperedRootPath,
      `${JSON.stringify(tamperedRoot, null, 2)}\n`
    );
    const rootRes = runCliSync(bin, ['--config', tamperedRootPath]);
    assert.notEqual(rootRes.status, 0, 'tampered stateRoot must fail closed');
    assert.match(
      `${rootRes.stdout}\n${rootRes.stderr}`,
      /IMAGE_INVALID/,
      'tampered stateRoot must report IMAGE_INVALID'
    );

    const imageBytes = Buffer.from(
      await readFile(path.join(demoDir, 'demo.v5'))
    );
    imageBytes[imageBytes.length - 1] ^= 0x01;
    const tamperedImageFile = path.join(tmpRoot, 'tampered-demo.v5');
    await writeFile(tamperedImageFile, imageBytes);
    const tamperedBytesPath = path.join(tmpRoot, 'tampered-bytes.json');
    const tamperedBytes = structuredClone(baseConfig);
    tamperedBytes.mounts[0].path = tamperedImageFile;
    await writeFile(
      tamperedBytesPath,
      `${JSON.stringify(tamperedBytes, null, 2)}\n`
    );
    const bytesRes = runCliSync(bin, ['--config', tamperedBytesPath]);
    assert.notEqual(
      bytesRes.status,
      0,
      'tampered image bytes must fail closed'
    );
    assert.match(
      `${bytesRes.stdout}\n${bytesRes.stderr}`,
      /IMAGE_INVALID/,
      'tampered image bytes must report IMAGE_INVALID'
    );

    await runStdioSession(bin, configPath, async ({ send, waitForId }) => {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'dspy-smoke', version: '0.0.0' },
        },
      });
      const initResp = await waitForId(1);
      assert.equal(initResp.result?.serverInfo?.name, 'knolo');

      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listResp = await waitForId(2);
      const listedTools = listResp.result?.tools;
      assert.ok(safeIsArray(listedTools), 'tools/list must return an array');
      const toolNames = listedTools.map((t) => t.name).sort();
      assert.deepEqual(toolNames, [
        'knolo_get',
        'knolo_search',
        'knolo_status',
        'knolo_verify',
      ]);

      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      const statusResp = await waitForId(3);
      assert.ok(!statusResp.error, 'knolo_status must succeed');

      send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: {
            imageIds: ['glama-demo'],
            query: 'enterprise refunds',
            limit: 4,
          },
        },
      });
      const searchResp = await waitForId(4);
      assert.ok(!searchResp.error, 'knolo_search must succeed');
      const searchText = (searchResp.result?.content ?? [])
        .map((item) => item.text ?? '')
        .join('\n');
      const searchBody = JSON.parse(searchText);
      assert.ok(
        safeIsArray(searchBody.hits) && searchBody.hits.length >= 1,
        'knolo_search must return at least one hit'
      );
      assert.match(
        String(searchBody.hits[0].excerpt ?? ''),
        /Annual enterprise refunds/
      );
      assert.ok(
        safeIsArray(searchBody.receipts) && searchBody.receipts.length >= 1,
        'knolo_search must return a receipt'
      );
      const receiptId = searchBody.receipts[0].receiptId;
      assert.match(receiptId, /^qr_[a-f0-9]{24}$/);

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.ok(
        auditFiles.includes(`${receiptId}.json`),
        'auditDir must contain the written qr_ receipt'
      );
      const receiptJson = JSON.parse(
        await readFile(path.join(auditDir, `${receiptId}.json`), 'utf8')
      );
      assert.equal(receiptJson.version, 'openclaw-knolo-query-v1');

      send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
      });
      const verifyResp = await waitForId(5);
      assert.ok(!verifyResp.error, 'knolo_verify must succeed');
      const verifyText = (verifyResp.result?.content ?? [])
        .map((item) => item.text ?? '')
        .join('\n');
      const verifyBody = JSON.parse(verifyText);
      assert.equal(verifyBody.results?.[0]?.valid, true);
    });

    const blocker = path.join(tmpRoot, 'not-a-directory');
    await writeFile(blocker, 'blocked');
    const blockedConfigPath = path.join(tmpRoot, 'blocked-audit.json');
    const blockedConfig = structuredClone(baseConfig);
    blockedConfig.auditDir = path.join(blocker, 'audit');
    await writeFile(
      blockedConfigPath,
      `${JSON.stringify(blockedConfig, null, 2)}\n`
    );
    await runStdioSession(
      bin,
      blockedConfigPath,
      async ({ send, waitForId }) => {
        send({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'dspy-audit-check', version: '0.0.0' },
          },
        });
        await waitForId(1);
        send({ jsonrpc: '2.0', method: 'notifications/initialized' });
        send({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'knolo_search',
            arguments: { query: 'refunds', limit: 1 },
          },
        });
        const resp = await waitForId(2);
        const text = (resp.result?.content ?? [])
          .map((item) => item.text ?? '')
          .join('\n');
        assert.match(text, /AUDIT_UNAVAILABLE/);
      }
    );
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
