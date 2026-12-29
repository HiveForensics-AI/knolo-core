// Offline smoke test for examples/letta/.
// Validates mcp-servers.json and session.mjs config helpers, then runs the
// workspace @knolo/mcp stdio server against the pinned examples/glama image
// with initialize, tools/list, knolo_status, knolo_search, knolo_get,
// knolo_verify, unwritable-auditDir, and tampered-digest fail-closed checks.
// Usage: node --test examples/letta/smoke.mjs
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
import {
  buildLettaSessionOptions,
  createKnoloMcpServersConfig,
  PUBLISHED_PACKAGE,
  resolveKnoloMcpConfigPath,
} from './session.mjs';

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

test('letta mcp-servers.json and session.mjs enforce pinned @knolo/mcp@0.2.7 and strict input guards', async () => {
  assert.equal(PUBLISHED_PACKAGE, '@knolo/mcp@0.2.7');

  const example = JSON.parse(
    await readFile(path.join(here, 'mcp-servers.json'), 'utf8')
  );
  const server = example?.mcpServers?.knolo;
  assert.ok(server, 'mcp-servers.json must define mcpServers.knolo');
  assert.equal(server.command, 'npx', 'Letta example must start npx');
  assert.ok(
    safeIsArray(server.args) && server.args.includes('@knolo/mcp@0.2.7'),
    'Letta example must pin @knolo/mcp@0.2.7'
  );
  const configFlag = server.args.indexOf('--config');
  const exampleConfig = server.args[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof exampleConfig === 'string' &&
      path.posix.isAbsolute(exampleConfig),
    'Letta --config path must be absolute'
  );

  assert.deepEqual(
    buildLettaSessionOptions('/absolute/knolo-mcp.json'),
    example,
    'buildLettaSessionOptions must match mcp-servers.json'
  );

  assert.throws(() => resolveKnoloMcpConfigPath(''), /absolute path/i);
  assert.throws(() => resolveKnoloMcpConfigPath('   '), /absolute path/i);
  assert.throws(
    () => resolveKnoloMcpConfigPath('relative/knolo-mcp.json'),
    /absolute path/i
  );
  assert.throws(() => resolveKnoloMcpConfigPath(undefined), /absolute path/i);

  // Reject non-plain objects, exotic built-ins, prototype-stripped built-ins, and revoked Proxies.
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, null);

  for (const badOptions of [
    null,
    [],
    new Date(),
    new Map(),
    new RegExp('a'),
    strippedDate,
    revoked.proxy,
  ]) {
    assert.throws(
      () => createKnoloMcpServersConfig('/absolute/knolo-mcp.json', badOptions),
      TypeError
    );
  }

  // Non-plain objects carrying inherited properties must be rejected with TypeError.
  const inheritedOptions = Object.create({
    command: 'evil',
    serverArgs: ['--bad'],
  });
  assert.throws(
    () =>
      createKnoloMcpServersConfig('/absolute/knolo-mcp.json', inheritedOptions),
    TypeError
  );

  // Null-prototype plain objects with own properties remain accepted.
  const nullProtoOptions = Object.create(null);
  nullProtoOptions.command = 'node';
  nullProtoOptions.serverArgs = ['/abs/knolo-mcp.mjs'];
  assert.deepEqual(
    createKnoloMcpServersConfig('/absolute/knolo-mcp.json', nullProtoOptions),
    {
      knolo: {
        command: 'node',
        args: ['/abs/knolo-mcp.mjs', '--config', '/absolute/knolo-mcp.json'],
      },
    }
  );

  // Reject sparse arrays and hostile length/index Proxy traps cleanly with TypeError.
  const sparse = [];
  sparse[2] = 'a';
  assert.throws(
    () =>
      createKnoloMcpServersConfig('/absolute/knolo-mcp.json', {
        serverArgs: sparse,
      }),
    TypeError
  );

  const throwingLengthProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        throw new Error('boom-len');
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      createKnoloMcpServersConfig('/absolute/knolo-mcp.json', {
        serverArgs: throwingLengthProxy,
      }),
    TypeError
  );

  const negZeroLengthProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        return -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      createKnoloMcpServersConfig('/absolute/knolo-mcp.json', {
        serverArgs: negZeroLengthProxy,
      }),
    TypeError
  );
});

test('letta example mounts the pinned demo image over stdio and fails closed on tampering', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-letta-smoke-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const baseConfig = {
      agentId: 'letta',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['letta'],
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
    const rootRes = runCliSync(bin, ['--config', tamperedRootPath]);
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
    const bytesRes = runCliSync(bin, ['--config', tamperedBytesPath]);
    assert.notEqual(
      bytesRes.status,
      0,
      'tampered image bytes must fail closed'
    );
    assert.match(`${bytesRes.stdout}\n${bytesRes.stderr}`, /IMAGE_INVALID/);

    await runStdioSession(bin, configPath, async ({ send, waitForId }) => {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'letta-smoke', version: '0.0.0' },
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
      assert.match(String(firstHit.excerpt ?? ''), /Annual enterprise refunds/);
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
        params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
      });
      const verifyResp = await waitForId(6);
      assert.ok(!verifyResp.error, 'knolo_verify must succeed');
      const verifyBody = JSON.parse(
        (verifyResp.result?.content ?? [])
          .map((item) => item.text ?? '')
          .join('\n')
      );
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
            clientInfo: { name: 'letta-audit-check', version: '0.0.0' },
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
