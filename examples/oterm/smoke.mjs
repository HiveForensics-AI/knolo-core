// Offline smoke test for examples/oterm/config.json.
// Validates the oterm config.json mcpServers shape and host constraints
// (server key regex, <= 64-char {server}_{tool} qualified names, stripped
// stdio environment), runs the workspace @knolo/mcp stdio server against the
// pinned examples/glama image, exercises initialize, tools/list, knolo_status,
// knolo_verify, knolo_search + receipt creation, and knolo_get, and confirms
// fail-closed behavior for missing config, tampered sha256 pin, and unwritable
// auditDir.
// Usage: node examples/oterm/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmod,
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

// 1. Validate examples/oterm/config.json against oterm's documented schema.
const example = JSON.parse(
  await readFile(path.join(here, 'config.json'), 'utf8')
);
assert.ok(
  example &&
    typeof example.mcpServers === 'object' &&
    example.mcpServers !== null,
  'config.json must define mcpServers'
);
const serverKeys = Object.keys(example.mcpServers);
assert.deepEqual(
  serverKeys,
  ['knolo'],
  'config.json must define mcpServers.knolo'
);
const serverName = serverKeys[0];
assert.match(
  serverName,
  /^[A-Za-z0-9_-]+$/,
  'oterm server name may only contain letters, digits, underscores, and hyphens'
);
const server = example.mcpServers[serverName];
assert.equal(server.command, 'npx', 'oterm example must start npx');
assert.ok(
  Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.6'),
  'oterm example must pin @knolo/mcp@0.2.6'
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'oterm --config path must be absolute'
);
assert.equal(
  'auth' in server,
  false,
  'oterm config must not use deprecated auth block'
);
assert.equal(
  'url' in server,
  false,
  'Knolo MCP is stdio-only and must not set a remote url'
);

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

// Build an oterm-like minimal stdio environment (no API keys or extra secrets).
const otermMinimalEnv = {};
for (const key of [
  'HOME',
  'LOGNAME',
  'PATH',
  'SHELL',
  'TERM',
  'USER',
  'APPDATA',
  'HOMEDRIVE',
  'HOMEPATH',
  'LOCALAPPDATA',
  'PATHEXT',
  'SYSTEMDRIVE',
  'SYSTEMROOT',
  'TEMP',
  'USERNAME',
  'USERPROFILE',
]) {
  if (process.env[key] !== undefined) {
    otermMinimalEnv[key] = process.env[key];
  }
}

