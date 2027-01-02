// Offline stdio smoke test for examples/firebase-studio/.
// Validates examples/firebase-studio/.idx/mcp.json, mounts two pinned V5
// Knowledge Images over @knolo/mcp stdio, exercises initialize, tools/list,
// knolo_status, knolo_verify, knolo_search, knolo_get, per-pack qr_ receipts
// matching hits and audit files, offline knolo receipt export/verify/cite
// (knolo-verified-answer-v1) plus tamper/wrong-pack rejection, and fail-closed
// guards (missing config, tampered pin, unwritable auditDir) without calling
// npx, Firebase Studio, a model, or the network.
// Usage: node examples/firebase-studio/smoke.mjs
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

function startStdioMcp(configPath) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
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

test('firebase-studio .idx/mcp.json pins @knolo/mcp@0.2.7 over stdio cleanly', async () => {
  const config = JSON.parse(
    await readFile(path.join(here, '.idx', 'mcp.json'), 'utf8')
  );
  const server = config?.mcpServers?.knolo;
  assert.ok(server, '.idx/mcp.json must define mcpServers.knolo');
  assert.equal(server.command, 'npx', '.idx/mcp.json must start npx');
  assert.ok(
    Array.isArray(server.args) &&
      server.args.includes('-y') &&
      server.args.includes('@knolo/mcp@0.2.7'),
    '.idx/mcp.json must pin @knolo/mcp@0.2.7 with -y'
  );
  const configFlag = server.args.indexOf('--config');
  const configArg = server.args[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof configArg === 'string' &&
      path.posix.isAbsolute(configArg),
    'Firebase Studio --config path must be absolute'
  );
  for (const forbidden of ['url', 'serverUrl', 'httpUrl', 'baseUrl', 'port']) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(server, forbidden),
      false,
      `stdio config must not declare ${forbidden}`
    );
  }
});

