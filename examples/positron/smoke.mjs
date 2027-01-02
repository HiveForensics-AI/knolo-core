// Offline stdio smoke test for examples/positron/.
// Parses examples/positron/settings.json, validates the Posit Assistant
// mcpServers local stdio schema (`type: "local"`, argv `command` array,
// `@knolo/mcp@0.2.7`), translates the parsed argv to the workspace @knolo/mcp
// binary, mounts two pinned V5 Knowledge Images over stdio, exercises
// initialize, tools/list, knolo_status, knolo_verify, knolo_search, knolo_get,
// per-pack qr_ receipts matching hits, offline knolo receipt export/verify/cite
// (knolo-verified-answer-v1), and fail-closed guards (missing config, relative
// config, tampered pin, unwritable auditDir) without calling npx, Positron, a
// model, or the network.
// Usage: node examples/positron/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
  createKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const glamaDir = path.join(repoRoot, 'examples/glama');

const POSIT_SCHEMA_URL =
  'https://assistant.posit.co/schemas/settings.schema.json';
const ALLOWED_SERVER_KEYS = new Set([
  'type',
  'command',
  'enabled',
  'env',
  'environment',
  'timeout',
]);

const ALLOW_READER_POLICY = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
  ],
};

async function loadPositronKnoloServer() {
  const settings = JSON.parse(
    await readFile(path.join(here, 'settings.json'), 'utf8')
  );
  const server = settings?.mcpServers?.knolo;
  assert.ok(server, 'settings.json must define mcpServers.knolo');
  return { settings, server };
}

function translatePositronArgvToLocalMcp(server, configPath) {
  assert.ok(
    Array.isArray(server.command),
    'Posit Assistant command must be an argv array'
  );
  assert.deepEqual(
    server.command.slice(0, 3),
    ['npx', '-y', '@knolo/mcp@0.2.7'],
    'Posit Assistant command must invoke npx -y @knolo/mcp@0.2.7'
  );
  const trailing = server.command.slice(3);
  const configFlag = trailing.indexOf('--config');
  assert.ok(
    configFlag >= 0 && typeof trailing[configFlag + 1] === 'string',
    'Posit Assistant command must pass --config <path>'
  );
  const resolved = [...trailing];
  resolved[configFlag + 1] = configPath;
  return [mcpBin, ...resolved];
}

function startStdioMcp(serverEntry, configPath) {
  const argv = translatePositronArgvToLocalMcp(serverEntry, configPath);
  const child = spawn(process.execPath, argv, {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '';
  let stderrBuf = '';
  let exited = false;
  const queue = [];
  const waiters = [];
  const exitPromise = new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      exited = true;
      for (const w of waiters.splice(0, waiters.length)) {
        clearTimeout(w.timer);
        w.reject(
          new Error(
            `MCP server exited early (code=${code}, signal=${signal}). stderr=${stderrBuf}`
          )
        );
      }
      resolve();
    });
  });

  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      const msg = JSON.parse(trimmed);
      if (waiters.length > 0) {
        const idx = waiters.findIndex((w) => w.id === msg.id);
        if (idx >= 0) {
          const [waiter] = waiters.splice(idx, 1);
          clearTimeout(waiter.timer);
          waiter.resolve(msg);
          continue;
        }
      }
      queue.push(msg);
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  function request(id, method, params) {
    return new Promise((resolve, reject) => {
      const existing = queue.findIndex((m) => m.id === id);
      if (existing >= 0) {
        resolve(queue.splice(existing, 1)[0]);
        return;
      }
      if (exited) {
        reject(new Error(`MCP server already exited. stderr=${stderrBuf}`));
        return;
      }
      const timer = setTimeout(() => {
        const pos = waiters.findIndex((w) => w.id === id);
        if (pos >= 0) waiters.splice(pos, 1);
        reject(
          new Error(
            `Timed out waiting for MCP response ${id} (${method}). stderr=${stderrBuf}`
          )
        );
      }, 90_000);
      waiters.push({ id, resolve, reject, timer });
      const payload = { jsonrpc: '2.0', id, method };
      if (params !== undefined) payload.params = params;
      child.stdin.write(`${JSON.stringify(payload)}\n`);
    });
  }

  function notify(method, params) {
    const payload = { jsonrpc: '2.0', method };
    if (params !== undefined) payload.params = params;
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  async function close() {
    for (const w of waiters.splice(0, waiters.length)) {
      clearTimeout(w.timer);
    }
    try {
      child.stdin.end();
    } catch {
      /* already closed */
    }
    if (!exited) {
      try {
        child.kill();
      } catch {
        /* already exited */
      }
      await Promise.race([
        exitPromise,
        new Promise((resolve) => setTimeout(resolve, 2_000)),
      ]);
    }
  }

  return { child, request, notify, close };
}

