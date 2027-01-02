// Offline smoke test for examples/ragflow.
// Validates mcp-server.json and ragflow-import.json, confirms fail-closed
// startup on missing config, relative --config path, tampered sha256 pin, and
// tampered image bytes, and drives the workspace @knolo/mcp stdio server
// against examples/glama/demo.v5 for initialize, tools/list, knolo_status,
// knolo_verify, knolo_search, knolo_get citation retrieval, and qr_ receipt
// verification on disk.
// Usage: node examples/ragflow/smoke.mjs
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
  assert.ok(isPlainRecord(result), 'MCP tool response must contain result');
  assert.notEqual(
    safeOwn(result, 'isError'),
    true,
    `MCP tool returned isError: ${JSON.stringify(result)}`
  );
  const structured = safeOwn(result, 'structuredContent');
  if (isPlainRecord(structured)) {
    return structured;
  }
  const content = safeOwn(result, 'content');
  assert.ok(
    safeIsArray(content) && content.length > 0,
    'result.content missing'
  );
  const first = content[0];
  const text = isPlainRecord(first) ? safeOwn(first, 'text') : undefined;
  assert.equal(
    typeof text,
    'string',
    'result.content[0].text must be a string'
  );
  return JSON.parse(text);
}

test('ragflow config files pin @knolo/mcp@0.2.7 and enforce loopback import', async () => {
  const stdioConfig = JSON.parse(
    await readUtf8Strict(path.join(here, 'mcp-server.json'))
  );
  const stdioServers = safeOwn(stdioConfig, 'mcpServers');
  const server = safeOwn(stdioServers, 'knolo');
  assert.ok(
    isPlainRecord(server),
    'mcp-server.json must define mcpServers.knolo'
  );
  assert.equal(safeOwn(server, 'command'), 'npx', 'command must be npx');
  const args = safeOwn(server, 'args');
  assert.ok(
    safeIsArray(args) &&
      args.includes('-y') &&
      args.includes('@knolo/mcp@0.2.7'),
    'args must pin @knolo/mcp@0.2.7'
  );
  const configFlag = args.indexOf('--config');
  const sampleConfigPath = configFlag >= 0 ? args[configFlag + 1] : undefined;
  assert.ok(
    typeof sampleConfigPath === 'string' &&
      path.posix.isAbsolute(sampleConfigPath),
    'RAGFlow --config path must be an absolute POSIX path'
  );

  const importConfig = JSON.parse(
    await readUtf8Strict(path.join(here, 'ragflow-import.json'))
  );
  const importServers = safeOwn(importConfig, 'mcpServers');
  const imported = safeOwn(importServers, 'knolo');
  assert.ok(
    isPlainRecord(imported),
    'ragflow-import.json must define mcpServers.knolo'
  );
  assert.equal(
    safeOwn(imported, 'type'),
    'streamable-http',
    'RAGFlow import must use streamable-http transport'
  );
  const urlText = safeOwn(imported, 'url');
  assert.equal(typeof urlText, 'string', 'RAGFlow import url must be a string');
  const parsedUrl = new URL(urlText);
  assert.equal(parsedUrl.protocol, 'http:', 'local bridge URL must use http:');
  assert.equal(
    parsedUrl.hostname,
    '127.0.0.1',
    'RAGFlow bridge URL must bind strictly to 127.0.0.1 loopback'
  );
  assert.equal(
    parsedUrl.pathname,
    '/mcp',
    'RAGFlow bridge URL must end in /mcp'
  );
  const headers = safeOwn(imported, 'headers');
  const auth = safeOwn(headers, 'Authorization');
  assert.ok(
    typeof auth === 'string' && auth.startsWith('Bearer ') && auth.length > 10,
    'RAGFlow import must include a Bearer Authorization header placeholder'
  );
});