test('firebase-studio stdio MCP mounts two pinned V5 packs, matches per-pack receipts to hits, verifies, and cites offline', async () => {
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-firebase-studio-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const workspaceImage = createKnowledgeImageV5({
      policy: ALLOW_READER_POLICY,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Firebase workspace production rollouts require dual-reviewer approval and rollback verification.'
          ),
          meta: { namespace: 'workspace', source: 'rollout-policy.md' },
        },
      ],
    });
    const workspacePath = path.join(tmpRoot, 'workspace.v5');
    const workspaceSha = createHash('sha256')
      .update(workspaceImage.bytes)
      .digest('hex');
    const workspacePolicyPath = path.join(tmpRoot, 'workspace-policy.json');
    await writeFile(workspacePath, workspaceImage.bytes);
    await writeFile(
      workspacePolicyPath,
      `${JSON.stringify(ALLOW_READER_POLICY, null, 2)}\n`
    );

    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'firebase-studio',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(glamaDir, 'demo.v5'),
          sha256: glamaPins.sha256,
          stateRoot: glamaPins.stateRoot,
          policyPath: path.join(glamaDir, 'policy.json'),
          agents: ['firebase-studio'],
          principal: 'mcp:reader',
        },
        {
          id: 'workspace-pack',
          path: workspacePath,
          sha256: workspaceSha,
          stateRoot: workspaceImage.stateRoot,
          policyPath: workspacePolicyPath,
          agents: ['firebase-studio'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    const client = startStdioMcp(configPath);
    try {
      const init = await client.request(1, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'firebase-studio-smoke', version: '0.1.0' },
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
        arguments: { query: 'production rollouts approval', limit: 4 },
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

      // Verify per-pack receipts match hits.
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

      const workspaceHit = searchBody.hits.find(
        (hit) => hit.imageId === 'workspace-pack'
      );
      assert.ok(workspaceHit, 'expected hit from workspace-pack');
      assert.match(workspaceHit.excerpt, /dual-reviewer approval/);

      const getRes = await client.request(6, 'tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: workspaceHit.imageId,
          objectId: workspaceHit.objectId,
          stateRoot: workspaceHit.stateRoot,
        },
      });
      const getBody = parseToolPayload(getRes.result);
      assert.equal(getBody.stateRoot, workspaceImage.stateRoot);
      assert.match(getBody.content, /rollback verification/);

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.equal(auditFiles.length, 2);
      const writtenReceipt = JSON.parse(
        await readFile(
          path.join(auditDir, `${workspaceHit.receiptId}.json`),
          'utf8'
        )
      );
      assert.equal(writtenReceipt.version, 'openclaw-knolo-query-v1');
      assert.equal(writtenReceipt.imageId, 'workspace-pack');
      assert.equal(writtenReceipt.stateRoot, workspaceImage.stateRoot);
      assert.equal(writtenReceipt.queryResult.planRoot, workspaceHit.planRoot);
      assert.equal(
        writtenReceipt.queryResult.resultRoot,
        workspaceHit.resultRoot
      );

      // Export, verify, and cite portable receipt bundle offline.
      const bundlePath = path.join(tmpRoot, 'bundle.json');
      const exp = spawnSync(
        process.execPath,
        [
          cliBin,
          'receipt',
          'export',
          workspaceHit.receiptId,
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
        workspaceImage.bytes
      );
      assert.equal(coreReport.ok, true);
      assert.equal(coreReport.receiptId, workspaceHit.receiptId);
      assert.equal(coreReport.stateRoot, workspaceImage.stateRoot);

      const ver = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'verify', bundlePath, '--pack', workspacePath],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(ver.status, 0, ver.stderr);

      const cite = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'cite', bundlePath, '--pack', workspacePath],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(cite.status, 0, cite.stderr);
      const cited = JSON.parse(cite.stdout);
      assert.equal(cited.version, 'knolo-verified-answer-v1');
      assert.match(cited.bundleSha256, /^sha256-[0-9a-f]{64}$/);
      assert.equal(cited.pack.byteSha256, workspaceSha);
      assert.equal(cited.pack.stateRoot, workspaceImage.stateRoot);

      // Tampered bundle and mismatched pack must fail closed.
      const tamperedBundle = structuredClone(bundle);
      tamperedBundle.receipt.queryResult.resultRoot = `sha256-${'0'.repeat(64)}`;
      assert.throws(() =>
        verifyKnoloReceiptBundleV1(tamperedBundle, workspaceImage.bytes)
      );
      assert.throws(() =>
        verifyKnoloReceiptBundleV1(
          bundle,
          new Uint8Array(workspaceImage.bytes.length)
        )
      );

      const tamperedBundlePath = path.join(tmpRoot, 'tampered-bundle.json');
      await writeFile(
        tamperedBundlePath,
        `${JSON.stringify(tamperedBundle, null, 2)}\n`
      );
      const tamperedVer = spawnSync(
        process.execPath,
        [
          cliBin,
          'receipt',
          'verify',
          tamperedBundlePath,
          '--pack',
          workspacePath,
        ],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.notEqual(tamperedVer.status, 0);

      const wrongPackVer = spawnSync(
        process.execPath,
        [
          cliBin,
          'receipt',
          'verify',
          bundlePath,
          '--pack',
          path.join(glamaDir, 'demo.v5'),
        ],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.notEqual(wrongPackVer.status, 0);

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'firebase-studio',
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

test('firebase-studio stdio MCP fails closed on missing config, tampered pin, and unwritable auditDir', async () => {
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-firebase-studio-neg-')
  );
  try {
    // 1. Missing config exits non-zero before serving.
    const missing = spawnSync(
      process.execPath,
      [mcpBin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    // 2. Tampered sha256 pin exits non-zero before serving.
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const badPinPath = path.join(tmpRoot, 'bad-pin.json');
    await writeFile(
      badPinPath,
      `${JSON.stringify(
        {
          agentId: 'firebase-studio',
          auditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(glamaDir, 'demo.v5'),
              sha256: 'f'.repeat(64),
              stateRoot: glamaPins.stateRoot,
              policyPath: path.join(glamaDir, 'policy.json'),
              agents: ['firebase-studio'],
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

    // 3. Unwritable auditDir fails closed with AUDIT_UNAVAILABLE and returns no hits.
    const blocker = path.join(tmpRoot, 'not-a-directory');
    await writeFile(blocker, 'blocked', 'utf8');
    const blockedConfigPath = path.join(tmpRoot, 'blocked-audit.json');
    await writeFile(
      blockedConfigPath,
      `${JSON.stringify(
        {
          agentId: 'firebase-studio',
          auditDir: path.join(blocker, 'audit'),
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(glamaDir, 'demo.v5'),
              sha256: glamaPins.sha256,
              stateRoot: glamaPins.stateRoot,
              policyPath: path.join(glamaDir, 'policy.json'),
              agents: ['firebase-studio'],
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
        clientInfo: { name: 'firebase-studio-neg', version: '0.1.0' },
      });
      client.notify('notifications/initialized');
      const searchRes = await client.request(2, 'tools/call', {
        name: 'knolo_search',
        arguments: { query: 'rollouts', limit: 1 },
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