function parseToolPayload(toolResult) {
  assert.notEqual(
    toolResult?.isError,
    true,
    `Tool returned unexpected error: ${JSON.stringify(toolResult)}`
  );
  if (toolResult?.structuredContent) {
    return toolResult.structuredContent;
  }
  const textBlock = (toolResult?.content ?? []).find((c) => c.type === 'text');
  assert.ok(textBlock?.text, 'expected structuredContent or JSON text block');
  return JSON.parse(textBlock.text);
}

test('positron settings.json matches Posit Assistant local stdio schema and pins @knolo/mcp@0.2.7', async () => {
  const { settings, server } = await loadPositronKnoloServer();
  assert.equal(
    settings.$schema,
    POSIT_SCHEMA_URL,
    'settings.json must reference the Posit Assistant JSON schema'
  );
  assert.deepEqual(
    Object.keys(settings).sort(),
    ['$schema', 'mcpServers'],
    'settings.json should contain only $schema and mcpServers'
  );
  assert.equal(
    server.type,
    'local',
    'Posit Assistant local stdio servers must set type to "local"'
  );
  assert.equal(
    server.enabled,
    true,
    'Posit Assistant example must set enabled to true'
  );
  for (const key of Object.keys(server)) {
    assert.ok(
      ALLOWED_SERVER_KEYS.has(key),
      `unexpected Posit Assistant local mcpServers key: ${key}`
    );
  }
  assert.equal(
    Object.prototype.hasOwnProperty.call(server, 'args'),
    false,
    'Posit Assistant uses command argv array, not a separate args property'
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(server, 'url'),
    false,
    'Knolo MCP is stdio-only and must not declare a remote url'
  );
  assert.ok(
    !(
      Object.prototype.hasOwnProperty.call(server, 'env') &&
      Object.prototype.hasOwnProperty.call(server, 'environment')
    ),
    'Posit Assistant skips servers that define both env and environment'
  );
  assert.ok(
    Array.isArray(server.command) &&
      server.command.length === 5 &&
      server.command[0] === 'npx' &&
      server.command[1] === '-y' &&
      server.command[2] === '@knolo/mcp@0.2.7' &&
      server.command[3] === '--config' &&
      path.posix.isAbsolute(server.command[4]),
    'Posit Assistant command must be ["npx", "-y", "@knolo/mcp@0.2.7", "--config", "<absolute-path>"]'
  );
});

