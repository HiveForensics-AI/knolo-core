// Offline smoke test for examples/trigger-dev.
// Validates mcp.json and trigger-task.ts, verifies fail-closed payload guards
// in knolo-task.mjs (including -0 limit and revoked Proxy rejection), confirms
// fail-closed startup on missing config, relative --config path, tampered
// sha256 pin, and tampered image bytes, and executes createKnoloTriggerTask
// end-to-end against workspace @knolo/mcp over stdio.
// Usage: node examples/trigger-dev/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
import {
  createKnoloTriggerTask,
  PINNED_MCP_PACKAGE,
  RECEIPT_DISCLAIMER,
  runKnoloSearchOverStdio,
  validateTaskPayload,
} from './knolo-task.mjs';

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

test('trigger-dev mcp.json and trigger-task.ts pin @knolo/mcp@0.2.7', async () => {
  assert.equal(PINNED_MCP_PACKAGE, '@knolo/mcp@0.2.7');
  const example = JSON.parse(await readUtf8Strict(path.join(here, 'mcp.json')));
  const servers = safeOwn(example, 'mcpServers');
  const server = safeOwn(servers, 'knolo');
  assert.ok(isPlainRecord(server), 'mcp.json must define mcpServers.knolo');
  assert.equal(safeOwn(server, 'command'), 'npx', 'command must be npx');
  const args = safeOwn(server, 'args');
  assert.ok(
    safeIsArray(args) &&
      args.includes('-y') &&
      args.includes('@knolo/mcp@0.2.7'),
    'mcp.json args must pin @knolo/mcp@0.2.7'
  );
  const configFlag = args.indexOf('--config');
  const sampleConfigPath = configFlag >= 0 ? args[configFlag + 1] : undefined;
  assert.ok(
    typeof sampleConfigPath === 'string' &&
      path.posix.isAbsolute(sampleConfigPath),
    'Trigger.dev --config path must be an absolute POSIX path'
  );

  const taskTs = await readUtf8Strict(path.join(here, 'trigger-task.ts'));
  for (const marker of [
    '@knolo/mcp@0.2.7',
    '@trigger.dev/sdk',
    'createKnoloTriggerTask',
    'knolo-verified-search',
    'KNOLO_MCP_CONFIG',
  ]) {
    assert.ok(
      taskTs.includes(marker),
      `trigger-task.ts must include ${marker}`
    );
  }
});

test('trigger-dev knolo-task.mjs rejects malformed, -0, and revoked-proxy payloads', async () => {
  assert.throws(
    () => validateTaskPayload({ query: '   ' }),
    /query must be a non-empty string/
  );
  assert.throws(
    () => validateTaskPayload({ query: 'refunds', limit: -0 }),
    /limit must be a positive safe integer/
  );
  assert.throws(
    () => validateTaskPayload({ query: 'refunds', limit: 0 }),
    /limit must be a positive safe integer/
  );
  assert.throws(
    () => validateTaskPayload({ query: 'refunds', limit: 1.5 }),
    /limit must be a positive safe integer/
  );
  assert.throws(
    () => validateTaskPayload({ query: 'refunds', imageIds: [] }),
    /imageIds must have between 1 and 64 items/
  );

  const revoked = Proxy.revocable({ query: 'refunds' }, {});
  revoked.revoke();
  assert.throws(
    () => validateTaskPayload(revoked.proxy),
    /Invalid payload: expected a plain object/
  );

  await assert.rejects(
    () =>
      runKnoloSearchOverStdio({
        configPath: 'relative-knolo-mcp.json',
        payload: { query: 'enterprise refunds' },
      }),
    /configPath must be an absolute path/
  );
});

