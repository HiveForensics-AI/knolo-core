// Offline smoke test for examples/openai-codex-sdk.
// Validates mcp-config.json, codex-config.toml, and codex-thread.ts, confirms
// fail-closed checks (missing config, relative --config, tampered sha256 pin,
// tampered image bytes, and unwritable auditDir AUDIT_UNAVAILABLE), and drives
// workspace @knolo/mcp over stdio against examples/glama/demo.v5.
// Usage: node examples/openai-codex-sdk/smoke.mjs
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

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value) {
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

function safeOwn(record, key) {
  try {
    if (!isPlainRecord(record)) return undefined;
    return Object.prototype.hasOwnProperty.call(record, key)
      ? record[key]
      : undefined;
  } catch {
    return undefined;
  }
}

async function readUtf8Strict(filePath) {
  const raw = await readFile(filePath);
  return utf8Decoder.decode(raw);
}

function extractToolPayload(response) {
  const result = safeOwn(response, 'result');
  assert.ok(isPlainRecord(result));
  assert.notEqual(
    safeOwn(result, 'isError'),
    true,
    `MCP tool returned isError: ${JSON.stringify(result)}`
  );
  const structured = safeOwn(result, 'structuredContent');
  if (isPlainRecord(structured)) return structured;
  const content = safeOwn(result, 'content');
  assert.ok(safeIsArray(content) && content.length > 0);
  const text = isPlainRecord(content[0])
    ? safeOwn(content[0], 'text')
    : undefined;
  assert.equal(typeof text, 'string');
  return JSON.parse(text);
}

function startMcpSession(bin, configPath, cwd) {
  const child = spawn(process.execPath, [bin, '--config', configPath], {
    cwd,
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
      if (trimmed.startsWith('{')) messages.push(JSON.parse(trimmed));
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });
  const send = (payload) => child.stdin.write(`${JSON.stringify(payload)}\n`);
  const waitForId = (id, timeoutMs = 30000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => safeOwn(msg, 'id') === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(`Timed out waiting for id=${id}. stderr=${stderrBuf}`)
          );
        }
      }, 20);
    });
  const close = () => {
    child.stdin.end();
    child.kill();
  };
  return { send, waitForId, close };
}

test('openai-codex-sdk JSON, TOML, and TS snippet pin @knolo/mcp@0.2.7', async () => {
  const config = JSON.parse(
    await readUtf8Strict(path.join(here, 'mcp-config.json'))
  );
  const server = safeOwn(safeOwn(config, 'mcpServers'), 'knolo');
  assert.ok(isPlainRecord(server));
  assert.equal(safeOwn(server, 'command'), 'npx');
  const args = safeOwn(server, 'args');
  assert.ok(
    safeIsArray(args) &&
      args.includes('-y') &&
      args.includes('@knolo/mcp@0.2.7')
  );
  const configFlag = args.indexOf('--config');
  const samplePath = configFlag >= 0 ? args[configFlag + 1] : undefined;
  assert.ok(
    typeof samplePath === 'string' && path.posix.isAbsolute(samplePath)
  );

  const toml = await readUtf8Strict(path.join(here, 'codex-config.toml'));
  for (const marker of [
    '[mcp_servers.knolo]',
    'command = "npx"',
    '"@knolo/mcp@0.2.7"',
    '"/absolute/knolo-mcp.json"',
    'enabled = true',
  ]) {
    assert.ok(
      toml.includes(marker),
      `codex-config.toml must include ${marker}`
    );
  }

  const tsSrc = await readUtf8Strict(path.join(here, 'codex-thread.ts'));
  for (const marker of [
    '@openai/codex-sdk',
    '@knolo/mcp@0.2.7',
    'new Codex()',
    'startThread',
    'KNOLO_MCP_CONFIG',
    'path.isAbsolute',
  ]) {
    assert.ok(tsSrc.includes(marker), `codex-thread.ts must include ${marker}`);
  }
});

