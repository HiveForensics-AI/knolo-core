// Offline smoke test for examples/crush/crush.json.
// Validates the Charm Crush MCP stdio config schema, verifies fail-closed
// rejection on a missing config path and on a tampered SHA-256 pin, mounts
// examples/glama/demo.v5 over stdio JSON-RPC, and exercises initialize,
// tools/list, knolo_status, knolo_verify, knolo_search (+ receipt file), and
// knolo_get.
// Usage: node examples/crush/smoke.mjs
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
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

const example = JSON.parse(
  await readFile(path.join(here, 'crush.json'), 'utf8')
);
const server = example?.mcp?.knolo;
assert.ok(server, 'crush.json must define mcp.knolo');
assert.equal(server.type, 'stdio', 'Crush example must use stdio transport');
assert.equal(server.command, 'npx', 'Crush example must start npx');
assert.ok(
  Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.5'),
  'Crush example must pin @knolo/mcp@0.2.5'
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'Crush --config path must be absolute'
);

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

function startMcpSession(configPath) {
  const child = spawn(process.execPath, [bin, '--config', configPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '';
  let stderrBuf = '';
  let exited = false;
  let exitCode = null;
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
  child.on('exit', (code) => {
    exited = true;
    exitCode = code;
  });

  const send = (payload) => {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  };
  const waitForId = (id, timeoutMs = 15000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (exited) {
          clearInterval(timer);
          reject(
            new Error(
              `MCP server exited early (code=${exitCode}) while waiting for id=${id}. stderr=${stderrBuf}`
            )
          );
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

  const close = () => {
    try {
      child.stdin.end();
    } catch {
      // Ignore already-closed stdin.
    }
    child.kill();
  };

  return { send, waitForId, close };
}

function responseText(resp) {
  return (resp.result?.content ?? []).map((item) => item.text ?? '').join('\n');
}

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-crush-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });

  // 1. Fail-closed check: missing config must exit non-zero before serving.
  const missing = spawnSync(
    process.execPath,
    [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  // 2. Fail-closed check: tampered SHA-256 pin must fail closed on startup or tool call.
  const flippedHex = pins.sha256.startsWith('0') ? '1' : '0';
  const tamperedSha = `${flippedHex}${pins.sha256.slice(1)}`;
  const tamperedAuditDir = path.join(tmpRoot, 'tampered-audit');
  await mkdir(tamperedAuditDir, { recursive: true });
  const tamperedConfigPath = path.join(tmpRoot, 'tampered-knolo-mcp.json');
  await writeFile(
    tamperedConfigPath,
    `${JSON.stringify(
      {
        agentId: 'crush',
        auditDir: tamperedAuditDir,
        mounts: [
          {
            id: 'glama-demo',
            path: path.join(demoDir, 'demo.v5'),
            sha256: tamperedSha,
            stateRoot: pins.stateRoot,
            policyPath: path.join(demoDir, 'policy.json'),
            agents: ['crush'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  let tamperedPinFailedClosed = false;
  const tamperedSession = startMcpSession(tamperedConfigPath);
  try {
    tamperedSession.send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'crush-smoke-tampered', version: '0.0.0' },
      },
    });
    await tamperedSession.waitForId(1);
    tamperedSession.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    tamperedSession.send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageIds: ['glama-demo'], query: 'refunds', limit: 3 },
      },
    });
    const tamperedResp = await tamperedSession.waitForId(2);
    const tamperedText = responseText(tamperedResp);
    assert.ok(
      tamperedResp.error ||
        tamperedResp.result?.isError === true ||
        /PIN_MISMATCH|INTEGRITY|mismatch/i.test(tamperedText),
      `tampered pin must fail closed; got ${JSON.stringify(tamperedResp)}`
    );
    const tamperedAuditFiles = (await readdir(tamperedAuditDir)).filter(
      (name) => /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.equal(
      tamperedAuditFiles.length,
      0,
      'tampered pin must not write search receipts'
    );
    tamperedPinFailedClosed = true;
  } catch (error) {
    if (String(error).includes('exited early')) {
      tamperedPinFailedClosed = true;
    } else {
      throw error;
    }
  } finally {
    tamperedSession.close();
  }
  assert.equal(
    tamperedPinFailedClosed,
    true,
    'tampered pin must fail closed'
  );

  // 3. Valid pinned mount: exercise initialize, tools/list, status, verify, search, get.
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'crush',
        auditDir,
        mounts: [
          {
            id: 'glama-demo',
            path: path.join(demoDir, 'demo.v5'),
            sha256: pins.sha256,
            stateRoot: pins.stateRoot,
            policyPath: path.join(demoDir, 'policy.json'),
            agents: ['crush'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const session = startMcpSession(configPath);
  try {
    session.send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'crush-smoke', version: '0.0.0' },
      },
    });
    const initResp = await session.waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    session.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    session.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await session.waitForId(2);
    const toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
    for (const name of [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]) {
      assert.ok(toolNames.includes(name), `missing tool ${name}`);
    }

    session.send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    });
    const statusResp = await session.waitForId(3);
    assert.ok(!statusResp.error, 'knolo_status should succeed');
    assert.notEqual(statusResp.result?.isError, true);

    session.send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'knolo_verify',
        arguments: { imageId: 'glama-demo' },
      },
    });
    const verifyResp = await session.waitForId(4);
    assert.ok(!verifyResp.error, 'knolo_verify should succeed');
    assert.notEqual(verifyResp.result?.isError, true);
    const verifyParsed = JSON.parse(responseText(verifyResp));
    const verifiedEntry = verifyParsed.results?.find(
      (entry) => entry.imageId === 'glama-demo'
    );
    assert.equal(
      verifiedEntry?.valid,
      true,
      `knolo_verify must report valid=true for glama-demo; got ${JSON.stringify(verifyParsed)}`
    );
    assert.equal(verifiedEntry.byteSha256, pins.sha256);
    assert.equal(verifiedEntry.stateRoot, pins.stateRoot);

    session.send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageIds: ['glama-demo'], query: 'refunds', limit: 3 },
      },
    });
    const searchResp = await session.waitForId(5);
    assert.ok(!searchResp.error, 'knolo_search should succeed');
    assert.notEqual(searchResp.result?.isError, true);
    const searchText = responseText(searchResp);
    assert.match(
      searchText,
      /qr_[a-f0-9]{24}/,
      'search must return a qr_ receipt'
    );
    const searchParsed = JSON.parse(searchText);
    const hits = searchParsed.hits ?? searchParsed.results ?? [];
    const firstHit = hits[0];
    assert.ok(
      firstHit?.objectId && firstHit?.stateRoot,
      `knolo_search must return at least one hit with objectId and stateRoot; got ${searchText}`
    );

    session.send({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: firstHit.imageId ?? 'glama-demo',
          objectId: firstHit.objectId,
          stateRoot: firstHit.stateRoot,
        },
      },
    });
    const getResp = await session.waitForId(6);
    assert.ok(!getResp.error, 'knolo_get should succeed');
    assert.notEqual(getResp.result?.isError, true);
    const getText = responseText(getResp);
    assert.match(
      getText,
      /30 days/,
      'knolo_get must return the verified refund excerpt'
    );

    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.ok(
      auditFiles.length >= 1,
      'auditDir must contain a qr_ receipt file'
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'crush',
          tools: toolNames,
          verified: verifiedEntry.valid,
          fetchedObjectId: firstHit.objectId,
          receiptsWritten: auditFiles.length,
          missingConfigFailedClosed: true,
          tamperedPinFailedClosed,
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