test('trigger-dev smoke verifies fail-closed startup and offline task stdio run', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readUtf8Strict(path.join(demoDir, 'pins.json'))
  );
  const pinnedSha256 = safeOwn(pins, 'sha256');
  const pinnedStateRoot = safeOwn(pins, 'stateRoot');
  assert.equal(typeof pinnedSha256, 'string');
  assert.equal(typeof pinnedStateRoot, 'string');

  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-trigger-dev-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const buildConfig = (mountOverrides) => ({
      agentId: 'trigger-dev',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pinnedSha256,
          stateRoot: pinnedStateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['trigger-dev'],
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
    assert.match(missing.stderr, /IMAGE_UNAVAILABLE/);

    // 2. Relative --config path must fail closed.
    const relative = spawnSync(
      process.execPath,
      [bin, '--config', 'relative-knolo-mcp.json'],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(relative.status, 0, 'relative config must exit non-zero');
    assert.match(relative.stderr, /QUERY_INVALID/);

    // 3. Tampered sha256 pin must fail closed before serving.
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
    assert.match(badPin.stderr, /IMAGE_INVALID/);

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
    assert.match(badBytes.stderr, /IMAGE_INVALID/);

    // 5. Execute Trigger.dev task adapter offline against workspace MCP server.
    const localDefineTask = (definition) => definition;
    const taskDef = createKnoloTriggerTask(localDefineTask, {
      id: 'knolo-verified-search',
      configPath,
      command: process.execPath,
      args: [bin],
      cwd: repoRoot,
    });
    assert.equal(safeOwn(taskDef, 'id'), 'knolo-verified-search');

    const output = await taskDef.run(
      {
        query: 'enterprise refunds',
        imageIds: ['glama-demo'],
        limit: 3,
        fetchCitation: true,
      },
      { ctx: { run: { id: 'run_offline_smoke_1' } } }
    );

    assert.equal(safeOwn(output, 'host'), 'trigger-dev');
    assert.equal(safeOwn(output, 'modelCalled'), false);
    assert.equal(safeOwn(output, 'triggerRunId'), 'run_offline_smoke_1');
    assert.equal(safeOwn(output, 'receiptDisclaimer'), RECEIPT_DISCLAIMER);
    assert.deepEqual(safeOwn(output, 'tools'), [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]);

    const verifyResults = safeOwn(output, 'verifyResults');
    assert.ok(
      safeIsArray(verifyResults) &&
        verifyResults.length === 1 &&
        safeOwn(verifyResults[0], 'valid') === true &&
        safeOwn(verifyResults[0], 'byteSha256') === pinnedSha256
    );

    const hits = safeOwn(output, 'hits');
    assert.ok(safeIsArray(hits) && hits.length >= 1);
    const topHit = hits[0];
    const hitObjectId = safeOwn(topHit, 'objectId');
    const hitReceiptId = safeOwn(topHit, 'receiptId');
    assert.equal(safeOwn(topHit, 'imageId'), 'glama-demo');
    assert.equal(safeOwn(topHit, 'stateRoot'), pinnedStateRoot);
    assert.match(String(hitReceiptId), /^qr_[a-f0-9]{24}$/);
    assert.match(
      String(safeOwn(topHit, 'excerpt')),
      /Annual enterprise refunds/
    );

    const citation = safeOwn(output, 'citation');
    assert.ok(isPlainRecord(citation), 'task output must include citation');
    assert.equal(safeOwn(citation, 'objectId'), hitObjectId);
    assert.match(
      String(safeOwn(citation, 'content')),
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
    assert.equal(safeOwn(receipt, 'receiptId'), hitReceiptId);
    assert.equal(safeOwn(receipt, 'byteSha256'), pinnedSha256);
    assert.equal(safeOwn(receipt, 'stateRoot'), pinnedStateRoot);
    assert.match(
      String(safeOwn(receipt, 'recordDigest')),
      /^sha256-[a-f0-9]{64}$/
    );

    // 6. Verify createKnoloTriggerTask falls back to process.env.KNOLO_MCP_CONFIG
    //    when options.configPath is omitted (process.env has an exotic prototype in Node).
    let prevEnvConfig;
    try {
      prevEnvConfig = Object.prototype.hasOwnProperty.call(
        process.env,
        'KNOLO_MCP_CONFIG'
      )
        ? process.env.KNOLO_MCP_CONFIG
        : undefined;
    } catch {
      prevEnvConfig = undefined;
    }
    try {
      process.env.KNOLO_MCP_CONFIG = 'relative-env-knolo-mcp.json';
      const envTaskDef = createKnoloTriggerTask(localDefineTask, {
        id: 'knolo-verified-search-env',
        command: process.execPath,
        args: [bin],
        cwd: repoRoot,
      });
      await assert.rejects(
        () => envTaskDef.run({ query: 'enterprise refunds', limit: 3 }, {}),
        /configPath must be an absolute path/
      );

      process.env.KNOLO_MCP_CONFIG = configPath;
      const envOutput = await envTaskDef.run(
        {
          query: 'enterprise refunds',
          imageIds: ['glama-demo'],
          limit: 3,
          fetchCitation: true,
        },
        { ctx: { run: { id: 'run_offline_env_2' } } }
      );
      assert.equal(safeOwn(envOutput, 'triggerRunId'), 'run_offline_env_2');
      const envHits = safeOwn(envOutput, 'hits');
      assert.ok(safeIsArray(envHits) && envHits.length >= 1);
      assert.match(
        String(safeOwn(envHits[0], 'receiptId')),
        /^qr_[a-f0-9]{24}$/
      );
      assert.match(
        String(safeOwn(safeOwn(envOutput, 'citation'), 'content')),
        /Annual enterprise refunds are available within 30 days\./
      );
    } finally {
      if (prevEnvConfig === undefined) {
        delete process.env.KNOLO_MCP_CONFIG;
      } else {
        process.env.KNOLO_MCP_CONFIG = prevEnvConfig;
      }
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'trigger-dev',
          taskId: safeOwn(taskDef, 'id'),
          tools: safeOwn(output, 'tools'),
          citedObjectId: hitObjectId,
          receiptId: hitReceiptId,
          receiptsWritten: auditFiles.length,
          failClosedChecks: {
            missingConfig: true,
            relativeConfig: true,
            tamperedPin: true,
            tamperedImageBytes: true,
            payloadGuards: true,
            envConfigFallback: true,
          },
        },
        null,
        2
      )
    );
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
