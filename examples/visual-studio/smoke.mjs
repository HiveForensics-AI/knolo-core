// Offline smoke test for examples/visual-studio/.mcp.json.
// Validates the Visual Studio .mcp.json servers schema, runs the workspace
// @knolo/mcp stdio server against the pinned examples/glama image, checks
// initialize, tools/list, knolo_status, knolo_verify, knolo_search, knolo_get,
// portable receipt export/verify/cite, and confirms fail-closed boundaries.
// Usage: node examples/visual-studio/smoke.mjs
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
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const EXPECTED_MCP_PACKAGE = '@knolo/mcp@0.2.5';

export async function validateVisualStudioConfig(
  configPath = path.join(here, '.mcp.json')
) {
  const raw = await readFile(configPath, 'utf8');
  assert.doesNotMatch(
    raw,
    /:\/\//,
    'Visual Studio config must not reference remote URLs'
  );
  assert.doesNotMatch(
    raw,
    /\bsse\b/i,
    'Visual Studio config must use local stdio, not SSE'
  );

  const example = JSON.parse(raw);
  const server = example?.servers?.knolo;
  assert.ok(server, '.mcp.json must define servers.knolo');
  assert.equal(
    server.type,
    'stdio',
    'Visual Studio example must declare stdio transport'
  );
  assert.equal(server.command, 'npx', 'Visual Studio example must start npx');
  assert.ok(
    Array.isArray(server.args) &&
      server.args.includes('-y') &&
      server.args.includes(EXPECTED_MCP_PACKAGE),
    `Visual Studio example must pin ${EXPECTED_MCP_PACKAGE}`
  );
  const configFlag = server.args.indexOf('--config');
  const exampleConfig = server.args[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof exampleConfig === 'string' &&
      path.posix.isAbsolute(exampleConfig),
    'Visual Studio --config path must be absolute'
  );
  return example;
}

