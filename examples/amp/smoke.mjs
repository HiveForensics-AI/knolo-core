// Offline end-to-end smoke test for examples/amp/settings.json.
// Validates Amp's `amp.mcpServers` config schema, verifies startup fail-closed
// behavior, drives the workspace @knolo/mcp stdio server against a temporary
// copy of the pinned examples/glama image (initialize, tools/list,
// knolo_status, knolo_verify, knolo_search, knolo_get, stale stateRoot error,
// and runtime image tamper check), and verifies caller-redacted receipt bundle
// export, verify, cite, and fail-closed tamper rejection.
// Usage: node examples/amp/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  mkdtemp,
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
const toolsDist = path.join(repoRoot, 'packages/knolo-tools/dist/index.js');
const mcpDist = path.join(repoRoot, 'packages/mcp/dist/cli.js');
const coreDist = path.join(repoRoot, 'packages/core/dist/index.js');

for (const requiredFile of [coreDist, toolsDist, mcpDist, mcpBin, cliBin]) {
  assert.ok(
    existsSync(requiredFile),
    `Missing built workspace artifact ${path.relative(repoRoot, requiredFile)}. Run npm run build --workspace @knolo/core && npm run build --workspace @knolo/tools && npm run build --workspace @knolo/mcp first.`
  );
}

const { citeReceiptBundle } = await import(
  new URL('../../packages/knolo-tools/dist/index.js', import.meta.url)
);

