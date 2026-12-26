// Offline smoke test for examples/jan/mcp_config.json.
// Validates the Jan Desktop & Jan Agent CLI MCP config shape against Jan's
// extract_command_args / extract_active_status rules, runs the workspace
// @knolo/mcp stdio server against the pinned examples/glama image, exercises
// initialize, tools/list, knolo_status, knolo_verify, knolo_search, knolo_get,
// verifies knolo receipt export / verify / cite, and confirms missing configs
// and tampered receipt bundles fail closed.
// Usage: node examples/jan/smoke.mjs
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
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

/**
 * Mirrors Jan's `extract_command_args` in `src-tauri/src/core/mcp/models.rs`.
 * Returns null if the server entry does not satisfy Jan's stdio parser.
 */
function parseJanStdioEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const transport = typeof entry.type === 'string' ? entry.type : undefined;
  if (transport === 'http' || transport === 'sse') return null;
  if (typeof entry.command !== 'string' || entry.command.length === 0) {
    return null;
  }
  if (
    !Array.isArray(entry.args) ||
    !entry.args.every((item) => typeof item === 'string')
  ) {
    return null;
  }
  const env = entry.env === undefined ? {} : entry.env;
  if (!env || typeof env !== 'object' || Array.isArray(env)) return null;
  const headers = entry.headers === undefined ? {} : entry.headers;
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) {
    return null;
  }
  return {
    transportType: transport ?? null,
    command: entry.command,
    args: entry.args,
    env,
    headers,
  };
}

/**
 * Mirrors Jan's `extract_active_status` in `src-tauri/src/core/mcp/models.rs`.
 */
function parseJanActiveStatus(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  return typeof entry.active === 'boolean' ? entry.active : null;
}

// Negative parser checks to ensure our validator enforces Jan's exact rules.
assert.equal(parseJanStdioEntry({ args: [] }), null);
assert.equal(parseJanStdioEntry({ command: '', args: [] }), null);
assert.equal(parseJanStdioEntry({ command: 'npx' }), null);
assert.equal(parseJanStdioEntry({ command: 'npx', args: [123] }), null);
assert.equal(parseJanStdioEntry({ command: 'npx', args: [], env: [] }), null);
assert.equal(
  parseJanStdioEntry({ command: 'npx', args: [], headers: [] }),
  null
);
assert.equal(
  parseJanStdioEntry({ type: 'http', command: 'npx', args: [] }),
  null
);
assert.equal(
  parseJanStdioEntry({ type: 'sse', command: 'npx', args: [] }),
  null
);
assert.equal(parseJanActiveStatus({}), null);
assert.equal(parseJanActiveStatus({ active: false }), false);
assert.equal(parseJanActiveStatus({ active: 'yes' }), null);

const mcpPkg = JSON.parse(
  await readFile(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
);
const expectedPkgPin = `@knolo/mcp@${mcpPkg.version}`;

const rawExample = await readFile(path.join(here, 'mcp_config.json'), 'utf8');
assert.equal(
  rawExample.includes('http'),
  false,
  'Jan stdio example must not include http URLs'
);
assert.equal(
  rawExample.includes('url'),
  false,
  'Jan stdio example must not declare a remote url'
);
assert.equal(
  rawExample.includes('--allow-private'),
  false,
  'Jan example must never pass --allow-private'
);

const example = JSON.parse(rawExample);
const server = example?.mcpServers?.knolo;
const parsed = parseJanStdioEntry(server);
assert.ok(parsed, 'mcp_config.json must define a valid Jan stdio entry');
assert.equal(
  parseJanActiveStatus(server),
  true,
  'Jan example must set active: true so Jan connects on startup'
);
assert.equal(parsed.command, 'npx', 'Jan example must start npx');
assert.ok(
  parsed.args.includes(expectedPkgPin),
  `Jan example must pin ${expectedPkgPin}`
);
const configFlag = parsed.args.indexOf('--config');
const exampleConfig = parsed.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'Jan --config path must be absolute'
);