test('positron stdio MCP mounts two pinned V5 packs, matches per-pack receipts to hits, verifies, and cites offline', async () => {
  const { server } = await loadPositronKnoloServer();
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-positron-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const dataScienceImage = createKnowledgeImageV5({
      policy: ALLOW_READER_POLICY,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Reproducible Quarto reports pin R package versions with renv.lock before Posit Connect publication.'
          ),
          meta: { namespace: 'analysis', source: 'reproducibility.md' },
        },
      ],
    });
    const dsPath = path.join(tmpRoot, 'data-science.v5');
    const dsSha = createHash('sha256')
      .update(dataScienceImage.bytes)
      .digest('hex');
    const dsPolicyPath = path.join(tmpRoot, 'ds-policy.json');
    await writeFile(dsPath, dataScienceImage.bytes);
    await writeFile(
      dsPolicyPath,
      `${JSON.stringify(ALLOW_READER_POLICY, null, 2)}\n`
    );

    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'positron',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(glamaDir, 'demo.v5'),
          sha256: glamaPins.sha256,
          stateRoot: glamaPins.stateRoot,
          policyPath: path.join(glamaDir, 'policy.json'),
          agents: ['positron'],
          principal: 'mcp:reader',
        },
        {
          id: 'data-science-pack',
          path: dsPath,
          sha256: dsSha,
          stateRoot: dataScienceImage.stateRoot,
          policyPath: dsPolicyPath,
          agents: ['positron'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    const client = startStdioMcp(server, configPath);
    try {
      const init = await client.request(1, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'positron-smoke', version: '0.1.0' },
      });
      assert.ok(
        init.result?.serverInfo?.name,
        'initialize must return serverInfo'
      );
      client.notify('notifications/initialized');

      const listed = await client.request(2, 'tools/list', {});
      const toolNames = (listed.result?.tools ?? []).map((t) => t.name).sort();
      for (const expected of [
        'knolo_get',
        'knolo_search',
        'knolo_status',
        'knolo_verify',
      ]) {
        assert.ok(
          toolNames.includes(expected),
          `tools/list missing ${expected}`
        );
      }

      const statusRes = await client.request(3, 'tools/call', {
        name: 'knolo_status',
        arguments: {},
      });
      const statusBody = parseToolPayload(statusRes.result);
      const mounts = Array.isArray(statusBody.mounts)
        ? statusBody.mounts
        : Array.isArray(statusBody)
          ? statusBody
          : [];
      assert.equal(mounts.length, 2);

      const verifyRes = await client.request(4, 'tools/call', {
        name: 'knolo_verify',
        arguments: {},
      });
      const verifyBody = parseToolPayload(verifyRes.result);
      const verifications = Array.isArray(verifyBody.results)
        ? verifyBody.results
        : [];
      assert.equal(verifications.length, 2);
      for (const item of verifications) {
        assert.equal(item.valid, true);
      }

      const searchRes = await client.request(5, 'tools/call', {
        name: 'knolo_search',
        arguments: { query: 'Quarto renv.lock Posit Connect', limit: 4 },
      });
      const searchBody = parseToolPayload(searchRes.result);
      assert.ok(
        Array.isArray(searchBody.hits) && searchBody.hits.length >= 1,
        'knolo_search must return at least one hit'
      );
      assert.ok(
        Array.isArray(searchBody.receipts) && searchBody.receipts.length === 2,
        'knolo_search must emit one per-pack receipt per mounted pack'
      );

      // Verify per-pack receipt matches every hit.
      const receiptByImage = new Map(
        searchBody.receipts.map((entry) => [entry.imageId, entry])
      );
      assert.ok(
        receiptByImage.has('glama-demo') &&
          receiptByImage.has('data-science-pack'),
        'receipts must cover both mounted packs'
      );
      for (const hit of searchBody.hits) {
        assert.match(hit.receiptId, /^qr_[a-f0-9]{24}$/);
        const packReceipt = receiptByImage.get(hit.imageId);
        assert.ok(packReceipt, `missing receipt entry for ${hit.imageId}`);
        assert.equal(hit.receiptId, packReceipt.receiptId);
        assert.equal(hit.stateRoot, packReceipt.stateRoot);
        assert.equal(hit.planRoot, packReceipt.planRoot);
        assert.equal(hit.resultRoot, packReceipt.resultRoot);
      }

      const dsHit = searchBody.hits.find(
        (hit) => hit.imageId === 'data-science-pack'
      );
      assert.ok(dsHit, 'expected hit from data-science-pack');
      assert.match(dsHit.excerpt, /Reproducible Quarto reports/);

      const getRes = await client.request(6, 'tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: dsHit.imageId,
          objectId: dsHit.objectId,
          stateRoot: dsHit.stateRoot,
        },
      });
      const getBody = parseToolPayload(getRes.result);
      assert.equal(getBody.stateRoot, dataScienceImage.stateRoot);
      assert.match(getBody.content, /renv\.lock/);

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.equal(auditFiles.length, 2);
      for (const entry of searchBody.receipts) {
        const diskReceipt = JSON.parse(
          await readFile(path.join(auditDir, `${entry.receiptId}.json`), 'utf8')
        );
        assert.equal(diskReceipt.version, 'openclaw-knolo-query-v1');
        assert.equal(diskReceipt.imageId, entry.imageId);
        assert.equal(diskReceipt.stateRoot, entry.stateRoot);
      }

      // Export, verify, and cite portable receipt bundle offline.
      const bundlePath = path.join(tmpRoot, 'bundle.json');
      const exp = spawnSync(
        process.execPath,
        [
          cliBin,
          'receipt',
          'export',
          dsHit.receiptId,
          '--config',
          configPath,
          '--out',
          bundlePath,
        ],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(exp.status, 0, exp.stderr);

      const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
      const coreReport = verifyKnoloReceiptBundleV1(
        bundle,
        dataScienceImage.bytes
      );
      assert.equal(coreReport.ok, true);
      assert.equal(coreReport.receiptId, dsHit.receiptId);
      assert.equal(coreReport.stateRoot, dataScienceImage.stateRoot);

      const ver = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'verify', bundlePath, '--pack', dsPath],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(ver.status, 0, ver.stderr);

      const cite = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'cite', bundlePath, '--pack', dsPath],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(cite.status, 0, cite.stderr);
      const cited = JSON.parse(cite.stdout);
      assert.equal(cited.version, 'knolo-verified-answer-v1');
      assert.match(cited.bundleSha256, /^sha256-[0-9a-f]{64}$/);
      assert.equal(cited.pack.byteSha256, dsSha);
      assert.equal(cited.pack.stateRoot, dataScienceImage.stateRoot);

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'positron',
            modelCalled: false,
            tools: toolNames,
            receiptsWritten: auditFiles.length,
            citedVersion: cited.version,
          },
          null,
          2
        )
      );
    } finally {
      await client.close();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});