test('ragflow smoke verifies fail-closed startup and offline stdio search/cite', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readUtf8Strict(path.join(demoDir, 'pins.json'))
  );
  const pinnedSha256 = safeOwn(pins, 'sha256');
  const pinnedStateRoot = safeOwn(pins, 'stateRoot');
  assert.equal(typeof pinnedSha256, 'string', 'pins.json must include sha256');
  assert.equal(
    typeof pinnedStateRoot,
    'string',
    'pins.json must include stateRoot'
  );

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-ragflow-smoke-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const buildConfig = (mountOverrides) => ({
      agentId: 'ragflow',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pinnedSha256,
          stateRoot: pinnedStateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['ragflow'],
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

    // 1. Missing config must fail closed.
    const missing = spawnSync(
      process.execPath,
      [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must exit non-zero');
    assert.match(
      missing.stderr,
      /IMAGE_UNAVAILABLE/,
      'missing config must report IMAGE_UNAVAILABLE'
    );

    // 2. Relative --config path must fail closed.
    const relative = spawnSync(
      process.execPath,
      [bin, '--config', 'relative-knolo-mcp.json'],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(relative.status, 0, 'relative config must exit non-zero');
    assert.match(
      relative.stderr,
      /QUERY_INVALID/,
      'relative config must report QUERY_INVALID'
    );

    // 3. Tampered sha256 digest pin in config must fail closed before serving.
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
    assert.notEqual(badPin.status, 0, 'tampered sha256 pin must fail closed');
    assert.match(
      badPin.stderr,
      /IMAGE_INVALID/,
      'tampered sha256 pin must report IMAGE_INVALID'
    );

    // 4. Tampered Knowledge Image bytes on disk must fail closed before serving.
    const tamperedImagePath = path.join(tmpRoot, 'tampered-demo.v5');
    await copyFile(path.join(demoDir, 'demo.v5'), tamperedImagePath);
    const imageBytes = await readFile(tamperedImagePath);
    imageBytes[imageBytes.length - 1] ^= 0xff;
    await writeFile(tamperedImagePath, imageBytes);
    const badBytesPath = path.join(tmpRoot, 'tampered-bytes.json');
    await writeFile(
      badBytesPath,
      `${JSON.stringify(buildConfig({ path: tamperedImagePath }), null, 2)}\n`
    );
    const badBytes = spawnSync(
      process.execPath,
      [bin, '--config', badBytesPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(
      badBytes.status,
      0,
      'tampered image bytes must fail closed'
    );
    assert.match(
      badBytes.stderr,
      /IMAGE_INVALID/,
      'tampered image bytes must report IMAGE_INVALID'
    );

    // 5. Real offline MCP stdio session: status, verify, search, cite (get), receipt.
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
          const found = messages.find((msg) => safeOwn(msg, 'id') === id);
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
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'ragflow-smoke', version: '0.0.0' },
        },
      });
      const initResp = await waitForId(1);
      assert.equal(
        safeOwn(safeOwn(safeOwn(initResp, 'result'), 'serverInfo'), 'name'),
        'knolo'
      );

      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listResp = await waitForId(2);
      const rawTools = safeOwn(safeOwn(listResp, 'result'), 'tools');
      assert.ok(safeIsArray(rawTools), 'tools/list must return tools array');
      const toolNames = rawTools
        .map((item) => (isPlainRecord(item) ? safeOwn(item, 'name') : ''))
        .sort();
      assert.deepEqual(
        toolNames,
        ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify'],
        'mount without kar block must expose the 4 baseline tools'
      );

      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      const statusPayload = extractToolPayload(await waitForId(3));
      const mounts = safeOwn(statusPayload, 'mounts');
      assert.ok(
        safeIsArray(mounts) &&
          mounts.some(
            (m) =>
              isPlainRecord(m) &&
              safeOwn(m, 'imageId') === 'glama-demo' &&
              safeOwn(m, 'stateRoot') === pinnedStateRoot
          ),
        'knolo_status must list mounted glama-demo image at pinned stateRoot'
      );

      send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
      });
      const verifyPayload = extractToolPayload(await waitForId(4));
      const verifyResults = safeOwn(verifyPayload, 'results');
      assert.ok(
        safeIsArray(verifyResults) &&
          verifyResults.length === 1 &&
          safeOwn(verifyResults[0], 'valid') === true &&
          safeOwn(verifyResults[0], 'byteSha256') === pinnedSha256 &&
          safeOwn(verifyResults[0], 'stateRoot') === pinnedStateRoot,
        'knolo_verify must confirm valid pin and stateRoot'
      );

      send({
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
      const searchPayload = extractToolPayload(await waitForId(5));
      const hits = safeOwn(searchPayload, 'hits');
      assert.ok(
        safeIsArray(hits) && hits.length >= 1,
        'knolo_search must return at least one hit for enterprise refunds'
      );
      const topHit = hits[0];
      assert.ok(isPlainRecord(topHit), 'top hit must be a plain record');
      const hitImageId = safeOwn(topHit, 'imageId');
      const hitObjectId = safeOwn(topHit, 'objectId');
      const hitStateRoot = safeOwn(topHit, 'stateRoot');
      const hitReceiptId = safeOwn(topHit, 'receiptId');
      const hitExcerpt = safeOwn(topHit, 'excerpt');
      assert.equal(hitImageId, 'glama-demo');
      assert.equal(typeof hitObjectId, 'string');
      assert.equal(hitStateRoot, pinnedStateRoot);
      assert.match(String(hitReceiptId), /^qr_[a-f0-9]{24}$/);
      assert.match(String(hitExcerpt), /Annual enterprise refunds/);

      // Cite step: retrieve the exact evidence object returned by knolo_search.
      send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: hitImageId,
            objectId: hitObjectId,
            stateRoot: hitStateRoot,
          },
        },
      });
      const getPayload = extractToolPayload(await waitForId(6));
      assert.equal(safeOwn(getPayload, 'imageId'), 'glama-demo');
      assert.equal(safeOwn(getPayload, 'objectId'), hitObjectId);
      assert.equal(safeOwn(getPayload, 'stateRoot'), pinnedStateRoot);
      assert.match(
        String(safeOwn(getPayload, 'content')),
        /Annual enterprise refunds are available within 30 days./,
        'knolo_get must return the cited evidence text'
      );

      // Verify persisted query receipt on disk.
      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}.json$/.test(name)
      );
      assert.ok(
        auditFiles.includes(`${hitReceiptId}.json`),
        'auditDir must contain the returned qr_ receipt file'
      );
      const receipt = JSON.parse(
        await readUtf8Strict(path.join(auditDir, `${hitReceiptId}.json`))
      );
      assert.equal(safeOwn(receipt, 'version'), 'openclaw-knolo-query-v1');
      assert.equal(safeOwn(receipt, 'receiptId'), hitReceiptId);
      assert.equal(safeOwn(receipt, 'imageId'), 'glama-demo');
      assert.equal(safeOwn(receipt, 'byteSha256'), pinnedSha256);
      assert.equal(safeOwn(receipt, 'stateRoot'), pinnedStateRoot);
      assert.match(
        String(safeOwn(receipt, 'recordDigest')),
        /^sha256-[a-f0-9]{64}$/
      );

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'ragflow',
            tools: toolNames,
            citedObjectId: hitObjectId,
            receiptId: hitReceiptId,
            receiptsWritten: auditFiles.length,
            failClosedChecks: {
              missingConfig: true,
              relativeConfig: true,
              tamperedPin: true,
              tamperedImageBytes: true,
            },
          },
          null,
          2
        )
      );
    } finally {
      child.stdin.end();
      child.kill();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
