// Offline smoke tests for examples/fastgpt (References #294).
// Validates mcp-config.json (@knolo/mcp@0.2.7) and workflow-toolset.json,
// runs the workspace @knolo/mcp stdio server against the pinned examples/glama
// V5 Knowledge Image (initialize, tools/list, knolo_status, knolo_verify,
// knolo_search + on-disk qr_ receipt, knolo_get), and confirms missing config,
// relative config, tampered image bytes, tampered sha256 pin, tampered
// stateRoot pin, and unwritable auditDir all fail closed.
//
// Usage: node --test examples/fastgpt/smoke.mjs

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

const RECEIPT_INTEGRITY_DISCLAIMER =
  'A receipt is an integrity check; it does not mean a claim is proven.';
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const RECEIPT_ID_RE = /^qr_[a-f0-9]{24}$/;

function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function assertPositiveSafeInt(value, label) {
  if (
    typeof value !== 'number' ||
    Object.is(value, -0) ||
    !Number.isSafeInteger(value) ||
    value < 1
  ) {
    throw new RangeError(`${label} must be a positive safe integer.`);
  }
  return value;
}

function isPlainObjectSafe(value) {
  if (value === null || value === undefined || typeof value !== 'object') {
    return false;
  }
  let proto;
  try {
    if (Array.isArray(value)) return false;
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  for (const probe of [
    () => Date.prototype.getTime.call(value),
    () => Map.prototype.has.call(value, undefined),
    () => Set.prototype.has.call(value, undefined),
    () => RegExp.prototype.exec.call(value, ''),
  ]) {
    try {
      probe();
      return false;
    } catch {
      // Not this exotic built-in brand.
    }
  }
  return true;
}

function ownPropSafe(obj, key) {
  try {
    return Object.hasOwn(obj, key) ? obj[key] : undefined;
  } catch {
    throw new TypeError('mcp-config.json object is not readable.');
  }
}

function validateFastGptConfigShape(rawConfig) {
  if (!isPlainObjectSafe(rawConfig)) {
    throw new TypeError('mcp-config.json root must be a plain object.');
  }
  const servers = ownPropSafe(rawConfig, 'mcpServers');
  if (!isPlainObjectSafe(servers)) {
    throw new TypeError('mcp-config.json must define mcpServers.');
  }
  const server = ownPropSafe(servers, 'knolo');
  if (!isPlainObjectSafe(server)) {
    throw new TypeError('mcp-config.json must define mcpServers.knolo.');
  }
  const command = ownPropSafe(server, 'command');
  const args = ownPropSafe(server, 'args');
  if (!server || typeof server !== 'object' || safeIsArray(server)) {
    throw new TypeError('mcp-config.json must define mcpServers.knolo.');
  }
  if (command !== 'npx') {
    throw new Error('mcpServers.knolo.command must be "npx".');
  }
  if (!safeIsArray(args) || !args.includes('@knolo/mcp@0.2.7')) {
    throw new Error('mcpServers.knolo.args must pin "@knolo/mcp@0.2.7".');
  }
  const flagIndex = args.indexOf('--config');
  const configArg = flagIndex >= 0 ? args[flagIndex + 1] : undefined;
  if (
    flagIndex < 0 ||
    typeof configArg !== 'string' ||
    !path.posix.isAbsolute(configArg)
  ) {
    throw new Error('mcpServers.knolo.args --config must be an absolute path.');
  }
  return { command, args, configArg };
}

async function runMcpStdio(configPath, calls) {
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
      if (trimmed.startsWith('{')) {
        messages.push(JSON.parse(trimmed));
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  const waitForId = (id, timeoutMs = 30000) =>
    new Promise((resolve, reject) => {
      const started = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (child.exitCode !== null) {
          clearInterval(timer);
          reject(
            new Error(
              `MCP server exited early (${child.exitCode}) waiting for id ${id}: ${stderrBuf}`
            )
          );
          return;
        }
        if (Date.now() - started > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(`Timeout waiting for MCP response id ${id}: ${stderrBuf}`)
          );
        }
      }, 25);
    });

  const responses = [];
  try {
    for (const call of calls) {
      child.stdin.write(`${JSON.stringify(call)}\n`);
      if (call.id !== undefined) {
        responses.push(await waitForId(call.id));
      }
    }
    return { responses, stderr: stderrBuf };
  } finally {
    child.stdin.end();
    child.kill();
  }
}