test('openai-codex-sdk smoke verifies fail-closed checks, AUDIT_UNAVAILABLE, and stdio search/cite', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readUtf8Strict(path.join(demoDir, 'pins.json'))
  );
  const pinnedSha256 = safeOwn(pins, 'sha256');
  const pinnedStateRoot = safeOwn(pins, 'stateRoot');

  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-codex-sdk-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const buildConfig = (mountOverrides, topOverrides = {}) => ({
      agentId: 'openai-codex-sdk',
      auditDir,
      ...topOverrides,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pinnedSha256,
          stateRoot: pinnedStateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['openai-codex-sdk'],
          principal: 'mcp:reader',
          ...mountOverrides,
        },
      ],
    });

    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    await writeFile(
      configPath,
      `${JSON.stringify(buildConfig({}), null, 2)}\n`
    );

    // 1. Missing config fails closed.
    const missing = spawnSync(
      process.execPath,
      [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /IMAGE_UNAVAILABLE/);

    // 2. Relative --config fails closed.
    const relative = spawnSync(
      process.execPath,
      [bin, '--config', 'relative-knolo-mcp.json'],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(relative.status, 0);
    assert.match(relative.stderr, /QUERY_INVALID/);

    // 3. Tampered sha256 pin fails closed.
    const tamperedSha256 =
      (pinnedSha256[0] === '0' ? '1' : '0') + pinnedSha256.slice(1);
    const badPinPath = path.join(tmpRoot, 'tampered-pin.json');
    await writeFile(
      badPinPath,
      `${JSON.stringify(buildConfig({ sha256: tamperedSha256 }), null, 2)}\n`
    );
    const badPin = spawnSync(process.execPath, [bin, '--config', badPinPath], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    assert.notEqual(badPin.status, 0);
    assert.match(badPin.stderr, /IMAGE_INVALID/);

    // 4. Tampered image bytes fail closed.
    const tamperedImg = path.join(tmpRoot, 'tampered-demo.v5');
    await copyFile(path.join(demoDir, 'demo.v5'), tamperedImg);
    const imgBytes = await readFile(tamperedImg);
    imgBytes[imgBytes.length - 1] ^= 0xff;
    await writeFile(tamperedImg, imgBytes);
    const badBytesPath = path.join(tmpRoot, 'tampered-bytes.json');
    await writeFile(
      badBytesPath,
      `${JSON.stringify(buildConfig({ path: tamperedImg }), null, 2)}\n`
    );
    const badBytes = spawnSync(
      process.execPath,
      [bin, '--config', badBytesPath],
      {
        cwd: repoRoot,
        encoding: 'utf8',
      }
    );
    assert.notEqual(badBytes.status, 0);
    assert.match(badBytes.stderr, /IMAGE_INVALID/);

    // 5. Unwritable auditDir returns AUDIT_UNAVAILABLE and zero hits.
    const unwritableAuditPath = path.join(tmpRoot, 'audit-is-a-file');
    await writeFile(unwritableAuditPath, 'occupied-by-file\n');
    const badAuditPath = path.join(tmpRoot, 'unwritable-audit.json');
    await writeFile(
      badAuditPath,
      `${JSON.stringify(buildConfig({}, { auditDir: unwritableAuditPath }), null, 2)}\n`
    );
    const auditSession = startMcpSession(bin, badAuditPath, repoRoot);
    try {
      auditSession.send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'codex-sdk-audit-check', version: '0.0.0' },
        },
      });
      await auditSession.waitForId(1);
      auditSession.send({
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      });
      auditSession.send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { query: 'enterprise refunds', limit: 3 },
        },
      });
      const auditResp = await auditSession.waitForId(2);
      const auditResult = safeOwn(auditResp, 'result');
      assert.equal(safeOwn(auditResult, 'isError'), true);
      const auditText = String(
        safeOwn(safeOwn(auditResult, 'content')?.[0], 'text')
      );
      assert.match(auditText, /AUDIT_UNAVAILABLE/);
      assert.doesNotMatch(auditText, /Annual enterprise refunds/);
    } finally {
      auditSession.close();
    }

    // 6. Real offline stdio session: status, verify, search, cite (get), receipt.
    const session = startMcpSession(bin, configPath, repoRoot);
    try {
      session.send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'codex-sdk-smoke', version: '0.0.0' },
        },
      });
      const initResp = await session.waitForId(1);
      assert.equal(
        safeOwn(safeOwn(safeOwn(initResp, 'result'), 'serverInfo'), 'name'),
        'knolo'
      );

      session.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      session.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listResp = await session.waitForId(2);
      const toolNames = safeOwn(safeOwn(listResp, 'result'), 'tools')
        .map((item) => safeOwn(item, 'name'))
        .sort();
      assert.deepEqual(toolNames, [
        'knolo_get',
        'knolo_search',
        'knolo_status',
        'knolo_verify',
      ]);

      session.send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      const statusPayload = extractToolPayload(await session.waitForId(3));
      assert.ok(
        safeOwn(statusPayload, 'mounts').some(
          (m) =>
            safeOwn(m, 'imageId') === 'glama-demo' &&
            safeOwn(m, 'stateRoot') === pinnedStateRoot
        )
      );

      session.send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
      });
      const verifyPayload = extractToolPayload(await session.waitForId(4));
      assert.equal(
        safeOwn(safeOwn(verifyPayload, 'results')[0], 'valid'),
        true
      );

      session.send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: {
            query: 'enterprise refunds',
            imageIds: ['glama-demo'],
            limit: 3,
          },
        },
      });
      const searchPayload = extractToolPayload(await session.waitForId(5));
      const topHit = safeOwn(searchPayload, 'hits')[0];
      const hitObjectId = safeOwn(topHit, 'objectId');
      const hitReceiptId = safeOwn(topHit, 'receiptId');
      assert.match(String(hitReceiptId), /^qr_[a-f0-9]{24}$/);

      session.send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: 'glama-demo',
            objectId: hitObjectId,
            stateRoot: pinnedStateRoot,
          },
        },
      });
      const getPayload = extractToolPayload(await session.waitForId(6));
      assert.match(
        String(safeOwn(getPayload, 'content')),
        /Annual enterprise refunds are available within 30 days./
      );

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}.json$/.test(name)
      );
      assert.ok(auditFiles.includes(`${hitReceiptId}.json`));
      const receipt = JSON.parse(
        await readUtf8Strict(path.join(auditDir, `${hitReceiptId}.json`))
      );
      assert.equal(safeOwn(receipt, 'version'), 'openclaw-knolo-query-v1');
      assert.equal(safeOwn(receipt, 'byteSha256'), pinnedSha256);

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'openai-codex-sdk',
            tools: toolNames,
            citedObjectId: hitObjectId,
            receiptId: hitReceiptId,
            receiptsWritten: auditFiles.length,
            failClosedChecks: {
              missingConfig: true,
              relativeConfig: true,
              tamperedPin: true,
              tamperedImageBytes: true,
              unwritableAuditDir: true,
            },
          },
          null,
          2
        )
      );
    } finally {
      session.close();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