test('positron stdio MCP fails closed on missing config, relative config, tampered pin, and unwritable auditDir', async () => {
  const { server } = await loadPositronKnoloServer();
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-positron-neg-'));
  try {
    // 1. Missing config exits non-zero before serving.
    const missing = spawnSync(
      process.execPath,
      translatePositronArgvToLocalMcp(
        server,
        path.join(tmpRoot, 'missing-knolo-mcp.json')
      ),
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    // 2. Relative --config path exits non-zero before serving.
    const relativeCfg = spawnSync(
      process.execPath,
      translatePositronArgvToLocalMcp(server, './relative-knolo-mcp.json'),
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(
      relativeCfg.status,
      0,
      'relative --config path must fail closed'
    );

    // 3. Tampered sha256 pin exits non-zero before serving.
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const badPinPath = path.join(tmpRoot, 'bad-pin.json');
    await writeFile(
      badPinPath,
      `${JSON.stringify(
        {
          agentId: 'positron',
          auditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(glamaDir, 'demo.v5'),
              sha256: 'f'.repeat(64),
              stateRoot: glamaPins.stateRoot,
              policyPath: path.join(glamaDir, 'policy.json'),
              agents: ['positron'],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );
    const tampered = spawnSync(
      process.execPath,
      translatePositronArgvToLocalMcp(server, badPinPath),
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(tampered.status, 0, 'tampered sha256 pin must fail closed');

    // 4. Unwritable auditDir fails closed with AUDIT_UNAVAILABLE and no hits.
    const blocker = path.join(tmpRoot, 'not-a-directory');
    await writeFile(blocker, 'blocked', 'utf8');
    const blockedConfigPath = path.join(tmpRoot, 'blocked-audit.json');
    await writeFile(
      blockedConfigPath,
      `${JSON.stringify(
        {
          agentId: 'positron',
          auditDir: path.join(blocker, 'audit'),
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(glamaDir, 'demo.v5'),
              sha256: glamaPins.sha256,
              stateRoot: glamaPins.stateRoot,
              policyPath: path.join(glamaDir, 'policy.json'),
              agents: ['positron'],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );
    const client = startStdioMcp(server, blockedConfigPath);
    try {
      await client.request(1, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'positron-neg', version: '0.1.0' },
      });
      client.notify('notifications/initialized');
      const searchRes = await client.request(2, 'tools/call', {
        name: 'knolo_search',
        arguments: { query: 'Quarto', limit: 1 },
      });
      assert.equal(searchRes.result?.isError, true);
      const text = (searchRes.result?.content ?? [])
        .map((c) => c.text ?? '')
        .join(' ');
      assert.match(text, /AUDIT_UNAVAILABLE/);
    } finally {
      await client.close();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
