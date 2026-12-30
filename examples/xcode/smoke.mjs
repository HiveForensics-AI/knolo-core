// Offline smoke test for examples/xcode.
// Validates the three Xcode config samples (.mcp.json, claude-agent.json, and
// codex-config.toml), runs the workspace @knolo/mcp stdio server against the
// pinned examples/glama image, checks initialize, tools/list, knolo_status,
// knolo_search + audit receipt, knolo_get, knolo_verify, and confirms that a
// missing or relative config fails closed.
// Usage: node examples/xcode/smoke.mjs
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
import readline from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const pinnedPackage = '@knolo/mcp@0.2.7';

function assertXcodeServer(server, label) {
  assert.ok(server, `${label} must define the knolo server entry`);
  assert.equal(server.type, 'stdio', `${label} must use stdio transport`);
  assert.equal(server.url, undefined, `${label} must not define a remote URL`);
  assert.ok(
    typeof server.command === 'string' && path.posix.isAbsolute(server.command),
    `${label} command must be an absolute path for Xcode's minimal PATH`
  );
  assert.equal(
    path.posix.basename(server.command),
    'npx',
    `${label} command must start npx`
  );
  assert.ok(Array.isArray(server.args), `${label} args must be an array`);
  assert.equal(server.args[0], '-y', `${label} must pass -y to npx`);
  assert.equal(
    server.args[1],
    pinnedPackage,
    `${label} must pin ${pinnedPackage}`
  );
  assert.equal(
    server.args[2],
    '--config',
    `${label} must pass --config to knolo-mcp`
  );
  assert.ok(
    typeof server.args[3] === 'string' && path.posix.isAbsolute(server.args[3]),
    `${label} --config path must be absolute`
  );
  assert.equal(server.args.length, 4, `${label} must pass no extra arguments`);
  assert.equal(
    typeof server.env?.PATH,
    'string',
    `${label} must set env.PATH for the sandboxed agent`
  );
  const pathDirs = server.env.PATH.split(':');
  assert.ok(
    pathDirs.includes(path.posix.dirname(server.command)),
    `${label} env.PATH must include the npx directory`
  );
  assert.ok(
    pathDirs.includes('/usr/bin') && pathDirs.includes('/bin'),
    `${label} env.PATH must include the system bin directories`
  );
  return {
    command: server.command,
    args: server.args,
    env: server.env,
  };
}

function parseCodexServer(toml) {
  const lines = toml.split(/\r?\n/);
  const header = lines.findIndex((line) =>
    /^\s*\[mcp_servers\.knolo\]\s*$/.test(line)
  );
  assert.ok(header >= 0, 'codex-config.toml must define [mcp_servers.knolo]');
  const body = [];
  for (const line of lines.slice(header + 1)) {
    if (/^\s*\[/.test(line)) break;
    body.push(line);
  }
  const text = body.join('\n');
  const command = text.match(/^\s*command\s*=\s*"([^"]+)"/m)?.[1];
  const argsMatch = text.match(/^\s*args\s*=\s*\[([^\]]*)\]/m);
  const envMatch = text.match(/^\s*env\s*=\s*\{([^}]*)\}/m);
  assert.ok(command, 'codex-config.toml must set command');
  assert.ok(argsMatch, 'codex-config.toml must set args');
  assert.ok(envMatch, 'codex-config.toml must set env');
  assert.doesNotMatch(
    text,
    /^\s*(url|type)\s*=/m,
    'codex-config.toml must stay a local stdio server'
  );
  const args = [...argsMatch[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  const env = {};
  for (const pair of envMatch[1].matchAll(
    /"?([A-Za-z_][A-Za-z0-9_]*)"?\s*=\s*"([^"]*)"/g
  )) {
    env[pair[1]] = pair[2];
  }
  return { command, args, env };
}

function parseToolPayload(toolResult, label) {
  assert.notEqual(
    toolResult.isError,
    true,
    `${label} returned an error: ${JSON.stringify(toolResult)}`
  );
  if (toolResult.structuredContent) return toolResult.structuredContent;
  const textBlock = (toolResult.content ?? []).find(
    (item) => item.type === 'text'
  );
  assert.ok(textBlock?.text, `${label} must return structured or JSON text`);
  return JSON.parse(textBlock.text);
}

test('xcode config samples agree on the pinned stdio server', async () => {
  const project = JSON.parse(
    await readFile(path.join(here, '.mcp.json'), 'utf8')
  );
  const claudeAgent = JSON.parse(
    await readFile(path.join(here, 'claude-agent.json'), 'utf8')
  );
  const codexToml = await readFile(
    path.join(here, 'codex-config.toml'),
    'utf8'
  );

  const projectServer = assertXcodeServer(
    project?.mcpServers?.knolo,
    'examples/xcode/.mcp.json'
  );
  const claudeServer = assertXcodeServer(
    claudeAgent?.mcpServers?.knolo,
    'examples/xcode/claude-agent.json'
  );
  assert.deepEqual(
    claudeServer,
    projectServer,
    'the project and user Claude Agent samples must match'
  );

  const codexServer = parseCodexServer(codexToml);
  assert.equal(codexServer.command, projectServer.command);
  assert.deepEqual(codexServer.args, projectServer.args);
  assert.deepEqual(codexServer.env, projectServer.env);
});

