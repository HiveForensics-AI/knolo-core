// Offline smoke test for examples/swe-agent.
// Validates mcp-config.json and knolo-tool.yaml, verifies knolo-query.mjs CLI
// fail-closed guards, confirms MCP server fail-closed checks (missing config,
// relative --config, tampered sha256 pin, tampered image bytes, and unwritable
// auditDir AUDIT_UNAVAILABLE), and runs knolo-query.mjs end-to-end against
// workspace @knolo/mcp over stdio.
// Usage: node examples/swe-agent/smoke.mjs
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
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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

test('swe-agent mcp-config.json, knolo-tool.yaml, and CLI guards fail closed', async () => {
  const config = JSON.parse(
    await readUtf8Strict(path.join(here, 'mcp-config.json'))
  );
  const server = safeOwn(safeOwn(config, 'mcpServers'), 'knolo');
  assert.ok(isPlainRecord(server));
  assert.equal(safeOwn(server, 'command'), 'npx');
  const args = safeOwn(server, 'args');
  assert.ok(
    safeIsArray(args) &&
      args.includes('-y') &&
      args.includes('@knolo/mcp@0.2.7')
  );
  const configFlag = args.indexOf('--config');
  const samplePath = configFlag >= 0 ? args[configFlag + 1] : undefined;
  assert.ok(
    typeof samplePath === 'string' && path.posix.isAbsolute(samplePath)
  );

  const yamlText = await readUtf8Strict(path.join(here, 'knolo-tool.yaml'));
  assert.equal(
    yamlText.includes('env_vars:'),
    false,
    'knolo-tool.yaml must use upstream environment.env, not env_vars'
  );
  for (const marker of [
    '@knolo/mcp@0.2.7',
    'knolo-query.mjs',
    'system_template:',
    'environment:',
    'env:',
    'KNOLO_MCP_CONFIG',
    '/absolute/knolo-mcp.json',
    'A receipt is an integrity check. It does not mean a claim is proven.',
  ]) {
    assert.ok(
      yamlText.includes(marker),
      `knolo-tool.yaml must include ${marker}`
    );
  }

  const cliScript = path.join(here, 'knolo-query.mjs');
  const envNoCfg = { ...process.env };
  delete envNoCfg.KNOLO_MCP_CONFIG;
  const rNoCfg = spawnSync(
    process.execPath,
    [cliScript, '--query', 'enterprise refunds'],
    { cwd: repoRoot, env: envNoCfg, encoding: 'utf8' }
  );
  assert.notEqual(rNoCfg.status, 0);
  assert.match(rNoCfg.stderr, /KNOLO_MCP_CONFIG/);

  const rRelEnv = spawnSync(
    process.execPath,
    [cliScript, '--query', 'enterprise refunds'],
    {
      cwd: repoRoot,
      env: { ...envNoCfg, KNOLO_MCP_CONFIG: 'relative-knolo-mcp.json' },
      encoding: 'utf8',
    }
  );
  assert.notEqual(rRelEnv.status, 0);
  assert.match(rRelEnv.stderr, /KNOLO_MCP_CONFIG/);

  const rNegZero = spawnSync(
    process.execPath,
    [cliScript, '--query', 'enterprise refunds', '--limit', '-0'],
    { cwd: repoRoot, env: envNoCfg, encoding: 'utf8' }
  );
  assert.notEqual(rNegZero.status, 0);
  assert.match(rNegZero.stderr, /--limit/);
});