const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const demoPackPath = path.join(demoDir, 'demo.v5');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-jan-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'jan',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: demoPackPath,
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['jan'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  // Fail-closed check: a missing config must exit non-zero before serving.
  const missing = spawnSync(
    process.execPath,
    [mcpBin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  // Drive the local workspace MCP server over stdio.
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '';
  let stderrBuf = '';
  let childExited = null;
  let parseFailure = null;
  const messages = [];
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      try {
        messages.push(JSON.parse(trimmed));
      } catch (error) {
        parseFailure = new Error(
          `Invalid JSON-RPC line from @knolo/mcp: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });
  child.on('exit', (code, signal) => {
    childExited = `code=${code} signal=${signal ?? 'none'}`;
  });
  child.on('error', (error) => {
    childExited = error instanceof Error ? error.message : String(error);
  });

  const send = (payload) => {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  };
  const waitForId = (id, timeoutMs = 15000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        if (parseFailure) {
          clearInterval(timer);
          reject(parseFailure);
          return;
        }
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (childExited !== null) {
          clearInterval(timer);
          reject(
            new Error(
              `MCP child exited early (${childExited}) while waiting for id=${id}. stderr=${stderrBuf}`
            )
          );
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

  let receiptId;
  let citedObjectId;
  let toolNames;
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'jan-smoke', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
    for (const name of [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]) {
      assert.ok(toolNames.includes(name), `missing tool ${name}`);
    }

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    });
    const statusResp = await waitForId(3);
    assert.ok(
      !statusResp.error && !statusResp.result?.isError,
      'knolo_status should succeed'
    );

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    });
    const verifyResp = await waitForId(4);
    assert.ok(
      !verifyResp.error && !verifyResp.result?.isError,
      'knolo_verify should succeed'
    );

    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageIds: ['glama-demo'], query: 'refunds', limit: 3 },
      },
    });
    const searchResp = await waitForId(5);
    assert.ok(
      !searchResp.error && !searchResp.result?.isError,
      'knolo_search should succeed'
    );
    const searchText = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    const receiptMatch = searchText.match(/qr_[a-f0-9]{24}/);
    assert.ok(receiptMatch, 'knolo_search must return a qr_ receipt');
    receiptId = receiptMatch[0];

    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.ok(
      auditFiles.includes(`${receiptId}.json`),
      'auditDir must contain the emitted qr_ receipt file'
    );
    const receiptRecord = JSON.parse(
      await readFile(path.join(auditDir, `${receiptId}.json`), 'utf8')
    );
    citedObjectId = receiptRecord?.queryResult?.hits?.[0]?.objectId;
    assert.ok(
      typeof citedObjectId === 'string' && citedObjectId.length > 0,
      'receipt must cite at least one objectId'
    );

    send({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: 'glama-demo',
          objectId: citedObjectId,
          stateRoot: pins.stateRoot,
        },
      },
    });
    const getResp = await waitForId(6);
    assert.ok(
      !getResp.error && !getResp.result?.isError,
      'knolo_get must read back the cited object'
    );
    const getText = (getResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    assert.match(
      getText,
      /30 days/,
      'knolo_get must return the matching refunds passage'
    );
  } finally {
    child.stdin.end();
    child.kill();
  }

  // Export, verify, and cite the receipt offline via @knolo/cli.
  const bundlePath = path.join(tmpRoot, 'jan.receipt.json');
  const exportRes = spawnSync(
    process.execPath,
    [
      cliBin,
      'receipt',
      'export',
      receiptId,
      '--config',
      configPath,
      '--out',
      bundlePath,
    ],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(
    exportRes.status,
    0,
    `knolo receipt export failed: ${exportRes.stderr}`
  );

  const verifyRes = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'verify', bundlePath, '--pack', demoPackPath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(
    verifyRes.status,
    0,
    `knolo receipt verify failed: ${verifyRes.stderr}`
  );
  const verifyReport = JSON.parse(verifyRes.stdout);
  assert.equal(verifyReport.ok, true, 'receipt verify must report ok: true');

  const citeRes = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'cite', bundlePath, '--pack', demoPackPath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(
    citeRes.status,
    0,
    `knolo receipt cite failed: ${citeRes.stderr}`
  );
  const verifiedAnswer = JSON.parse(citeRes.stdout);
  assert.equal(verifiedAnswer.version, 'knolo-verified-answer-v1');
  assert.equal(verifiedAnswer.pack.byteSha256, pins.sha256);
  assert.equal(verifiedAnswer.pack.stateRoot, pins.stateRoot);

  // Tamper check: mutating a returned span must fail both verify and cite closed.
  const tamperedBundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  assert.ok(tamperedBundle?.receipt?.returned?.length > 0);
  tamperedBundle.receipt.returned[0].end =
    tamperedBundle.receipt.returned[0].end + 1;
  const tamperedPath = path.join(tmpRoot, 'jan-tampered.receipt.json');
  await writeFile(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tamperedVerify = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'verify', tamperedPath, '--pack', demoPackPath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(
    tamperedVerify.status,
    0,
    'tampered receipt verify must fail closed'
  );
  const tamperedCite = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'cite', tamperedPath, '--pack', demoPackPath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(
    tamperedCite.status,
    0,
    'tampered receipt cite must fail closed'
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        host: 'jan',
        mcpPackagePin: expectedPkgPin,
        tools: toolNames,
        receiptId,
        citedObjectId,
        bundleSha256: verifiedAnswer.bundleSha256,
        pack: verifiedAnswer.pack,
        missingConfigFailedClosed: true,
        tamperedReceiptFailedClosed: true,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
