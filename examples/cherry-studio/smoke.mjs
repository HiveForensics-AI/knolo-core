// Offline smoke test for examples/cherry-studio/.
// Validates mcp-servers.json (Import from JSON) and mcpb-manifest.json
// (version parity with packages/mcp/package.json), then drives the workspace
// @knolo/mcp stdio server against the pinned examples/glama image via both
// --config and KNOLO_MCP_CONFIG env paths, including tampered-digest and
// unwritable-auditDir fail-closed checks.
// Usage: node --test examples/cherry-studio/smoke.mjs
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

function runCliSync(bin, args, envOverride) {
  const env = envOverride
    ? { ...process.env, ...envOverride }
    : { ...process.env };
  if (envOverride && envOverride.KNOLO_MCP_CONFIG === undefined) {
    delete env.KNOLO_MCP_CONFIG;
  }
  return spawnSync(process.execPath, [bin, ...args], {
    cwd: repoRoot,
    env,
    encoding: 'utf8',
    timeout: 30000,
  });
}

async function runStdioSession(bin, args, envOverride, fn) {
  const env = envOverride
    ? { ...process.env, ...envOverride }
    : { ...process.env };
  if (envOverride && envOverride.KNOLO_MCP_CONFIG === undefined) {
    delete env.KNOLO_MCP_CONFIG;
  }
  const child = spawn(process.execPath, [bin, ...args], {
    cwd: repoRoot,
    env,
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

test('cherry-studio JSON config and MCPB manifest pin @knolo/mcp@0.2.7 cleanly', async () => {
  const mcpPkg = JSON.parse(
    await readFile(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  assert.equal(mcpPkg.version, '0.2.7');

  const example = JSON.parse(
    await readFile(path.join(here, 'mcp-servers.json'), 'utf8')
  );
  const server = example?.mcpServers?.knolo;
  assert.ok(server, 'mcp-servers.json must define mcpServers.knolo');
  assert.equal(
    server.isActive,
    true,
    'Cherry Studio example must set isActive: true'
  );
  assert.equal(server.command, 'npx', 'Cherry Studio example must start npx');
  assert.ok(
    safeIsArray(server.args) &&
      server.args.includes(`@knolo/mcp@${mcpPkg.version}`),
    'Cherry Studio example must pin @knolo/mcp@0.2.7'
  );
  const configFlag = server.args.indexOf('--config');
  const exampleConfig = server.args[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof exampleConfig === 'string' &&
      path.posix.isAbsolute(exampleConfig),
    'Cherry Studio --config path must be absolute'
  );

  const manifest = JSON.parse(
    await readFile(path.join(here, 'mcpb-manifest.json'), 'utf8')
  );
  assert.equal(
    manifest.version,
    mcpPkg.version,
    'mcpb-manifest.json version must match packages/mcp/package.json'
  );
  assert.equal(manifest.license, 'Apache-2.0');
  assert.equal(manifest.server?.type, 'node');
  assert.equal(manifest.server?.mcp_config?.command, 'npx');
  const mcpbArgs = manifest.server?.mcp_config?.args;
  assert.ok(
    safeIsArray(mcpbArgs) &&
      mcpbArgs.includes(`@knolo/mcp@${mcpPkg.version}`) &&
      mcpbArgs.includes('--config') &&
      mcpbArgs.includes('${user_config.knolo_mcp_config}'),
    'mcpb-manifest.json must pin @knolo/mcp@0.2.7 and pass user_config.knolo_mcp_config'
  );
  assert.equal(
    manifest.server?.mcp_config?.env?.KNOLO_MCP_CONFIG,
    '${user_config.knolo_mcp_config}'
  );
  assert.equal(manifest.user_config?.knolo_mcp_config?.required, true);
  assert.equal(manifest.user_config?.knolo_mcp_config?.sensitive, false);
  assert.ok(safeIsArray(manifest.tools));
  assert.deepEqual(manifest.tools.map((tool) => tool.name).sort(), [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]);
});

test('cherry-studio example mounts the pinned demo image over stdio and fails closed on tampering', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );

  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-cherry-studio-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const baseConfig = {
      agentId: 'cherry-studio',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['cherry-studio'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(baseConfig, null, 2)}\n`);

    // Fail-closed checks: unset config, missing config, relative config, tampered digests.
    const unsetRes = runCliSync(bin, [], { KNOLO_MCP_CONFIG: undefined });
    assert.notEqual(unsetRes.status, 0, 'unset config must fail closed');

    const missingRes = runCliSync(
      bin,
      ['--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { KNOLO_MCP_CONFIG: undefined }
    );
    assert.notEqual(missingRes.status, 0, 'missing config must fail closed');

    const relFlagRes = runCliSync(
      bin,
      ['--config', 'relative/knolo-mcp.json'],
      { KNOLO_MCP_CONFIG: undefined }
    );
    assert.notEqual(relFlagRes.status, 0, 'relative --config must fail closed');

    const relEnvRes = runCliSync(bin, [], {
      KNOLO_MCP_CONFIG: 'relative/knolo-mcp.json',
    });
    assert.notEqual(
      relEnvRes.status,
      0,
      'relative KNOLO_MCP_CONFIG must fail closed'
    );

    const tamperedShaPath = path.join(tmpRoot, 'tampered-sha256.json');
    const tamperedSha = structuredClone(baseConfig);
    tamperedSha.mounts[0].sha256 = flipFirstHex(pins.sha256);
    await writeFile(
      tamperedShaPath,
      `${JSON.stringify(tamperedSha, null, 2)}\n`
    );
    const shaRes = runCliSync(bin, ['--config', tamperedShaPath], {
      KNOLO_MCP_CONFIG: undefined,
    });
    assert.notEqual(shaRes.status, 0, 'tampered sha256 must fail closed');
    assert.match(`${shaRes.stdout}\n${shaRes.stderr}`, /IMAGE_INVALID/);

    const tamperedRootPath = path.join(tmpRoot, 'tampered-stateroot.json');
    const tamperedRoot = structuredClone(baseConfig);
    tamperedRoot.mounts[0].stateRoot = `sha256-${flipFirstHex(
      pins.stateRoot.slice('sha256-'.length)
    )}`;
    await writeFile(
      tamperedRootPath,
      `${JSON.stringify(tamperedRoot, null, 2)}\n`
    );
    const rootRes = runCliSync(bin, ['--config', tamperedRootPath], {
      KNOLO_MCP_CONFIG: undefined,
    });
    assert.notEqual(rootRes.status, 0, 'tampered stateRoot must fail closed');
    assert.match(`${rootRes.stdout}\n${rootRes.stderr}`, /IMAGE_INVALID/);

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
    const bytesRes = runCliSync(bin, ['--config', tamperedBytesPath], {
      KNOLO_MCP_CONFIG: undefined,
    });
    assert.notEqual(
      bytesRes.status,
      0,
      'tampered image bytes must fail closed'
    );
    assert.match(`${bytesRes.stdout}\n${bytesRes.stderr}`, /IMAGE_INVALID/);

    // Valid stdio session via --config flag (JSON import path).
    await runStdioSession(
      bin,
      ['--config', configPath],
      { KNOLO_MCP_CONFIG: undefined },
      async ({ send, waitForId }) => {
        send({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'cherry-studio-smoke', version: '0.0.0' },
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
        const searchBody = JSON.parse(
          (searchResp.result?.content ?? [])
            .map((item) => item.text ?? '')
            .join('\n')
        );
        assert.ok(safeIsArray(searchBody.hits) && searchBody.hits.length >= 1);
        const firstHit = searchBody.hits[0];
        assert.match(
          String(firstHit.excerpt ?? ''),
          /Annual enterprise refunds/
        );
        assert.ok(
          typeof firstHit.objectId === 'string' && firstHit.objectId.length > 0
        );
        assert.match(String(firstHit.stateRoot ?? ''), /^sha256-[a-f0-9]{64}$/);
        assert.ok(
          safeIsArray(searchBody.receipts) && searchBody.receipts.length >= 1
        );
        const receiptId = searchBody.receipts[0].receiptId;
        assert.match(receiptId, /^qr_[a-f0-9]{24}$/);

        const auditFiles = (await readdir(auditDir)).filter((name) =>
          /^qr_[a-f0-9]{24}\.json$/.test(name)
        );
        assert.ok(auditFiles.includes(`${receiptId}.json`));
        const receiptDoc = JSON.parse(
          await readFile(path.join(auditDir, `${receiptId}.json`), 'utf8')
        );
        assert.equal(receiptDoc.version, 'openclaw-knolo-query-v1');

        send({
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: {
            name: 'knolo_get',
            arguments: {
              imageId: 'glama-demo',
              objectId: firstHit.objectId,
              stateRoot: firstHit.stateRoot,
            },
          },
        });
        const getResp = await waitForId(5);
        assert.ok(!getResp.error, 'knolo_get must succeed');
        const getText = (getResp.result?.content ?? [])
          .map((item) => item.text ?? '')
          .join('\n');
        assert.match(getText, /Annual enterprise refunds/);

        send({
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: {
            name: 'knolo_verify',
            arguments: { imageId: 'glama-demo' },
          },
        });
        const verifyResp = await waitForId(6);
        assert.ok(!verifyResp.error, 'knolo_verify must succeed');
        const verifyBody = JSON.parse(
          (verifyResp.result?.content ?? [])
            .map((item) => item.text ?? '')
            .join('\n')
        );
        assert.equal(verifyBody.results?.[0]?.valid, true);
      }
    );

    // Valid stdio session via KNOLO_MCP_CONFIG env var (MCPB env path).
    await runStdioSession(
      bin,
      [],
      { KNOLO_MCP_CONFIG: configPath },
      async ({ send, waitForId }) => {
        send({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'cherry-studio-mcpb-env', version: '0.0.0' },
          },
        });
        const initResp = await waitForId(1);
        assert.equal(initResp.result?.serverInfo?.name, 'knolo');
        send({ jsonrpc: '2.0', method: 'notifications/initialized' });
        send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
        const listResp = await waitForId(2);
        const toolNames = (listResp.result?.tools ?? [])
          .map((t) => t.name)
          .sort();
        assert.deepEqual(toolNames, [
          'knolo_get',
          'knolo_search',
          'knolo_status',
          'knolo_verify',
        ]);
      }
    );

    // Unwritable auditDir fails closed with AUDIT_UNAVAILABLE.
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
      ['--config', blockedConfigPath],
      { KNOLO_MCP_CONFIG: undefined },
      async ({ send, waitForId }) => {
        send({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'cherry-studio-audit-check', version: '0.0.0' },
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