test('xcode stdio config mounts the pinned demo image and fails closed', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-xcode-smoke-'));
  let child;
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'xcode',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['xcode'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    // Fail-closed checks: missing and relative config paths exit non-zero.
    const missing = spawnSync(
      process.execPath,
      [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    const relative = spawnSync(
      process.execPath,
      [bin, '--config', 'relative-knolo-mcp.json'],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(relative.status, 0, 'relative config must fail closed');
    assert.match(
      relative.stderr,
      /absolute path/i,
      'relative config must explain the absolute path requirement'
    );

    // Drive the local workspace MCP server over stdio.
    child = spawn(process.execPath, [bin, '--config', configPath], {
      cwd: repoRoot,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    const rl = readline.createInterface({
      input: child.stdout,
      crlfDelay: Infinity,
    });
    const pending = new Map();
    let nextId = 1;
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let message;
      try {
        message = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (message.id === undefined || !pending.has(message.id)) return;
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) {
        reject(
          new Error(message.error.message || JSON.stringify(message.error))
        );
      } else {
        resolve(message.result);
      }
    });

    const request = (method, params = {}) => {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(
            new Error(`Timed out waiting for ${method}. stderr=${stderr}`)
          );
        }, 20000);
        pending.set(id, {
          resolve: (value) => {
            clearTimeout(timer);
            resolve(value);
          },
          reject: (error) => {
            clearTimeout(timer);
            reject(error);
          },
        });
        child.stdin.write(
          `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
        );
      });
    };

    const initialize = await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'xcode-smoke', version: '0.0.0' },
    });
    assert.equal(initialize?.serverInfo?.name, 'knolo');
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );

    const listed = await request('tools/list');
    const toolNames = (listed.tools ?? []).map((tool) => tool.name).sort();
    for (const name of [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]) {
      assert.ok(toolNames.includes(name), `missing tool ${name}`);
    }

    const status = parseToolPayload(
      await request('tools/call', { name: 'knolo_status', arguments: {} }),
      'knolo_status'
    );
    assert.equal(status.mounts?.[0]?.imageId, 'glama-demo');
    assert.equal(status.mounts?.[0]?.stateRoot, pins.stateRoot);
    assert.equal(status.mounts?.[0]?.status, 'ready');

    const search = await request('tools/call', {
      name: 'knolo_search',
      arguments: { imageIds: ['glama-demo'], query: 'refunds', limit: 3 },
    });
    const searchPayload = parseToolPayload(search, 'knolo_search');
    const searchText = (search.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    assert.match(searchText, /qr_[a-f0-9]{24}/, 'search must return a qr_ id');
    const hit = searchPayload.hits?.[0];
    assert.ok(hit, 'refunds query must return a hit');
    assert.equal(hit.imageId, 'glama-demo');
    assert.equal(hit.stateRoot, pins.stateRoot);
    assert.match(hit.receiptId, /^qr_[a-f0-9]{24}$/);
    assert.match(hit.excerpt, /refunds are available within 30 days/i);
    const receipt = searchPayload.receipts?.[0];
    assert.equal(receipt?.receiptId, hit.receiptId);
    assert.equal(receipt?.stateRoot, pins.stateRoot);
    assert.equal(receipt?.match, 'all');

    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.ok(
      auditFiles.includes(`${hit.receiptId}.json`),
      'auditDir must contain the query receipt file'
    );
    const audit = JSON.parse(
      await readFile(path.join(auditDir, `${hit.receiptId}.json`), 'utf8')
    );
    assert.equal(audit.version, 'openclaw-knolo-query-v1');
    assert.equal(audit.receiptId, hit.receiptId);
    assert.equal(audit.imageId, 'glama-demo');
    assert.equal(audit.byteSha256, pins.sha256);
    assert.equal(audit.stateRoot, pins.stateRoot);
    assert.equal(audit.caller?.agentId, 'xcode');
    assert.equal(audit.query, 'refunds');
    assert.equal(audit.match, 'all');
    assert.equal(audit.hitCount, searchPayload.hits.length);
    assert.equal(audit.queryResult?.planRoot, receipt.planRoot);
    assert.equal(audit.queryResult?.resultRoot, receipt.resultRoot);
    assert.equal(audit.authorization?.principal, 'mcp:reader');
    assert.equal(audit.authorization?.decision, 'allow');

    const got = parseToolPayload(
      await request('tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: hit.imageId,
          objectId: hit.objectId,
          stateRoot: hit.stateRoot,
        },
      }),
      'knolo_get'
    );
    assert.match(got.content ?? '', /refunds are available within 30 days/i);
    assert.equal(got.stateRoot, pins.stateRoot);

    const verified = parseToolPayload(
      await request('tools/call', {
        name: 'knolo_verify',
        arguments: { imageId: 'glama-demo' },
      }),
      'knolo_verify'
    );
    const verification = verified.results?.[0];
    assert.equal(verification?.imageId, 'glama-demo');
    assert.equal(verification?.valid, true);
    assert.equal(verification?.byteSha256, pins.sha256);
    assert.equal(verification?.stateRoot, pins.stateRoot);

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'xcode',
          configs: ['.mcp.json', 'claude-agent.json', 'codex-config.toml'],
          tools: toolNames,
          receiptId: hit.receiptId,
          receiptsWritten: auditFiles.length,
          verified: verification.valid,
          missingConfigFailedClosed: true,
          relativeConfigFailedClosed: true,
        },
        null,
        2
      )
    );
  } finally {
    child?.stdin?.end();
    child?.kill();
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
