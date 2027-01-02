// Offline smoke test for examples/flowise/flow.json and mcp-server.json.
// Validates the Flowise Custom MCP stdio config and flow wiring, runs the
// workspace @knolo/mcp stdio server against the pinned examples/glama image,
// checks initialize, tools/list, knolo_status, knolo_verify, knolo_search +
// receipt creation, knolo_get, and confirms missing config, relative config,
// tampered digest, tampered image bytes, and unwritable auditDir all fail closed.
// Usage: node examples/flowise/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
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
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');

const EXPECTED_PACKAGE = '@knolo/mcp@0.2.7';
const EXPECTED_CONFIG_PLACEHOLDER = '/absolute/knolo-mcp.json';
const EXPECTED_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];
const GRAPH_TOOLS = [
  'knolo_cortex_verify',
  'knolo_kar_evaluate',
  'knolo_kar_verify',
];
const RECEIPT_DISCLAIMER =
  'A receipt is an integrity check; it does not mean a claim is proven.';

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainRecordSafe(value) {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function isPositiveSafeInt(value) {
  return (
    typeof value === 'number' &&
    !Object.is(value, -0) &&
    Number.isSafeInteger(value) &&
    value >= 1
  );
}

function extractToolPayload(response) {
  if (!isPlainRecordSafe(response)) {
    throw new Error('MCP response is not a plain object');
  }
  const result = response.result;
  if (!isPlainRecordSafe(result)) {
    throw new Error('MCP result is not a plain object');
  }
  if (isPlainRecordSafe(result.structuredContent)) {
    return result.structuredContent;
  }
  const content = isArraySafe(result.content) ? result.content : [];
  const joined = content
    .map((item) =>
      isPlainRecordSafe(item) && typeof item.text === 'string' ? item.text : ''
    )
    .join('\n')
    .trim();
  if (!joined) {
    throw new Error('MCP tool response contained no text payload');
  }
  return JSON.parse(joined);
}

function extractToolText(response) {
  if (!isPlainRecordSafe(response) || !isPlainRecordSafe(response.result)) {
    return '';
  }
  const content = isArraySafe(response.result.content)
    ? response.result.content
    : [];
  return content
    .map((item) =>
      isPlainRecordSafe(item) && typeof item.text === 'string' ? item.text : ''
    )
    .join('\n');
}

function startStdioSession(configPath) {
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
      if (!trimmed.startsWith('{')) continue;
      try {
        messages.push(JSON.parse(trimmed));
      } catch {
        // Ignore non-JSON log lines on stdout if any appear.
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  const send = (payload) => {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  };

  const waitForId = (id, timeoutMs = 30000) => {
    assert.ok(isPositiveSafeInt(id), 'JSON-RPC id must be a positive integer');
    assert.ok(
      isPositiveSafeInt(timeoutMs),
      'timeoutMs must be a positive integer'
    );
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg && msg.id === id);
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
  };

  const close = () => {
    try {
      child.stdin.end();
    } catch {
      // Ignore close errors if child already exited.
    }
    child.kill();
  };

  return { send, waitForId, close };
}

test('flowise flow.json and mcp-server.json pin @knolo/mcp@0.2.7 with no model secrets', async () => {
  const mcpServer = JSON.parse(
    await readFile(path.join(here, 'mcp-server.json'), 'utf8')
  );
  assert.ok(isPlainRecordSafe(mcpServer), 'mcp-server.json must be an object');
  assert.equal(mcpServer.command, 'npx', 'command must be npx');
  assert.ok(isArraySafe(mcpServer.args), 'args must be an array');
  assert.deepEqual(
    mcpServer.args,
    ['-y', EXPECTED_PACKAGE, '--config', EXPECTED_CONFIG_PLACEHOLDER],
    'mcp-server.json must pin @knolo/mcp@0.2.7 and an absolute config placeholder'
  );
  const flagIndex = mcpServer.args.indexOf('--config');
  assert.ok(
    flagIndex >= 0 && path.posix.isAbsolute(mcpServer.args[flagIndex + 1]),
    '--config argument must be an absolute path'
  );

  const flow = JSON.parse(await readFile(path.join(here, 'flow.json'), 'utf8'));
  assert.ok(isPlainRecordSafe(flow), 'flow.json must be an object');
  assert.ok(isArraySafe(flow.nodes), 'flow.json must define nodes');
  assert.ok(isArraySafe(flow.edges), 'flow.json must define edges');

  const mcpNode = flow.nodes.find((n) => n && n.id === 'customMCP_0');
  const agentNode = flow.nodes.find((n) => n && n.id === 'toolAgent_0');
  assert.ok(mcpNode, 'flow.json must include customMCP_0');
  assert.ok(agentNode, 'flow.json must include toolAgent_0');
  assert.equal(mcpNode.data?.name, 'customMCP');
  assert.equal(agentNode.data?.name, 'toolAgent');

  const embeddedConfigRaw = mcpNode.data?.inputs?.mcpServerConfig;
  assert.equal(
    typeof embeddedConfigRaw,
    'string',
    'customMCP_0.data.inputs.mcpServerConfig must be a JSON string'
  );
  const embeddedConfig = JSON.parse(embeddedConfigRaw);
  assert.deepEqual(
    embeddedConfig,
    mcpServer,
    'flow.json Custom MCP config must match mcp-server.json'
  );

  const actions = mcpNode.data?.inputs?.mcpActions;
  assert.ok(isArraySafe(actions), 'mcpActions must be an array');
  assert.deepEqual([...actions].sort(), EXPECTED_TOOLS);

  assert.equal(
    agentNode.data?.inputs?.model,
    '',
    'toolAgent_0 model must stay empty so the host configures it'
  );
  assert.equal(
    agentNode.data?.inputs?.credential,
    undefined,
    'toolAgent_0 must not embed credentials'
  );
  const sysMsg = agentNode.data?.inputs?.systemMessage ?? '';
  assert.ok(
    typeof sysMsg === 'string' && sysMsg.includes(RECEIPT_DISCLAIMER),
    'toolAgent_0 systemMessage must include the receipt integrity disclaimer'
  );

  const wire = flow.edges.find(
    (e) => e && e.source === 'customMCP_0' && e.target === 'toolAgent_0'
  );
  assert.ok(wire, 'flow.json must wire customMCP_0 to toolAgent_0');
});

test('flowise offline MCP smoke fails closed on missing, relative, and tampered inputs', async () => {
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-flowise-fail-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    // 1. Missing config fails closed.
    const missing = spawnSync(
      process.execPath,
      [mcpBin, '--config', path.join(tmpRoot, 'does-not-exist.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must exit non-zero');

    // 2. Relative config path fails closed.
    const relative = spawnSync(
      process.execPath,
      [mcpBin, '--config', './knolo-mcp.json'],
      { cwd: tmpRoot, encoding: 'utf8' }
    );
    assert.notEqual(relative.status, 0, 'relative config path must exit non-zero');

    // 3. Tampered sha256 pin in config fails closed with IMAGE_INVALID.
    const badPinPath = path.join(tmpRoot, 'knolo-mcp-bad-pin.json');
    const badPinConfig = {
      agentId: 'flowise',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: '0'.repeat(64),
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['flowise'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(badPinPath, `${JSON.stringify(badPinConfig, null, 2)}\n`);
    const badPin = spawnSync(
      process.execPath,
      [mcpBin, '--config', badPinPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(badPin.status, 0, 'tampered sha256 pin must exit non-zero');
    assert.match(
      `${badPin.stdout}\n${badPin.stderr}`,
      /IMAGE_INVALID|sha256|mismatch/i,
      'tampered pin failure must report IMAGE_INVALID'
    );

    // 4. Tampered image bytes on disk with original pin fails closed.
    const tamperedImagePath = path.join(tmpRoot, 'tampered.v5');
    await copyFile(path.join(demoDir, 'demo.v5'), tamperedImagePath);
    const bytes = await readFile(tamperedImagePath);
    const mutated = Buffer.from(bytes);
    mutated[mutated.length - 1] = mutated[mutated.length - 1] ^ 0x01;
    await writeFile(tamperedImagePath, mutated);

    const badBytesPath = path.join(tmpRoot, 'knolo-mcp-bad-bytes.json');
    const badBytesConfig = {
      agentId: 'flowise',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: tamperedImagePath,
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['flowise'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(badBytesPath, `${JSON.stringify(badBytesConfig, null, 2)}\n`);
    const badBytes = spawnSync(
      process.execPath,
      [mcpBin, '--config', badBytesPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(
      badBytes.status,
      0,
      'tampered image bytes must exit non-zero'
    );
    assert.match(
      `${badBytes.stdout}\n${badBytes.stderr}`,
      /IMAGE_INVALID|sha256|mismatch/i,
      'tampered bytes failure must report IMAGE_INVALID'
    );
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});

test('flowise offline MCP stdio session lists tools, searches, gets, verifies, and enforces auditDir', async () => {
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-flowise-live-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'flowise',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['flowise'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    const session = startStdioSession(configPath);
    let summary;
    try {
      session.send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'flowise-smoke', version: '0.0.0' },
        },
      });
      const initResp = await session.waitForId(1);
      assert.equal(initResp.result?.serverInfo?.name, 'knolo');

      session.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      session.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listResp = await session.waitForId(2);
      const listedTools = isArraySafe(listResp.result?.tools)
        ? listResp.result.tools
        : [];
      const toolNames = listedTools.map((t) => t.name).sort();
      assert.deepEqual(toolNames, EXPECTED_TOOLS);
      for (const graphTool of GRAPH_TOOLS) {
        assert.ok(
          !toolNames.includes(graphTool),
          `unexpected graph tool ${graphTool}`
        );
      }

      session.send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      const statusResp = await session.waitForId(3);
      assert.ok(!statusResp.error && !statusResp.result?.isError);
      const statusBody = extractToolPayload(statusResp);
      assert.ok(
        isArraySafe(statusBody.mounts) && statusBody.mounts.length === 1
      );
      assert.equal(statusBody.mounts[0].imageId, 'glama-demo');
      assert.equal(statusBody.mounts[0].stateRoot, pins.stateRoot);

      session.send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
      });
      const verifyResp = await session.waitForId(4);
      assert.ok(!verifyResp.error && !verifyResp.result?.isError);
      const verifyBody = extractToolPayload(verifyResp);
      assert.ok(
        isArraySafe(verifyBody.results) && verifyBody.results.length === 1
      );
      assert.equal(verifyBody.results[0].valid, true);
      assert.equal(verifyBody.results[0].stateRoot, pins.stateRoot);

      session.send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: {
            imageIds: ['glama-demo'],
            query: 'enterprise refunds',
            limit: 3,
          },
        },
      });
      const searchResp = await session.waitForId(5);
      assert.ok(!searchResp.error && !searchResp.result?.isError);
      const searchBody = extractToolPayload(searchResp);
      assert.ok(isArraySafe(searchBody.hits) && searchBody.hits.length === 1);
      const hit = searchBody.hits[0];
      assert.match(
        String(hit.excerpt ?? ''),
        /Annual enterprise refunds/,
        'search must return the refunds excerpt'
      );
      assert.equal(hit.stateRoot, pins.stateRoot);
      assert.equal(typeof hit.objectId, 'string');
      assert.ok(hit.objectId.length > 0);
      assert.ok(
        isArraySafe(searchBody.receipts) && searchBody.receipts.length >= 1
      );
      const receiptId = searchBody.receipts[0].receiptId;
      assert.match(String(receiptId), /^qr_[a-f0-9]{24}$/);

      const receiptFile = path.join(auditDir, `${receiptId}.json`);
      const receiptJson = JSON.parse(await readFile(receiptFile, 'utf8'));
      assert.equal(receiptJson.version, 'openclaw-knolo-query-v1');

      session.send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: 'glama-demo',
            objectId: hit.objectId,
            stateRoot: hit.stateRoot,
          },
        },
      });
      const getResp = await session.waitForId(6);
      assert.ok(!getResp.error && !getResp.result?.isError);
      const getBody = extractToolPayload(getResp);
      assert.match(
        String(getBody.text ?? getBody.content ?? ''),
        /Annual enterprise refunds are available within 30 days\./,
        'knolo_get must return authorized object content'
      );

      summary = {
        ok: true,
        host: 'flowise',
        tools: toolNames,
        objectId: hit.objectId,
        receiptId,
        verified: true,
        missingConfigFailedClosed: true,
        relativeConfigFailedClosed: true,
        tamperedDigestFailedClosed: true,
        tamperedBytesFailedClosed: true,
        auditUnavailableFailedClosed: false,
        modelCalled: false,
      };
    } finally {
      session.close();
    }

    // Unwritable auditDir must return AUDIT_UNAVAILABLE and no hits.
    const blockerPath = path.join(tmpRoot, 'not-a-directory');
    await writeFile(blockerPath, 'blocked\n');
    const blockedConfigPath = path.join(tmpRoot, 'knolo-mcp-blocked.json');
    const blockedConfig = {
      ...config,
      auditDir: path.join(blockerPath, 'audit'),
    };
    await writeFile(
      blockedConfigPath,
      `${JSON.stringify(blockedConfig, null, 2)}\n`
    );

    const blockedSession = startStdioSession(blockedConfigPath);
    try {
      blockedSession.send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'flowise-smoke-blocked', version: '0.0.0' },
        },
      });
      await blockedSession.waitForId(1);
      blockedSession.send({
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      });
      blockedSession.send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { query: 'enterprise refunds', limit: 2 },
        },
      });
      const blockedResp = await blockedSession.waitForId(2);
      const blockedText = extractToolText(blockedResp);
      assert.match(
        blockedText,
        /AUDIT_UNAVAILABLE/,
        'unwritable auditDir must return AUDIT_UNAVAILABLE'
      );
      assert.ok(
        !blockedText.includes('Annual enterprise refunds'),
        'unwritable auditDir must return no hits'
      );
      summary.auditUnavailableFailedClosed = true;
    } finally {
      blockedSession.close();
    }

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