function startMcpServer(configPath) {
  const child = spawn(process.execPath, [bin, '--config', configPath], {
    cwd: repoRoot,
    env: otermMinimalEnv,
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

  return { child, send, waitForId, getStderr: () => stderrBuf };
}

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-oterm-smoke-'));
let readonlyAuditDir = null;
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'oterm',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['oterm'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  // 2. Fail-closed check: missing config must exit non-zero before serving.
  const missing = spawnSync(
    process.execPath,
    [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, env: otermMinimalEnv, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  // 3. Fail-closed check: tampered sha256 pin must exit non-zero before serving.
  const badPinConfigPath = path.join(tmpRoot, 'bad-pin-knolo-mcp.json');
  const badPinConfig = {
    ...config,
    mounts: [
      {
        ...config.mounts[0],
        sha256: '0'.repeat(64),
      },
    ],
  };
  await writeFile(
    badPinConfigPath,
    `${JSON.stringify(badPinConfig, null, 2)}\n`
  );
  const badPin = spawnSync(
    process.execPath,
    [bin, '--config', badPinConfigPath],
    { cwd: repoRoot, env: otermMinimalEnv, encoding: 'utf8' }
  );
  assert.notEqual(badPin.status, 0, 'mismatched sha256 pin must fail closed');

  // 4. Drive the local workspace MCP server over stdio with minimal oterm env.
  const session = startMcpServer(configPath);
  try {
    session.send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'oterm-smoke', version: '0.0.0' },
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

    // oterm qualifies tools as {server}_{tool} and skips any > 64 chars.
    const qualifiedToolNames = toolNames.map((name) => `${serverName}_${name}`);
    for (const qualified of qualifiedToolNames) {
      assert.ok(
        qualified.length <= 64,
        `oterm skips tools whose qualified name exceeds 64 chars: ${qualified}`
      );
    }

    session.send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    });
    const statusResp = await session.waitForId(3);
    assert.ok(!statusResp.error, 'knolo_status should succeed');
    const statusText = (statusResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    assert.match(statusText, /glama-demo/, 'knolo_status must list glama-demo');

    session.send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    });
    const verifyResp = await session.waitForId(4);
    assert.ok(!verifyResp.error, 'knolo_verify should succeed');
    assert.notEqual(
      verifyResp.result?.isError,
      true,
      'knolo_verify must not return isError'
    );
    assert.equal(
      verifyResp.result?.structuredContent?.results?.[0]?.valid,
      true,
      'knolo_verify must report valid=true for pinned glama-demo image'
    );

    session.send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageId: 'glama-demo', query: 'receipt', limit: 3 },
      },
    });
    const searchResp = await session.waitForId(5);
    assert.ok(!searchResp.error, 'knolo_search should succeed');
    const searchText = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    const receiptMatch = searchText.match(/qr_[a-f0-9]{24}/);
    assert.ok(receiptMatch, 'search must return a qr_ receipt');

    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.ok(
      auditFiles.length >= 1,
      'auditDir must contain a qr_ receipt file'
    );
    const receiptPayload = JSON.parse(
      await readFile(path.join(auditDir, `${receiptMatch[0]}.json`), 'utf8')
    );
    assert.equal(
      receiptPayload.version,
      'openclaw-knolo-query-v1',
      'receipt file must use openclaw-knolo-query-v1 version'
    );
    assert.equal(
      receiptPayload.caller?.agentId,
      'oterm',
      'receipt caller.agentId must match configured oterm agentId'
    );

    const hits =
      searchResp.result?.structuredContent?.hits ??
      JSON.parse(searchText)?.hits ??
      [];
    assert.ok(
      Array.isArray(hits) && hits.length >= 1,
      'knolo_search must return at least one hit'
    );
    const firstHit = hits[0];
    const firstHitId = firstHit.objectId;
    assert.ok(firstHitId, 'first hit must include an objectId');
    assert.equal(
      firstHit.stateRoot,
      pins.stateRoot,
      'first hit stateRoot must match pinned stateRoot'
    );

    session.send({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: 'glama-demo',
          objectId: firstHitId,
          stateRoot: firstHit.stateRoot,
        },
      },
    });
    const getResp = await session.waitForId(6);
    assert.ok(!getResp.error, 'knolo_get should succeed');
    assert.notEqual(
      getResp.result?.isError,
      true,
      'knolo_get must not return isError'
    );
    assert.ok(
      typeof getResp.result?.structuredContent?.content === 'string' &&
        getResp.result.structuredContent.content.length > 0,
      'knolo_get must return non-empty object content'
    );

    // 5. Fail-closed check: unwritable auditDir returns AUDIT_UNAVAILABLE & no hits
    // (skip only if running as root where chmod 0o555 does not block writes).
    let unwritableAuditFailedClosed = 'skipped-root';
    if (typeof process.getuid === 'function' && process.getuid() !== 0) {
      readonlyAuditDir = path.join(tmpRoot, 'readonly-audit');
      await mkdir(readonlyAuditDir, { recursive: true });
      await chmod(readonlyAuditDir, 0o555);
      const roConfigPath = path.join(tmpRoot, 'ro-knolo-mcp.json');
      await writeFile(
        roConfigPath,
        `${JSON.stringify({ ...config, auditDir: readonlyAuditDir }, null, 2)}\n`
      );
      const roSession = startMcpServer(roConfigPath);
      try {
        roSession.send({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'oterm-smoke-ro', version: '0.0.0' },
          },
        });
        await roSession.waitForId(1);
        roSession.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
        roSession.send({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'knolo_search',
            arguments: { imageId: 'glama-demo', query: 'receipt', limit: 3 },
          },
        });
        const roResp = await roSession.waitForId(2);
        const roText = (roResp.result?.content ?? [])
          .map((item) => item.text ?? '')
          .join('\n');
        assert.match(
          roText,
          /AUDIT_UNAVAILABLE/,
          'unwritable auditDir must fail closed with AUDIT_UNAVAILABLE'
        );
        unwritableAuditFailedClosed = true;
      } finally {
        roSession.child.stdin.end();
        roSession.child.kill();
      }
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'oterm',
          serverName,
          tools: toolNames,
          qualifiedToolNames,
          maxQualifiedToolNameLength: Math.max(
            ...qualifiedToolNames.map((n) => n.length)
          ),
          receiptsWritten: auditFiles.length,
          receiptId: receiptMatch[0],
          fetchedObjectId: firstHitId,
          missingConfigFailedClosed: true,
          badPinFailedClosed: true,
          unwritableAuditFailedClosed,
        },
        null,
        2
      )
    );
  } finally {
    session.child.stdin.end();
    session.child.kill();
  }
} finally {
  if (readonlyAuditDir) {
    await chmod(readonlyAuditDir, 0o755).catch(() => {});
  }
  await rm(tmpRoot, { recursive: true, force: true });
}
