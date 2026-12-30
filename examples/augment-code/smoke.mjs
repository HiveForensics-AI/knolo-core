// Offline stdio smoke test for examples/augment-code/.
// Validates examples/augment-code/settings.json (augment.advanced.mcpServers),
// mounts two pinned V5 Knowledge Images over @knolo/mcp stdio, exercises
// initialize, tools/list, knolo_status, knolo_verify, knolo_search, knolo_get,
// per-pack qr_ receipts matching hits, offline knolo receipt
// export/verify/cite (knolo-verified-answer-v1), and fail-closed guards
// (missing config, tampered pin, unwritable auditDir) without calling npx,
// Augment Code, a model, or the network.
// Usage: node examples/augment-code/smoke.mjs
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

function startStdioMcp(configPath, configFlag = '--config') {
  const child = spawn(process.execPath, [mcpBin, configFlag, configPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '';
  let stderrBuf = '';
  const queue = [];
  const waiters = [];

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
  child.on('exit', (code, signal) => {
    for (const w of waiters.splice(0, waiters.length)) {
      clearTimeout(w.timer);
      w.reject(
        new Error(
          `MCP server exited early (code=${code}, signal=${signal}). stderr=${stderrBuf}`
        )
      );
    }
  });

  function request(id, method, params) {
    return new Promise((resolve, reject) => {
      const existing = queue.findIndex((m) => m.id === id);
      if (existing >= 0) {
        resolve(queue.splice(existing, 1)[0]);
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
      }, 45_000);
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

  function close() {
    for (const w of waiters.splice(0, waiters.length)) {
      clearTimeout(w.timer);
    }
    try {
      child.stdin.end();
    } catch {
      /* already closed */
    }
    try {
      child.kill();
    } catch {
      /* already exited */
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

test('augment-code settings.json defines augment.advanced.mcpServers pinning @knolo/mcp@0.2.7 over stdio', async () => {
  const settings = JSON.parse(
    await readFile(path.join(here, 'settings.json'), 'utf8')
  );
  const servers = settings?.['augment.advanced']?.mcpServers;
  assert.ok(
    Array.isArray(servers) && servers.length === 1,
    'settings.json must define augment.advanced.mcpServers as an array'
  );
  const server = servers.find((entry) => entry?.name === 'knolo');
  assert.ok(server, 'augment.advanced.mcpServers must include name "knolo"');
  assert.equal(server.command, 'npx', 'Augment Code server must invoke npx');
  assert.equal(
    'url' in server,
    false,
    'stdio config must not define a remote url'
  );
  assert.ok(
    Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.7'),
    'Augment Code server must pin @knolo/mcp@0.2.7'
  );
  const configFlagIdx = server.args.indexOf('--config');
  const configArg = server.args[configFlagIdx + 1];
  assert.ok(
    configFlagIdx >= 0 &&
      typeof configArg === 'string' &&
      path.posix.isAbsolute(configArg),
    'Augment Code --config path must be absolute'
  );
});

test('augment-code stdio MCP mounts two pinned V5 packs, matches per-pack receipts to hits, verifies, and cites offline', async () => {
  const settings = JSON.parse(
    await readFile(path.join(here, 'settings.json'), 'utf8')
  );
  const knoloEntry = settings['augment.advanced'].mcpServers.find(
    (entry) => entry.name === 'knolo'
  );
  const configFlag = knoloEntry.args[knoloEntry.args.indexOf('--config')];

  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-augment-code-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const adrImage = createKnowledgeImageV5({
      policy: ALLOW_READER_POLICY,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Schema migrations must remain backward compatible across two release cycles.'
          ),
          meta: { namespace: 'architecture', source: 'adr-014-migrations.md' },
        },
      ],
    });
    const adrPath = path.join(tmpRoot, 'architecture.v5');
    const adrSha = createHash('sha256').update(adrImage.bytes).digest('hex');
    const adrPolicyPath = path.join(tmpRoot, 'architecture-policy.json');
    await writeFile(adrPath, adrImage.bytes);
    await writeFile(
      adrPolicyPath,
      `${JSON.stringify(ALLOW_READER_POLICY, null, 2)}\n`
    );

    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'augment-code',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(glamaDir, 'demo.v5'),
          sha256: glamaPins.sha256,
          stateRoot: glamaPins.stateRoot,
          policyPath: path.join(glamaDir, 'policy.json'),
          agents: ['augment-code'],
          principal: 'mcp:reader',
        },
        {
          id: 'architecture-adrs',
          path: adrPath,
          sha256: adrSha,
          stateRoot: adrImage.stateRoot,
          policyPath: adrPolicyPath,
          agents: ['augment-code'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    const client = startStdioMcp(configPath, configFlag);
    try {
      const init = await client.request(1, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'augment-code-smoke', version: '0.1.0' },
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
        arguments: { query: 'schema migrations backward compatible', limit: 4 },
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
      for (const hit of searchBody.hits) {
        assert.match(hit.receiptId, /^qr_[a-f0-9]{24}$/);
        const packReceipt = receiptByImage.get(hit.imageId);
        assert.ok(packReceipt, `missing receipt entry for ${hit.imageId}`);
        assert.equal(hit.receiptId, packReceipt.receiptId);
        assert.equal(hit.stateRoot, packReceipt.stateRoot);
        assert.equal(hit.planRoot, packReceipt.planRoot);
        assert.equal(hit.resultRoot, packReceipt.resultRoot);
      }

      const adrHit = searchBody.hits.find(
        (hit) => hit.imageId === 'architecture-adrs'
      );
      assert.ok(adrHit, 'expected hit from architecture-adrs');
      assert.match(adrHit.excerpt, /Schema migrations/);

      const getRes = await client.request(6, 'tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: adrHit.imageId,
          objectId: adrHit.objectId,
          stateRoot: adrHit.stateRoot,
        },
      });
      const getBody = parseToolPayload(getRes.result);
      assert.equal(getBody.stateRoot, adrImage.stateRoot);
      assert.match(getBody.content, /two release cycles/);

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.equal(auditFiles.length, 2);
      const writtenReceipt = JSON.parse(
        await readFile(path.join(auditDir, `${adrHit.receiptId}.json`), 'utf8')
      );
      assert.equal(writtenReceipt.version, 'openclaw-knolo-query-v1');
      assert.equal(writtenReceipt.imageId, 'architecture-adrs');
      assert.equal(writtenReceipt.stateRoot, adrImage.stateRoot);

      // Export, verify, and cite portable receipt bundle offline.
      const bundlePath = path.join(tmpRoot, 'bundle.json');
      const exp = spawnSync(
        process.execPath,
        [
          cliBin,
          'receipt',
          'export',
          adrHit.receiptId,
          '--config',
          configPath,
          '--out',
          bundlePath,
        ],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(exp.status, 0, exp.stderr);

      const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
      const coreReport = verifyKnoloReceiptBundleV1(bundle, adrImage.bytes);
      assert.equal(coreReport.ok, true);
      assert.equal(coreReport.receiptId, adrHit.receiptId);
      assert.equal(coreReport.stateRoot, adrImage.stateRoot);

      const ver = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'verify', bundlePath, '--pack', adrPath],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(ver.status, 0, ver.stderr);

      const cite = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'cite', bundlePath, '--pack', adrPath],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(cite.status, 0, cite.stderr);
      const cited = JSON.parse(cite.stdout);
      assert.equal(cited.version, 'knolo-verified-answer-v1');
      assert.match(cited.bundleSha256, /^sha256-[0-9a-f]{64}$/);
      assert.equal(cited.pack.byteSha256, adrSha);
      assert.equal(cited.pack.stateRoot, adrImage.stateRoot);

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'augment-code',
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
      client.close();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});

test('augment-code stdio MCP fails closed on missing config, tampered pin, and unwritable auditDir', async () => {
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-augment-code-neg-')
  );
  try {
    const missing = spawnSync(
      process.execPath,
      [mcpBin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const badPinPath = path.join(tmpRoot, 'bad-pin.json');
    await writeFile(
      badPinPath,
      `${JSON.stringify(
        {
          agentId: 'augment-code',
          auditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(glamaDir, 'demo.v5'),
              sha256: 'f'.repeat(64),
              stateRoot: glamaPins.stateRoot,
              policyPath: path.join(glamaDir, 'policy.json'),
              agents: ['augment-code'],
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
      [mcpBin, '--config', badPinPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(tampered.status, 0, 'tampered sha256 pin must fail closed');

    const blocker = path.join(tmpRoot, 'not-a-directory');
    await writeFile(blocker, 'blocked', 'utf8');
    const blockedConfigPath = path.join(tmpRoot, 'blocked-audit.json');
    await writeFile(
      blockedConfigPath,
      `${JSON.stringify(
        {
          agentId: 'augment-code',
          auditDir: path.join(blocker, 'audit'),
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(glamaDir, 'demo.v5'),
              sha256: glamaPins.sha256,
              stateRoot: glamaPins.stateRoot,
              policyPath: path.join(glamaDir, 'policy.json'),
              agents: ['augment-code'],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );
    const client = startStdioMcp(blockedConfigPath);
    try {
      await client.request(1, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'augment-code-neg', version: '0.1.0' },
      });
      client.notify('notifications/initialized');
      const searchRes = await client.request(2, 'tools/call', {
        name: 'knolo_search',
        arguments: { query: 'migrations', limit: 1 },
      });
      assert.equal(searchRes.result?.isError, true);
      const text = (searchRes.result?.content ?? [])
        .map((c) => c.text ?? '')
        .join(' ');
      assert.match(text, /AUDIT_UNAVAILABLE/);
    } finally {
      client.close();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
