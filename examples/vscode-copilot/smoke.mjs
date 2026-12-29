// Smoke test for examples/vscode-copilot/.vscode/mcp.json.
// Validates the VS Code MCP config shape (servers + stdio + declared input
// variable), then runs the workspace @knolo/mcp stdio server against the
// pinned examples/glama fixture image, checks initialize, tools/list,
// knolo_status, knolo_search + receipt creation, and confirms a missing
// config fails closed.
// Usage: node examples/vscode-copilot/smoke.mjs [--offline]
//   --offline validates the config files only (no server spawn).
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
const offline = process.argv.includes('--offline');

const CORE_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];

const example = JSON.parse(
  await readFile(path.join(here, '.vscode', 'mcp.json'), 'utf8')
);
const server = example?.servers?.knolo;
assert.ok(server, '.vscode/mcp.json must define servers.knolo');
assert.equal(server.type, 'stdio', 'VS Code example must use stdio transport');
assert.equal(server.command, 'npx', 'VS Code example must start npx');
assert.ok(
  Array.isArray(server.args) && server.args.includes('-y'),
  'VS Code example must pass -y for non-interactive npx'
);
assert.ok(
  server.args.includes('@knolo/mcp@0.2.5'),
  'VS Code example must pin @knolo/mcp@0.2.5'
);
assert.ok(
  !server.args.some(
    (arg) => arg === '@knolo/mcp' || arg.startsWith('@knolo/mcp@latest')
  ),
  'VS Code example must not reference an unpinned @knolo/mcp'
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(configFlag >= 0, 'VS Code example must pass --config');
const inputMatch =
  typeof exampleConfig === 'string' &&
  exampleConfig.match(/^\$\{input:([A-Za-z0-9_-]+)\}$/);
if (inputMatch) {
  const inputs = Array.isArray(example.inputs) ? example.inputs : [];
  assert.ok(
    inputs.some((input) => input.id === inputMatch[1]),
    `input variable ${inputMatch[1]} must be declared in inputs`
  );
} else {
  assert.ok(
    typeof exampleConfig === 'string' &&
      path.posix.isAbsolute(exampleConfig),
    'VS Code --config path must be absolute or a declared input variable'
  );
}

// The fixture config must mount the pinned glama image by digest.
const fixture = JSON.parse(
  await readFile(path.join(here, 'knolo-mcp.example.json'), 'utf8')
);
const mount = fixture?.mounts?.[0];
assert.ok(mount, 'knolo-mcp.example.json must define a mount');
assert.ok(
  typeof mount.sha256 === 'string' && /^[a-f0-9]{64}$/.test(mount.sha256),
  'fixture mount must pin a sha256 digest'
);
assert.ok(
  typeof mount.stateRoot === 'string' &&
    /^sha256-[a-f0-9]{64}$/.test(mount.stateRoot),
  'fixture mount must pin a stateRoot'
);

if (offline) {
  console.log(
    JSON.stringify(
      { ok: true, host: 'vscode-copilot', offline: true },
      null,
      2
    )
  );
  process.exit(0);
}

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);
assert.equal(
  mount.sha256,
  pins.sha256,
  'fixture sha256 must match examples/glama/pins.json'
);
assert.equal(
  mount.stateRoot,
  pins.stateRoot,
  'fixture stateRoot must match examples/glama/pins.json'
);

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-vscode-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'vscode-copilot',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['vscode-copilot'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  // Fail-closed check: a missing config must exit non-zero before serving.
  const missing = spawnSync(
    process.execPath,
    [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  // Drive the local workspace MCP server over stdio.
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
        clientInfo: { name: 'vscode-copilot-smoke', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    const toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
    for (const name of CORE_TOOLS) {
      assert.ok(toolNames.includes(name), `missing tool ${name}`);
    }

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    });
    const statusResp = await waitForId(3);
    assert.ok(!statusResp.error, 'knolo_status should succeed');

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageId: 'glama-demo', query: 'policy', limit: 3 },
      },
    });
    const searchResp = await waitForId(4);
    assert.ok(!searchResp.error, 'knolo_search should succeed');
    const searchText = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    assert.match(
      searchText,
      /qr_[a-f0-9]{24}/,
      'search must return a qr_ receipt'
    );

    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.ok(
      auditFiles.length >= 1,
      'auditDir must contain a qr_ receipt file'
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'vscode-copilot',
          tools: toolNames,
          receiptsWritten: auditFiles.length,
          missingConfigFailedClosed: true,
        },
        null,
        2
      )
    );
  } finally {
    child.stdin.end();
    child.kill();
  }
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