const mcpPkg = JSON.parse(
  await readFile(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
);
const settingsRaw = await readFile(path.join(here, 'settings.json'), 'utf8');
const settings = JSON.parse(settingsRaw);

// 1. Validate Amp's `amp.mcpServers` schema and version pin.
assert.deepEqual(
  Object.keys(settings),
  ['amp.mcpServers'],
  'settings.json must use Amp top-level key amp.mcpServers'
);
const servers = settings['amp.mcpServers'];
assert.ok(
  servers && typeof servers === 'object' && !Array.isArray(servers),
  'amp.mcpServers must be an object'
);
assert.deepEqual(
  Object.keys(servers),
  ['knolo'],
  'amp.mcpServers must define only the knolo entry'
);
const server = servers.knolo;
assert.ok(
  server && typeof server === 'object' && !Array.isArray(server),
  'amp.mcpServers.knolo must be an object'
);
for (const key of Object.keys(server)) {
  assert.ok(
    ['command', 'args', 'env'].includes(key),
    `Unexpected non-stdio key in amp.mcpServers.knolo: ${key}`
  );
}
assert.equal(server.command, 'npx', 'Amp example must launch via npx');
assert.ok(
  Array.isArray(server.args) && server.args.length >= 4,
  'Amp example args must include npx flags and --config'
);
assert.equal(server.args[0], '-y', 'Amp example must pass -y to npx');
assert.equal(
  server.args[1],
  `@knolo/mcp@${mcpPkg.version}`,
  `Amp example must pin @knolo/mcp@${mcpPkg.version}`
);
const configFlagIndex = server.args.indexOf('--config');
assert.ok(
  configFlagIndex >= 2 && configFlagIndex + 1 < server.args.length,
  'Amp example must pass --config <absolute-path>'
);
const configPlaceholder = server.args[configFlagIndex + 1];
assert.ok(
  typeof configPlaceholder === 'string' &&
    path.posix.isAbsolute(configPlaceholder),
  'Amp example --config placeholder must be an absolute path'
);
const serializedSettings = JSON.stringify(settings);
assert.equal(
  /https?:\/\/|"url"|"headers"|"port"/i.test(serializedSettings),
  false,
  'Amp stdio config must not declare HTTP URLs, headers, or ports'
);

// Derive server CLI flags directly from the parsed settings.json entry.
function buildServerArgsFromConfig(resolvedConfigPath) {
  const serverFlags = server.args.slice(2);
  const flagIndex = serverFlags.indexOf('--config');
  assert.ok(flagIndex >= 0, 'Parsed server flags must contain --config');
  const nextFlags = [...serverFlags];
  nextFlags[flagIndex + 1] = resolvedConfigPath;
  return nextFlags;
}

function cleanChildEnv() {
  const env = { ...process.env, ...(server.env ?? {}) };
  delete env.KNOLO_MCP_CONFIG;
  return env;
}

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repoRoot,
    env: cleanChildEnv(),
    encoding: 'utf8',
  });
}

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-amp-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const tempImagePath = path.join(tmpRoot, 'demo.v5');
  const tempPolicyPath = path.join(tmpRoot, 'policy.json');
  await copyFile(path.join(demoDir, 'demo.v5'), tempImagePath);
  await copyFile(path.join(demoDir, 'policy.json'), tempPolicyPath);

  const originalImageBytes = await readFile(tempImagePath);
  assert.equal(
    sha256Hex(originalImageBytes),
    pins.sha256,
    'Copied demo.v5 must match examples/glama/pins.json sha256'
  );

  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const validConfig = {
    agentId: 'amp',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: tempImagePath,
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: tempPolicyPath,
        agents: ['amp'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(validConfig, null, 2)}\n`);

  // 2. Startup fail-closed checks: missing config, relative path, bad pin.
  const missingResult = spawnSync(
    process.execPath,
    [
      mcpBin,
      ...buildServerArgsFromConfig(
        path.join(tmpRoot, 'missing-knolo-mcp.json')
      ),
    ],
    { cwd: repoRoot, env: cleanChildEnv(), encoding: 'utf8' }
  );
  assert.notEqual(missingResult.status, 0, 'Missing config must fail closed');
  assert.equal(
    missingResult.stdout.trim(),
    '',
    'Missing config must emit no stdout'
  );

  const relativeResult = spawnSync(
    process.execPath,
    [mcpBin, ...buildServerArgsFromConfig('./relative-knolo-mcp.json')],
    { cwd: repoRoot, env: cleanChildEnv(), encoding: 'utf8' }
  );
  assert.notEqual(
    relativeResult.status,
    0,
    'Relative --config path must fail closed'
  );
  assert.equal(
    relativeResult.stdout.trim(),
    '',
    'Relative config must emit no stdout'
  );

  const badPinConfigPath = path.join(tmpRoot, 'bad-pin-knolo-mcp.json');
  const badPinConfig = {
    ...validConfig,
    mounts: [{ ...validConfig.mounts[0], sha256: '0'.repeat(64) }],
  };
  await writeFile(
    badPinConfigPath,
    `${JSON.stringify(badPinConfig, null, 2)}\n`
  );
  const badPinResult = spawnSync(
    process.execPath,
    [mcpBin, ...buildServerArgsFromConfig(badPinConfigPath)],
    { cwd: repoRoot, env: cleanChildEnv(), encoding: 'utf8' }
  );
  assert.notEqual(badPinResult.status, 0, 'Bad sha256 pin must fail closed');
  assert.equal(
    badPinResult.stdout.trim(),
    '',
    'Bad pin failure must emit no stdout'
  );

  // 3. Drive real @knolo/mcp stdio server using the parsed settings.json args.
  const launchArgs = buildServerArgsFromConfig(configPath);
  const child = spawn(process.execPath, [mcpBin, ...launchArgs], {
    cwd: repoRoot,
    env: cleanChildEnv(),
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stdoutBuf = '';
  let stderrBuf = '';
  const messages = [];
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split(/\r?\n/);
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
      const started = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (Date.now() - started > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(
              `Timed out waiting for MCP response id=${id}. stderr=${stderrBuf}`
            )
          );
        }
      }, 20);
    });

  let receiptId;
  let toolNames;
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'amp-smoke', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    const tools = listResp.result?.tools ?? [];
    toolNames = tools.map((tool) => tool.name).sort();
    assert.deepEqual(
      toolNames,
      ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify'],
      'Server must expose exactly the four core read-only tools'
    );
    for (const tool of tools) {
      assert.equal(
        tool.annotations?.readOnlyHint,
        true,
        `${tool.name} must advertise readOnlyHint: true`
      );
    }

    // knolo_status
    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    });
    const statusResp = await waitForId(3);
    assert.ok(!statusResp.error && !statusResp.result?.isError);
    const statusData =
      statusResp.result.structuredContent ??
      JSON.parse(statusResp.result.content[0].text);
    assert.equal(statusData.mounts.length, 1);
    assert.equal(statusData.mounts[0].imageId, 'glama-demo');
    assert.equal(statusData.mounts[0].status, 'ready');
    assert.equal(statusData.mounts[0].stateRoot, pins.stateRoot);

    // knolo_verify
    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    });
    const verifyResp = await waitForId(4);
    assert.ok(!verifyResp.error && !verifyResp.result?.isError);
    const verifyData =
      verifyResp.result.structuredContent ??
      JSON.parse(verifyResp.result.content[0].text);
    assert.equal(verifyData.results.length, 1);
    assert.equal(verifyData.results[0].valid, true);
    assert.equal(verifyData.results[0].byteSha256, pins.sha256);
    assert.equal(verifyData.results[0].stateRoot, pins.stateRoot);

    // knolo_search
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
    assert.ok(!searchResp.error && !searchResp.result?.isError);
    const searchData =
      searchResp.result.structuredContent ??
      JSON.parse(searchResp.result.content[0].text);
    assert.ok(searchData.hits.length >= 1, 'knolo_search must return hits');
    const hit = searchData.hits[0];
    assert.equal(hit.imageId, 'glama-demo');
    assert.equal(hit.stateRoot, pins.stateRoot);
    assert.match(hit.excerpt, /Annual enterprise refunds/);
    assert.match(hit.receiptId, /^qr_[a-f0-9]{24}$/);
    receiptId = hit.receiptId;

    const auditReceiptPath = path.join(auditDir, `${receiptId}.json`);
    const auditReceipt = JSON.parse(await readFile(auditReceiptPath, 'utf8'));
    assert.equal(auditReceipt.version, 'openclaw-knolo-query-v1');
    assert.equal(auditReceipt.caller?.agentId, 'amp');
    assert.equal(auditReceipt.byteSha256, pins.sha256);
    assert.equal(auditReceipt.stateRoot, pins.stateRoot);

    // knolo_get (valid stateRoot)
    send({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: hit.imageId,
          objectId: hit.objectId,
          stateRoot: hit.stateRoot,
        },
      },
    });
    const getResp = await waitForId(6);
    assert.ok(!getResp.error && !getResp.result?.isError);
    const getData =
      getResp.result.structuredContent ??
      JSON.parse(getResp.result.content[0].text);
    assert.equal(getData.imageId, 'glama-demo');
    assert.equal(getData.objectId, hit.objectId);
    assert.equal(getData.stateRoot, pins.stateRoot);
    assert.match(getData.content, /Annual enterprise refunds/);

    // knolo_get fail-closed on stale stateRoot
    send({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: hit.imageId,
          objectId: hit.objectId,
          stateRoot: `sha256-${'f'.repeat(64)}`,
        },
      },
    });
    const staleGetResp = await waitForId(7);
    assert.equal(staleGetResp.result?.isError, true);
    assert.match(
      staleGetResp.result.content[0]?.text ?? '',
      /STATE_ROOT_MISMATCH/
    );

    // Runtime tamper check: flip a byte in temp demo.v5, confirm knolo_verify
    // fails closed with IMAGE_INVALID, then restore and confirm recovery.
    const tamperedImageBytes = Uint8Array.from(originalImageBytes);
    tamperedImageBytes[tamperedImageBytes.length - 1] ^= 0xff;
    await writeFile(tempImagePath, tamperedImageBytes);

    send({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    });
    const tamperedVerifyResp = await waitForId(8);
    assert.equal(tamperedVerifyResp.result?.isError, true);
    assert.match(
      tamperedVerifyResp.result.content[0]?.text ?? '',
      /IMAGE_INVALID/
    );

    await writeFile(tempImagePath, originalImageBytes);
    send({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    });
    const recoveredVerifyResp = await waitForId(9);
    assert.ok(
      !recoveredVerifyResp.error && !recoveredVerifyResp.result?.isError
    );
  } finally {
    child.stdin.end();
    child.kill();
  }

  // 4. Redacted portable receipt export, verify, cite, and tamper rejection.
  const bundlePath = path.join(tmpRoot, 'amp-redacted.receipt.json');
  const exportRes = runCli([
    'receipt',
    'export',
    receiptId,
    '--config',
    configPath,
    '--redact',
    '--out',
    bundlePath,
  ]);
  assert.equal(
    exportRes.status,
    0,
    `knolo receipt export failed: ${exportRes.stderr}`
  );
  const exportSummary = JSON.parse(exportRes.stdout);
  assert.equal(exportSummary.ok, true);
  assert.equal(exportSummary.redactedCaller, true);

  const rawBundleBytes = await readFile(bundlePath);
  const bundle = JSON.parse(rawBundleBytes.toString('utf8'));
  assert.equal(bundle.version, 'knolo-receipt-bundle-v1');
  assert.equal(bundle.type, 'openclaw-knolo-query-v1');
  assert.equal(bundle.redacted?.caller, true);
  assert.equal(bundle.receipt.caller, undefined);
  assert.equal(bundle.receipt.recordDigest, undefined);
  assert.equal(bundle.pack.byteSha256, pins.sha256);
  assert.equal(bundle.pack.stateRoot, pins.stateRoot);

  const cliVerifyRes = runCli([
    'receipt',
    'verify',
    bundlePath,
    '--pack',
    tempImagePath,
  ]);
  assert.equal(
    cliVerifyRes.status,
    0,
    `knolo receipt verify failed: ${cliVerifyRes.stderr}`
  );
  const cliVerify = JSON.parse(cliVerifyRes.stdout);
  assert.equal(cliVerify.ok, true);
  assert.equal(cliVerify.redactedCaller, true);
  assert.equal(cliVerify.decision, 'allow');
  assert.equal(cliVerify.byteSha256, pins.sha256);
  assert.equal(cliVerify.stateRoot, pins.stateRoot);

  const cliCiteRes = runCli([
    'receipt',
    'cite',
    bundlePath,
    '--pack',
    tempImagePath,
  ]);
  assert.equal(
    cliCiteRes.status,
    0,
    `knolo receipt cite failed: ${cliCiteRes.stderr}`
  );
  const cliCite = JSON.parse(cliCiteRes.stdout);
  assert.equal(cliCite.version, 'knolo-verified-answer-v1');
  assert.equal(cliCite.bundleSha256, `sha256-${sha256Hex(rawBundleBytes)}`);
  assert.equal(cliCite.pack.byteSha256, pins.sha256);
  assert.equal(cliCite.pack.stateRoot, pins.stateRoot);

  // Cross-check @knolo/tools citeReceiptBundle matches CLI output.
  const toolsCitation = citeReceiptBundle(
    bundle,
    originalImageBytes,
    rawBundleBytes
  );
  assert.equal(toolsCitation.report.ok, true);
  assert.equal(toolsCitation.report.redactedCaller, true);
  assert.deepEqual(toolsCitation.answer, cliCite);

  // 5. Fail-closed tamper rejection on bundle payload, rawBundle bytes, and image bytes.
  const tamperedBundle = structuredClone(bundle);
  tamperedBundle.receipt.query = 'tampered query text';
  const tamperedBundlePath = path.join(tmpRoot, 'tampered.receipt.json');
  const tamperedBundleRaw = Buffer.from(
    `${JSON.stringify(tamperedBundle, null, 2)}\n`,
    'utf8'
  );
  await writeFile(tamperedBundlePath, tamperedBundleRaw);

  assert.throws(
    () =>
      citeReceiptBundle(tamperedBundle, originalImageBytes, tamperedBundleRaw),
    'citeReceiptBundle must fail closed on tampered receipt payload'
  );
  const tamperedCliVerify = runCli([
    'receipt',
    'verify',
    tamperedBundlePath,
    '--pack',
    tempImagePath,
  ]);
  assert.notEqual(
    tamperedCliVerify.status,
    0,
    'knolo receipt verify must reject a tampered bundle'
  );

  // Mismatched rawBundle bytes vs parsed bundle must fail closed.
  const mismatchedRaw = Buffer.from(
    `${JSON.stringify({ ...bundle, extra: true })}\n`,
    'utf8'
  );
  assert.throws(
    () => citeReceiptBundle(bundle, originalImageBytes, mismatchedRaw),
    'citeReceiptBundle must fail closed when rawBundle bytes do not match bundle'
  );

  // Tampered image bytes must fail closed.
  const tamperedPackBytes = Uint8Array.from(originalImageBytes);
  tamperedPackBytes[tamperedPackBytes.length - 1] ^= 0xff;
  assert.throws(
    () => citeReceiptBundle(bundle, tamperedPackBytes, rawBundleBytes),
    'citeReceiptBundle must fail closed on tampered image bytes'
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        host: 'amp',
        configKey: 'amp.mcpServers',
        mcpPackagePin: `@knolo/mcp@${mcpPkg.version}`,
        tools: toolNames,
        receiptId,
        redactedCaller: true,
        bundleSha256: cliCite.bundleSha256,
        startupFailClosed: {
          missingConfig: true,
          relativeConfig: true,
          badPin: true,
        },
        runtimeChecks: {
          staleStateRootRejected: true,
          tamperedImageVerifyRejected: true,
          tamperedBundleRejected: true,
          mismatchedRawBundleRejected: true,
          tamperedPackCiteRejected: true,
        },
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