export async function runVisualStudioSmoke() {
  await validateVisualStudioConfig();

  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );
  const demoImage = path.join(demoDir, 'demo.v5');
  const demoPolicy = path.join(demoDir, 'policy.json');

  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-visualstudio-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'visual-studio',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: demoImage,
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: demoPolicy,
          agents: ['visual-studio'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    // Fail-closed 1: missing config path must exit non-zero before serving.
    const missing = spawnSync(
      process.execPath,
      [mcpBin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    // Fail-closed 2: relative config path must exit non-zero before serving.
    const relative = spawnSync(
      process.execPath,
      [mcpBin, '--config', 'relative-knolo-mcp.json'],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(
      relative.status,
      0,
      'relative --config path must fail closed'
    );

    // Fail-closed 3: unlisted agentId must exit non-zero before serving.
    const unlistedConfigPath = path.join(tmpRoot, 'unlisted-knolo-mcp.json');
    await writeFile(
      unlistedConfigPath,
      `${JSON.stringify({ ...config, agentId: 'unlisted-agent' }, null, 2)}\n`
    );
    const unlisted = spawnSync(
      process.execPath,
      [mcpBin, '--config', unlistedConfigPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(unlisted.status, 0, 'unlisted agentId must fail closed');

    // Fail-closed 4: tampered image bytes against pinned sha256 must fail closed.
    const tamperedImage = path.join(tmpRoot, 'tampered.v5');
    await copyFile(demoImage, tamperedImage);
    const tamperedBytes = Buffer.from(await readFile(tamperedImage));
    tamperedBytes[tamperedBytes.length - 1] ^= 0xff;
    await writeFile(tamperedImage, tamperedBytes);
    const tamperedConfigPath = path.join(tmpRoot, 'tampered-knolo-mcp.json');
    await writeFile(
      tamperedConfigPath,
      `${JSON.stringify(
        {
          ...config,
          mounts: [{ ...config.mounts[0], path: tamperedImage }],
        },
        null,
        2
      )}\n`
    );
    const tampered = spawnSync(
      process.execPath,
      [mcpBin, '--config', tamperedConfigPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(tampered.status, 0, 'tampered image pin must fail closed');

    // Drive the local workspace MCP server over stdio.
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

    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'visual-studio-smoke', version: '0.0.0' },
        },
      });
      const initResp = await waitForId(1);
      assert.equal(initResp.result?.serverInfo?.name, 'knolo');

      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listResp = await waitForId(2);
      const tools = listResp.result?.tools ?? [];
      const toolNames = tools.map((t) => t.name).sort();
      for (const name of [
        'knolo_get',
        'knolo_search',
        'knolo_status',
        'knolo_verify',
      ]) {
        assert.ok(toolNames.includes(name), `missing tool ${name}`);
        const entry = tools.find((t) => t.name === name);
        assert.equal(
          entry?.annotations?.readOnlyHint,
          true,
          `${name} must advertise readOnlyHint`
        );
      }

      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      const statusResp = await waitForId(3);
      assert.ok(!statusResp.error, 'knolo_status should succeed');
      assert.notEqual(statusResp.result?.isError, true);
      const statusPayload = statusResp.result?.structuredContent;
      assert.equal(statusPayload?.mounts?.[0]?.imageId, 'glama-demo');
      assert.equal(statusPayload?.mounts?.[0]?.status, 'ready');
      assert.equal(statusPayload?.mounts?.[0]?.stateRoot, pins.stateRoot);

      send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
      });
      const verifyResp = await waitForId(4);
      assert.ok(!verifyResp.error, 'knolo_verify should succeed');
      assert.notEqual(verifyResp.result?.isError, true);
      assert.equal(
        verifyResp.result?.structuredContent?.results?.[0]?.valid,
        true
      );
      assert.equal(
        verifyResp.result?.structuredContent?.results?.[0]?.byteSha256,
        pins.sha256
      );

      send({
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
      const searchResp = await waitForId(5);
      assert.ok(!searchResp.error, 'knolo_search should succeed');
      assert.notEqual(searchResp.result?.isError, true);
      const searchPayload = searchResp.result?.structuredContent;
      const receiptId = searchPayload?.receipts?.[0]?.receiptId ?? '';
      assert.match(
        receiptId,
        /^qr_[a-f0-9]{24}$/,
        'search must return a qr_ receipt id'
      );
      assert.ok(
        Array.isArray(searchPayload?.hits) && searchPayload.hits.length >= 1,
        'search must return at least one hit'
      );
      const firstHit = searchPayload.hits[0];

      // Read the exact evidence chunk returned by search.
      send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: firstHit.imageId,
            objectId: firstHit.objectId,
            stateRoot: firstHit.stateRoot,
          },
        },
      });
      const getResp = await waitForId(6);
      assert.ok(!getResp.error, 'knolo_get should succeed');
      assert.notEqual(getResp.result?.isError, true);
      assert.match(
        getResp.result?.structuredContent?.content ?? '',
        /30 days/,
        'knolo_get must return the matched refunds evidence content'
      );

      // Fail-closed 5: knolo_get with a mismatched stateRoot must return isError.
      send({
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: firstHit.imageId,
            objectId: firstHit.objectId,
            stateRoot: `sha256-${'0'.repeat(64)}`,
          },
        },
      });
      const badRootResp = await waitForId(7);
      assert.equal(
        badRootResp.result?.isError,
        true,
        'knolo_get with mismatched stateRoot must fail closed'
      );

      // Verify receipt file written to auditDir.
      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.ok(
        auditFiles.length >= 1,
        'auditDir must contain a qr_ receipt file'
      );
      const receiptRecord = JSON.parse(
        await readFile(path.join(auditDir, `${receiptId}.json`), 'utf8')
      );
      assert.equal(receiptRecord.version, 'openclaw-knolo-query-v1');

      // Export redacted portable receipt bundle, verify, and cite offline via CLI.
      const bundlePath = path.join(tmpRoot, 'visualstudio.receipt.json');
      const exported = spawnSync(
        process.execPath,
        [
          cliBin,
          'receipt',
          'export',
          receiptId,
          '--config',
          configPath,
          '--redact',
          '--out',
          bundlePath,
        ],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(
        exported.status,
        0,
        `knolo receipt export failed: ${exported.stderr}`
      );
      const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
      assert.equal(bundle.version, 'knolo-receipt-bundle-v1');
      assert.equal(bundle.redacted?.caller, true);
      assert.equal(bundle.record?.caller, undefined);

      const verified = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'verify', bundlePath, '--pack', demoImage],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(
        verified.status,
        0,
        `knolo receipt verify failed: ${verified.stderr}`
      );

      const cited = spawnSync(
        process.execPath,
        [cliBin, 'receipt', 'cite', bundlePath, '--pack', demoImage],
        { cwd: repoRoot, encoding: 'utf8' }
      );
      assert.equal(
        cited.status,
        0,
        `knolo receipt cite failed: ${cited.stderr}`
      );
      const citation = JSON.parse(cited.stdout);
      assert.equal(citation.version, 'knolo-verified-answer-v1');
      assert.equal(citation.pack?.stateRoot, pins.stateRoot);

      return {
        ok: true,
        host: 'visual-studio',
        modelCalled: false,
        tools: toolNames,
        receiptId,
        receiptsWritten: auditFiles.length,
        receiptBundleVerified: true,
        citationVersion: citation.version,
        failClosedChecks: {
          missingConfig: true,
          relativeConfig: true,
          unlistedAgent: true,
          tamperedImagePin: true,
          mismatchedStateRoot: true,
        },
      };
    } finally {
      child.stdin.end();
      child.kill();
    }
  } finally {
    await rm(tmpRoot, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 50,
    });
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const summary = await runVisualStudioSmoke();
  console.log(JSON.stringify(summary, null, 2));
}