test('FastGPT mcp-config.json and workflow-toolset.json match pinned @knolo/mcp@0.2.7 contract', async () => {
  const mcpConfig = JSON.parse(
    await readFile(path.join(here, 'mcp-config.json'), 'utf8')
  );
  const validated = validateFastGptConfigShape(mcpConfig);
  assert.equal(validated.command, 'npx');
  assert.ok(validated.args.includes('@knolo/mcp@0.2.7'));

  const toolset = JSON.parse(
    await readFile(path.join(here, 'workflow-toolset.json'), 'utf8')
  );
  assert.equal(toolset.transport, 'stdio');
  assert.equal(toolset.server, 'knolo');
  assert.equal(toolset.package, '@knolo/mcp@0.2.7');
  assert.equal(toolset.model, '');
  assert.equal(toolset.apiKey, '');
  assert.equal(toolset.disclaimer, RECEIPT_INTEGRITY_DISCLAIMER);
  assert.deepEqual([...toolset.tools].sort(), [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]);

  // Proxy-safe and -0-safe validation checks.
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => validateFastGptConfigShape(revoked), TypeError);
  assert.throws(() => validateFastGptConfigShape(new Date()), TypeError);
  assert.throws(
    () =>
      validateFastGptConfigShape(
        Object.create({ mcpServers: mcpConfig.mcpServers })
      ),
    TypeError
  );
  for (const invalid of [
    -0,
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '2',
  ]) {
    assert.throws(() => assertPositiveSafeInt(invalid, 'limit'), RangeError);
  }
});

test('FastGPT stdio MCP integration searches pinned demo image, writes verified receipt, and supports knolo_get', async (t) => {
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-fastgpt-smoke-'));
  t.after(() => rm(tmpRoot, { recursive: true, force: true }));

  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'fastgpt',
        auditDir,
        mounts: [
          {
            id: 'glama-demo',
            path: path.join(demoDir, 'demo.v5'),
            sha256: pins.sha256,
            stateRoot: pins.stateRoot,
            policyPath: path.join(demoDir, 'policy.json'),
            agents: ['fastgpt'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const searchLimit = assertPositiveSafeInt(2, 'limit');
  const session = await runMcpStdio(configPath, [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'fastgpt-smoke', version: '1.0.0' },
      },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    },
    {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    },
    {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: searchLimit },
      },
    },
  ]);

  const [initResp, listResp, statusResp, verifyResp, searchResp] =
    session.responses;
  assert.ok(initResp.result?.protocolVersion);
  assert.deepEqual(listResp.result.tools.map((tool) => tool.name).sort(), [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]);

  const statusData = JSON.parse(statusResp.result.content[0].text);
  assert.equal(statusData.mounts[0].imageId, 'glama-demo');
  assert.equal(statusData.mounts[0].status, 'ready');
  assert.equal(statusData.mounts[0].stateRoot, pins.stateRoot);

  const verifyData = JSON.parse(verifyResp.result.content[0].text);
  assert.equal(verifyData.results[0].valid, true);
  assert.equal(verifyData.results[0].byteSha256, pins.sha256);
  assert.equal(verifyData.results[0].stateRoot, pins.stateRoot);

  const searchData = JSON.parse(searchResp.result.content[0].text);
  assert.ok(searchData.hits.length >= 1);
  const firstHit = searchData.hits[0];
  assert.match(firstHit.excerpt, /30 days/i);
  assert.match(firstHit.receiptId, RECEIPT_ID_RE);

  const auditFiles = await readdir(auditDir);
  assert.ok(auditFiles.includes(`${firstHit.receiptId}.json`));
  const receiptRecord = JSON.parse(
    await readFile(path.join(auditDir, `${firstHit.receiptId}.json`), 'utf8')
  );
  assert.equal(receiptRecord.receiptId, firstHit.receiptId);
  assert.equal(receiptRecord.stateRoot, pins.stateRoot);
  assert.equal(receiptRecord.caller.agentId, 'fastgpt');

  // Verify knolo_get returns full chunk text pinned to the search stateRoot.
  const getSession = await runMcpStdio(configPath, [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'fastgpt-smoke', version: '1.0.0' },
      },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: 'glama-demo',
          objectId: firstHit.objectId,
          stateRoot: firstHit.stateRoot,
        },
      },
    },
  ]);
  const getData = JSON.parse(getSession.responses[1].result.content[0].text);
  assert.equal(getData.objectId, firstHit.objectId);
  assert.equal(getData.stateRoot, pins.stateRoot);
  assert.match(getData.content, /Annual enterprise refunds/i);
});