test('swe-agent smoke verifies fail-closed checks, AUDIT_UNAVAILABLE, and CLI stdio run', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const cliScript = path.join(here, 'knolo-query.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readUtf8Strict(path.join(demoDir, 'pins.json'))
  );
  const pinnedSha256 = safeOwn(pins, 'sha256');
  const pinnedStateRoot = safeOwn(pins, 'stateRoot');

  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-swe-agent-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const buildConfig = (mountOverrides, topOverrides = {}) => ({
      agentId: 'swe-agent',
      auditDir,
      ...topOverrides,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pinnedSha256,
          stateRoot: pinnedStateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['swe-agent'],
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

    // 1. Missing config fails closed.
    const missing = spawnSync(
      process.execPath,
      [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /IMAGE_UNAVAILABLE/);

    // 2. Relative --config fails closed.
    const relative = spawnSync(
      process.execPath,
      [bin, '--config', 'relative-knolo-mcp.json'],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(relative.status, 0);
    assert.match(relative.stderr, /QUERY_INVALID/);

    // 3. Tampered sha256 pin fails closed.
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
    assert.notEqual(badPin.status, 0);
    assert.match(badPin.stderr, /IMAGE_INVALID/);

    // 4. Tampered image bytes fail closed.
    const tamperedImg = path.join(tmpRoot, 'tampered-demo.v5');
    await copyFile(path.join(demoDir, 'demo.v5'), tamperedImg);
    const imgBytes = await readFile(tamperedImg);
    imgBytes[imgBytes.length - 1] ^= 0xff;
    await writeFile(tamperedImg, imgBytes);
    const badBytesPath = path.join(tmpRoot, 'tampered-bytes.json');
    await writeFile(
      badBytesPath,
      `${JSON.stringify(buildConfig({ path: tamperedImg }), null, 2)}\n`
    );
    const badBytes = spawnSync(
      process.execPath,
      [bin, '--config', badBytesPath],
      {
        cwd: repoRoot,
        encoding: 'utf8',
      }
    );
    assert.notEqual(badBytes.status, 0);
    assert.match(badBytes.stderr, /IMAGE_INVALID/);

    // 5. Unwritable auditDir returns AUDIT_UNAVAILABLE and zero hits.
    const unwritableAuditPath = path.join(tmpRoot, 'audit-is-a-file');
    await writeFile(unwritableAuditPath, 'occupied-by-file\n');
    const badAuditPath = path.join(tmpRoot, 'unwritable-audit.json');
    await writeFile(
      badAuditPath,
      `${JSON.stringify(buildConfig({}, { auditDir: unwritableAuditPath }), null, 2)}\n`
    );
    const badAuditCli = spawnSync(
      process.execPath,
      [cliScript, '--query', 'enterprise refunds', '--limit', '3'],
      {
        cwd: repoRoot,
        env: {
          ...process.env,
          KNOLO_MCP_CONFIG: badAuditPath,
          KNOLO_MCP_COMMAND: process.execPath,
          KNOLO_MCP_ARGS: JSON.stringify([bin]),
        },
        encoding: 'utf8',
      }
    );
    assert.notEqual(badAuditCli.status, 0);
    assert.match(badAuditCli.stderr, /AUDIT_UNAVAILABLE/);
    assert.doesNotMatch(badAuditCli.stdout, /Annual enterprise refunds/);

    // 6. End-to-end knolo-query.mjs CLI run over workspace stdio server.
    const cliRun = spawnSync(
      process.execPath,
      [cliScript, '--query', 'enterprise refunds', '--limit', '3'],
      {
        cwd: repoRoot,
        env: {
          ...process.env,
          KNOLO_MCP_CONFIG: configPath,
          KNOLO_MCP_COMMAND: process.execPath,
          KNOLO_MCP_ARGS: JSON.stringify([bin]),
        },
        encoding: 'utf8',
      }
    );
    assert.equal(cliRun.status, 0, `knolo-query.mjs failed: ${cliRun.stderr}`);
    const out = JSON.parse(cliRun.stdout);
    assert.equal(safeOwn(out, 'ok'), true);
    assert.equal(safeOwn(out, 'host'), 'swe-agent');
    assert.equal(safeOwn(out, 'modelCalled'), false);
    assert.deepEqual(safeOwn(out, 'tools'), [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]);
    const topHit = safeOwn(out, 'hits')[0];
    const hitObjectId = safeOwn(topHit, 'objectId');
    const hitReceiptId = safeOwn(topHit, 'receiptId');
    assert.equal(safeOwn(topHit, 'stateRoot'), pinnedStateRoot);
    assert.match(String(hitReceiptId), /^qr_[a-f0-9]{24}$/);
    assert.match(
      String(safeOwn(safeOwn(out, 'citation'), 'content')),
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
    assert.equal(safeOwn(receipt, 'byteSha256'), pinnedSha256);

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'swe-agent',
          tools: safeOwn(out, 'tools'),
          citedObjectId: hitObjectId,
          receiptId: hitReceiptId,
          receiptsWritten: auditFiles.length,
          failClosedChecks: {
            cliGuards: true,
            missingConfig: true,
            relativeConfig: true,
            tamperedPin: true,
            tamperedImageBytes: true,
            unwritableAuditDir: true,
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