test('FastGPT stdio MCP fails closed on missing/relative config, tampered image/pins, and unwritable auditDir', async (t) => {
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-fastgpt-fail-'));
  t.after(() => rm(tmpRoot, { recursive: true, force: true }));

  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });

  // 1. Missing --config
  const missing = spawnSync(
    process.execPath,
    [mcpBin, '--config', path.join(tmpRoot, 'does-not-exist.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  // 2. Relative --config
  const relative = spawnSync(
    process.execPath,
    [mcpBin, '--config', 'relative/knolo-mcp.json'],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(relative.status, 0, 'relative config must fail closed');

  // 3. Tampered image bytes
  const tamperedV5 = path.join(tmpRoot, 'tampered.v5');
  await copyFile(path.join(demoDir, 'demo.v5'), tamperedV5);
  const raw = await readFile(tamperedV5);
  raw[raw.length - 1] ^= 1;
  await writeFile(tamperedV5, raw);

  const writeCfg = async (name, mountOverride, customAuditDir = auditDir) => {
    const fp = path.join(tmpRoot, name);
    await writeFile(
      fp,
      `${JSON.stringify(
        {
          agentId: 'fastgpt',
          auditDir: customAuditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(demoDir, 'demo.v5'),
              sha256: pins.sha256,
              stateRoot: pins.stateRoot,
              policyPath: path.join(demoDir, 'policy.json'),
              agents: ['fastgpt'],
              principal: 'mcp:reader',
              ...mountOverride,
            },
          ],
        },
        null,
        2
      )}\n`
    );
    return fp;
  };

  const tamperedBytesCfg = await writeCfg('tampered-bytes.json', {
    path: tamperedV5,
  });
  const resBytes = spawnSync(
    process.execPath,
    [mcpBin, '--config', tamperedBytesCfg],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(resBytes.status, 0, 'tampered image bytes must fail closed');

  // 4. Tampered sha256 pin
  const badSha =
    pins.sha256.slice(0, -1) + (pins.sha256.endsWith('0') ? '1' : '0');
  const badShaCfg = await writeCfg('tampered-sha.json', { sha256: badSha });
  const resSha = spawnSync(process.execPath, [mcpBin, '--config', badShaCfg], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.notEqual(resSha.status, 0, 'tampered sha256 pin must fail closed');

  // 5. Tampered stateRoot pin
  const badRoot =
    pins.stateRoot.slice(0, -1) + (pins.stateRoot.endsWith('0') ? '1' : '0');
  const badRootCfg = await writeCfg('tampered-root.json', {
    stateRoot: badRoot,
  });
  const resRoot = spawnSync(
    process.execPath,
    [mcpBin, '--config', badRootCfg],
    {
      cwd: repoRoot,
      encoding: 'utf8',
    }
  );
  assert.notEqual(resRoot.status, 0, 'tampered stateRoot pin must fail closed');

  // 6. Unwritable auditDir -> AUDIT_UNAVAILABLE
  const blockingFile = path.join(tmpRoot, 'blocking-file');
  await writeFile(blockingFile, 'not a dir\n');
  const blockedCfg = await writeCfg('blocked-audit.json', {}, blockingFile);
  const blockedSession = await runMcpStdio(blockedCfg, [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'fastgpt-smoke', version: '1.0.0' },
      },
    },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 2 },
      },
    },
  ]);
  assert.match(
    JSON.stringify(blockedSession.responses[1]),
    /AUDIT_UNAVAILABLE/
  );
});

test('FastGPT README and integration doc pin @knolo/mcp@0.2.7 and include integrity disclaimer', async () => {
  const readme = await readFile(path.join(here, 'README.md'), 'utf8');
  const doc = await readFile(
    path.join(repoRoot, 'docs/integrations/fastgpt.md'),
    'utf8'
  );
  for (const text of [readme, doc]) {
    assert.match(text, /@knolo\/mcp@0\.2\.7/);
    assert.match(
      text,
      /A receipt is an integrity check; it does not mean a claim is proven\./
    );
  }
});
