import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const published = '@knolo/mcp@0.2.6';

// The published configs name `npx`, which hosts resolve through a shell.
// Node cannot spawn the npm.cmd shim on Windows without the extension.
function hostCommand(name) {
  if (process.platform !== 'win32' || name !== 'npx') return name;
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    for (const candidate of ['npx.cmd', 'npx.exe']) {
      if (existsSync(path.join(dir, candidate))) return candidate;
    }
  }
  return 'npx.cmd';
}

function spawnHost(command, args, options) {
  const executable = hostCommand(command);
  if (executable === command) return spawn(command, args, options);
  // A .cmd shim still needs cmd.exe; quote args so paths with spaces stay intact.
  const quoted = args.map((arg) => (/[\s"]/.test(arg) ? `"${arg}"` : arg));
  return spawn(executable, quoted, { ...options, shell: true });
}

test('goose extension is a stdio npx draft', () => {
  const text = readFileSync(
    path.join(packageRoot, 'listings/goose/extension.yaml'),
    'utf8'
  );
  assert.match(text, /^ {4}type: stdio$/m);
  assert.match(text, /^ {4}cmd: npx$/m);
  assert.match(
    text,
    new RegExp(published.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  );
  assert.match(text, /--config/);
  assert.doesNotMatch(text, /\bsse\b/i);
  assert.doesNotMatch(text, /:\/\//);
});

test('continue block is a stdio npx draft', () => {
  const text = readFileSync(
    path.join(packageRoot, 'listings/continue/knolo.yaml'),
    'utf8'
  );
  assert.match(text, /^ {4}type: stdio$/m);
  assert.match(text, /^ {4}command: npx$/m);
  assert.match(
    text,
    new RegExp(published.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  );
  assert.match(text, /--config/);
  assert.doesNotMatch(text, /:\/\//);
  assert.doesNotMatch(text, /\bport\b/i);
  assert.match(readme, /MCP tools\nload only in Continue agent mode\./);
  assert.match(readme, /A missing or invalid config fails closed\./);
});

test('cline logo is a 400 by 400 png', () => {
  const bytes = readFileSync(path.join(packageRoot, 'listings/cline/logo.png'));
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(bytes.subarray(12, 16).toString('ascii'), 'IHDR');
  assert.equal(bytes.readUInt32BE(16), 400);
  assert.equal(bytes.readUInt32BE(20), 400);
});

test('codex plugin starts the published stdio server', () => {
  const repoRoot = path.resolve(packageRoot, '../..');
  const plugin = JSON.parse(
    readFileSync(path.join(repoRoot, 'plugins/codex-knolo/plugin.json'), 'utf8')
  );
  assert.equal(plugin.name, 'codex-knolo');
  assert.equal(plugin.version, '0.1.0');
  const mcp = JSON.parse(
    readFileSync(path.join(repoRoot, 'plugins/codex-knolo/.mcp.json'), 'utf8')
  );
  assert.deepEqual(mcp.mcpServers.knolo, {
    command: 'npx',
    args: ['-y', '@knolo/mcp@0.2.6', '--config', '${KNOLO_MCP_CONFIG}'],
  });
  const encoded = JSON.stringify(mcp);
  assert.equal(encoded.includes('http'), false);
  assert.equal(encoded.includes('port'), false);
  const skill = readFileSync(
    path.join(repoRoot, 'plugins/codex-knolo/skills/knolo/SKILL.md'),
    'utf8'
  );
  assert.match(skill, /Tool arguments cannot set the caller/);
  assert.match(
    skill,
    /`SATISFIED` means evidence requirements were met\. It does not mean a claim is proven\./
  );
  assert.match(
    skill,
    /A receipt is an integrity check\. It does not mean a claim is proven\./
  );
  const marketplace = JSON.parse(
    readFileSync(
      path.join(repoRoot, '.agents/plugins/marketplace.json'),
      'utf8'
    )
  );
  assert.equal(marketplace.name, 'knolo');
  assert.equal(marketplace.plugins.length, 1);
  assert.equal(marketplace.plugins[0].name, 'codex-knolo');
  assert.deepEqual(marketplace.plugins[0].source, {
    source: 'local',
    path: './plugins/codex-knolo',
  });
  assert.equal(marketplace.plugins[0].policy.installation, 'AVAILABLE');
  assert.equal(marketplace.plugins[0].policy.authentication, 'ON_INSTALL');
  assert.equal(marketplace.plugins[0].category, 'Developer Tools');
  assert.match(
    readme,
    /codex plugin marketplace add HiveForensics-AI\/knolo-core/
  );
  assert.match(readme, /A missing\n`KNOLO_MCP_CONFIG` fails closed\./);
});

test('awesome-mcp-servers entry matches the directory line', () => {
  const text = readFileSync(
    path.join(packageRoot, 'listings/awesome-mcp-servers.md'),
    'utf8'
  );
  const line =
    '- [HiveForensics-AI/knolo-core](https://github.com/HiveForensics-AI/knolo-core/tree/main/packages/mcp) 📇 🏠 🍎 🪟 🐧 - Read-only stdio search over a pinned local Knolo Knowledge Image (@knolo/mcp@0.2.6), with receipt ids from an integrity check.';
  assert.ok(text.includes(line));
  assert.equal(text.includes('glama.ai'), false);
  assert.match(text, /Knowledge & Memory/);
  assert.match(text, /separate pull request/);
});

const installDoc = readFileSync(
  path.join(packageRoot, 'llms-install.md'),
  'utf8'
);
const readme = readFileSync(path.join(packageRoot, 'README.md'), 'utf8');
const bannedInstallPhrases = [
  /skip (the )?pins?/i,
  /skip verification/i,
  /disable audit/i,
  /without (a )?pin/i,
];

test('cline install docs keep the published pins', () => {
  for (const text of [installDoc, readme]) {
    assert.match(text, /@knolo\/mcp@0\.2\.6/);
    assert.match(text, /@knolo\/cli@6\.2\.13/);
    for (const phrase of bannedInstallPhrases) {
      assert.doesNotMatch(text, phrase);
    }
  }
  assert.match(installDoc, /npx -y @knolo\/cli@6\.2\.13 verify /);
  assert.match(installDoc, /"command": "npx"/);
  const serverBlocks = installDoc.match(/```json[\s\S]*?```/g) ?? [];
  assert.equal(serverBlocks.length > 0, true);
  for (const block of serverBlocks) {
    assert.doesNotMatch(block, /https?:\/\//);
    assert.doesNotMatch(block, /"url"/);
  }
  const manifest = JSON.parse(
    readFileSync(path.join(packageRoot, 'package.json'), 'utf8')
  );
  assert.equal(manifest.files.includes('llms-install.md'), true);
  const installText = installDoc.replace(/\s+/g, ' ');
  assert.match(
    installText,
    /A receipt is an integrity check\. It does not mean a claim is proven\./
  );
  assert.match(
    installText,
    /`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met\. It does not mean a claim is proven\./
  );
  assert.match(installDoc, /Each kept search term is a whole word\./);
  assert.match(readme, /llms-install\.md/);
  assert.match(
    readme,
    /https:\/\/github\.com\/cline\/mcp-marketplace\/issues\/3696/
  );
});

test('install docs name every tool the server registers', () => {
  const sources = ['tools.ts', 'kar-tools.ts', 'kite-tools.ts'].map((file) =>
    readFileSync(path.join(packageRoot, 'src', file), 'utf8')
  );
  const registered = sources.flatMap((source) =>
    [...source.matchAll(/registerTool\(\s*'(knolo_[a-z_]+)'/g)].map(
      (match) => match[1]
    )
  );
  assert.equal(registered.length, 9);
  for (const name of registered) {
    const mention = new RegExp(`\`${name}\``);
    assert.match(installDoc, mention, `llms-install.md omits ${name}`);
    assert.match(readme, mention, `README.md omits ${name}`);
  }
  assert.match(installDoc, /"graphSha256": /);
  assert.match(installDoc, /kar graph validate --image /);
});

test('opencode config starts the published stdio server', async () => {
  const repoRoot = path.resolve(packageRoot, '../..');
  const example = JSON.parse(
    readFileSync(path.join(repoRoot, 'examples/opencode/opencode.json'), 'utf8')
  );
  const server = example.mcp.servers.knolo;
  assert.equal(server.type, 'local');
  assert.equal(server.codemode, false);
  assert.deepEqual(server.command.slice(0, 4), [
    'npx',
    '-y',
    published,
    '--config',
  ]);
  assert.equal(server.command[4], '/absolute/knolo-mcp.json');
  const encoded = JSON.stringify(example);
  assert.doesNotMatch(encoded, /https?:\/\//);
  assert.doesNotMatch(encoded, /"url"/);
  assert.doesNotMatch(encoded, /\bport\b/i);
  assert.match(readme, /opencode mcp add knolo -- npx -y @knolo\/mcp@0\.2\.6/);
  assert.match(readme, /A missing or invalid config fails closed\./);

  const destination = await mkdtemp(path.join(os.tmpdir(), 'knolo-opencode-'));
  try {
    const prepared = await run(
      process.execPath,
      [
        path.join(repoRoot, 'examples/google_adk_python/prepare-fixture.mjs'),
        destination,
      ],
      repoRoot
    );
    assert.equal(prepared.code, 0, prepared.stderr);
    const configPath = prepared.stdout.trim().split('\n').at(-1);
    const command = server.command.slice();
    command[4] = configPath;
    const child = spawnHost(command[0], command.slice(1), {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    const send = (message) => {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    };
    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'opencode-install', version: '0.0.0' },
        },
      });
      const initialized = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 1,
        90000
      );
      assert.equal(initialized.result.serverInfo.name, 'knolo');
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listed = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 2,
        20000
      );
      const names = listed.result.tools.map((tool) => tool.name);
      for (const name of [
        'knolo_search',
        'knolo_get',
        'knolo_verify',
        'knolo_status',
      ]) {
        assert.equal(names.includes(name), true, name);
      }
      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { query: 'refunds' },
        },
      });
      const searched = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 3,
        20000
      );
      assert.notEqual(searched.result.isError, true);
      const body = searched.result.structuredContent;
      assert.match(body.hits[0].excerpt, /Annual enterprise refunds/);
      assert.match(body.receipts[0].receiptId, /^qr_/);
    } finally {
      child.stdin.end();
      await stop(child);
    }

    const missing = path.join(destination, 'missing-knolo-mcp.json');
    const failed = await run(command[0], command.slice(1, 4).concat(missing));
    assert.notEqual(failed.code, 0);
    assert.equal(failed.stdout, '');
    assert.match(failed.stderr, /IMAGE_UNAVAILABLE/);
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
});

test('kilo config starts the published stdio server', async () => {
  const repoRoot = path.resolve(packageRoot, '../..');
  const example = JSON.parse(
    readFileSync(
      path.join(repoRoot, 'examples/kilo/kilo.jsonc'),
      'utf8'
    ).replace(/,\s*([}\]])/g, '$1')
  );
  const server = example.mcp.servers.knolo;
  assert.equal(server.type, 'local');
  assert.equal(server.codemode, false);
  assert.deepEqual(server.command.slice(0, 4), [
    'npx',
    '-y',
    published,
    '--config',
  ]);
  assert.equal(server.command[4], '/absolute/knolo-mcp.json');
  const encoded = JSON.stringify(example);
  assert.doesNotMatch(encoded, /https?:\/\//);
  assert.doesNotMatch(encoded, /"url"/);
  assert.doesNotMatch(encoded, /\bport\b/i);
  assert.match(readme, /mcp\.servers\.knolo` in `kilo\.jsonc`/);
  assert.match(readme, /A missing or invalid config fails closed\./);
  const listing = readFileSync(
    path.join(packageRoot, 'listings/kilo/MCP.yaml'),
    'utf8'
  );
  assert.match(listing, /@knolo\/mcp@0\.2\.6/);
  assert.match(listing, /--config/);
  assert.doesNotMatch(listing, /https?:\/\/mcp\./);

  const destination = await mkdtemp(path.join(os.tmpdir(), 'knolo-kilo-'));
  try {
    const prepared = await run(
      process.execPath,
      [
        path.join(repoRoot, 'examples/google_adk_python/prepare-fixture.mjs'),
        destination,
      ],
      repoRoot
    );
    assert.equal(prepared.code, 0, prepared.stderr);
    const configPath = prepared.stdout.trim().split('\n').at(-1);
    const command = server.command.slice();
    command[4] = configPath;
    const child = spawnHost(command[0], command.slice(1), {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    const send = (message) => {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    };
    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'kilo-install', version: '0.0.0' },
        },
      });
      const initialized = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 1,
        90000
      );
      assert.equal(initialized.result.serverInfo.name, 'knolo');
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listed = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 2,
        20000
      );
      const names = listed.result.tools.map((tool) => tool.name);
      for (const name of [
        'knolo_search',
        'knolo_get',
        'knolo_verify',
        'knolo_status',
      ]) {
        assert.equal(names.includes(name), true, name);
      }
      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { query: 'refunds' },
        },
      });
      const searched = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 3,
        20000
      );
      assert.notEqual(searched.result.isError, true);
      const body = searched.result.structuredContent;
      assert.match(body.hits[0].excerpt, /Annual enterprise refunds/);
      assert.match(body.receipts[0].receiptId, /^qr_/);
    } finally {
      child.stdin.end();
      await stop(child);
    }

    const missing = path.join(destination, 'missing-knolo-mcp.json');
    const failed = await run(command[0], command.slice(1, 4).concat(missing));
    assert.notEqual(failed.code, 0);
    assert.equal(failed.stdout, '');
    assert.match(failed.stderr, /IMAGE_UNAVAILABLE/);
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
});

test('openhands config starts the published stdio server', async () => {
  const repoRoot = path.resolve(packageRoot, '../..');
  const example = JSON.parse(
    readFileSync(
      path.join(repoRoot, 'examples/openhands/mcp_config.json'),
      'utf8'
    )
  );
  const server = example.mcpServers.knolo;
  assert.equal(server.command, 'npx');
  assert.deepEqual(server.args.slice(0, 3), ['-y', published, '--config']);
  assert.equal(server.args[3], '/absolute/knolo-mcp.json');
  const encoded = JSON.stringify(example);
  assert.doesNotMatch(encoded, /https?:\/\//);
  assert.doesNotMatch(encoded, /"url"/);
  assert.doesNotMatch(encoded, /\bport\b/i);
  assert.match(readme, /mcpServers\.knolo` in `mcp_config`/);
  assert.match(readme, /Customize > MCP Servers/);
  assert.match(readme, /readable inside the\s+sandbox/);
  assert.match(readme, /A missing or invalid config fails closed\./);
  const note = readFileSync(
    path.join(repoRoot, 'docs/integrations/openhands.md'),
    'utf8'
  );
  assert.match(note, /readable inside the sandbox/);
  assert.match(note, /There is no remote URL\./);
  assert.match(note, /A receipt is an integrity check\./);

  const destination = await mkdtemp(path.join(os.tmpdir(), 'knolo-openhands-'));
  try {
    const prepared = await run(
      process.execPath,
      [
        path.join(repoRoot, 'examples/google_adk_python/prepare-fixture.mjs'),
        destination,
      ],
      repoRoot
    );
    assert.equal(prepared.code, 0, prepared.stderr);
    const configPath = prepared.stdout.trim().split('\n').at(-1);
    const args = server.args.slice();
    args[3] = configPath;
    const child = spawnHost(server.command, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    const send = (message) => {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    };
    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'openhands-install', version: '0.0.0' },
        },
      });
      const initialized = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 1,
        90000
      );
      assert.equal(initialized.result.serverInfo.name, 'knolo');
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listed = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 2,
        20000
      );
      const names = listed.result.tools.map((tool) => tool.name);
      for (const name of [
        'knolo_search',
        'knolo_get',
        'knolo_verify',
        'knolo_status',
      ]) {
        assert.equal(names.includes(name), true, name);
      }
      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { query: 'refunds' },
        },
      });
      const searched = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 3,
        20000
      );
      assert.notEqual(searched.result.isError, true);
      const body = searched.result.structuredContent;
      assert.match(body.hits[0].excerpt, /Annual enterprise refunds/);
      assert.match(body.receipts[0].receiptId, /^qr_/);
    } finally {
      child.stdin.end();
      await stop(child);
    }

    const missing = path.join(destination, 'missing-knolo-mcp.json');
    const failed = await run(server.command, args.slice(0, 3).concat(missing));
    assert.notEqual(failed.code, 0);
    assert.equal(failed.stdout, '');
    assert.match(failed.stderr, /IMAGE_UNAVAILABLE/);
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
});

test('gemini and antigravity configs start the published stdio server', async () => {
  const repoRoot = path.resolve(packageRoot, '../..');
  const gemini = JSON.parse(
    readFileSync(
      path.join(repoRoot, 'examples/gemini/gemini-extension.json'),
      'utf8'
    )
  );
  const antigravity = JSON.parse(
    readFileSync(
      path.join(repoRoot, 'examples/antigravity/mcp_config.json'),
      'utf8'
    )
  );
  assert.equal(gemini.name, 'knolo');
  assert.equal(gemini.version, '0.2.6');
  const gallery = JSON.parse(
    readFileSync(path.join(repoRoot, 'gemini-extension.json'), 'utf8')
  );
  assert.deepEqual(gallery, gemini);
  const geminiServer = gemini.mcpServers.knolo;
  assert.equal(geminiServer.command, 'npx');
  assert.deepEqual(geminiServer.args, ['-y', published]);
  assert.equal(geminiServer.serverUrl, undefined);
  assert.deepEqual(gemini.settings, [
    {
      name: 'Knolo MCP config',
      description:
        'Absolute path of knolo-mcp.json. A missing file fails closed.',
      envVar: 'KNOLO_MCP_CONFIG',
    },
  ]);
  const geminiEncoded = JSON.stringify(gemini);
  assert.doesNotMatch(geminiEncoded, /https?:\/\//);
  assert.doesNotMatch(geminiEncoded, /"url"/);
  assert.doesNotMatch(geminiEncoded, /\bport\b/i);
  assert.doesNotMatch(geminiEncoded, /\/absolute\/knolo-mcp\.json/);
  const antigravityServer = antigravity.mcpServers.knolo;
  assert.equal(antigravityServer.command, 'npx');
  assert.deepEqual(antigravityServer.args.slice(0, 3), [
    '-y',
    published,
    '--config',
  ]);
  assert.equal(antigravityServer.args[3], '/absolute/knolo-mcp.json');
  assert.equal(antigravityServer.serverUrl, undefined);
  const antigravityEncoded = JSON.stringify(antigravity);
  assert.doesNotMatch(antigravityEncoded, /https?:\/\//);
  assert.doesNotMatch(antigravityEncoded, /"url"/);
  assert.doesNotMatch(antigravityEncoded, /\bport\b/i);
  assert.match(readme, /examples\/gemini\/gemini-extension\.json/);
  assert.match(readme, /examples\/antigravity\/mcp_config\.json/);
  assert.match(readme, /A missing or invalid config fails closed\./);
  const note = readFileSync(
    path.join(repoRoot, 'docs/integrations/gemini-cli.md'),
    'utf8'
  );
  assert.match(note, /There is no remote URL\./);
  assert.match(note, /gemini-cli-extension/);
  assert.match(readme, /gemini-extension\.json` at the repository root/);
  assert.match(note, /A receipt is an integrity check\./);
  assert.match(note, /A missing or invalid config fails closed\./);

  const server = antigravity.mcpServers.knolo;
  const destination = await mkdtemp(path.join(os.tmpdir(), 'knolo-gemini-'));
  try {
    const prepared = await run(
      process.execPath,
      [
        path.join(repoRoot, 'examples/google_adk_python/prepare-fixture.mjs'),
        destination,
      ],
      repoRoot
    );
    assert.equal(prepared.code, 0, prepared.stderr);
    const configPath = prepared.stdout.trim().split('\n').at(-1);
    const args = server.args.slice();
    args[3] = configPath;
    const child = spawnHost(server.command, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    const send = (message) => {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    };
    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'gemini-install', version: '0.0.0' },
        },
      });
      const initialized = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 1,
        90000
      );
      assert.equal(initialized.result.serverInfo.name, 'knolo');
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listed = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 2,
        20000
      );
      const names = listed.result.tools.map((tool) => tool.name);
      for (const name of [
        'knolo_search',
        'knolo_get',
        'knolo_verify',
        'knolo_status',
      ]) {
        assert.equal(names.includes(name), true, name);
      }
      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { query: 'refunds' },
        },
      });
      const searched = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 3,
        20000
      );
      assert.notEqual(searched.result.isError, true);
      const body = searched.result.structuredContent;
      assert.match(body.hits[0].excerpt, /Annual enterprise refunds/);
      assert.match(body.receipts[0].receiptId, /^qr_/);
    } finally {
      child.stdin.end();
      await stop(child);
    }

    const missing = path.join(destination, 'missing-knolo-mcp.json');
    const failed = await run(server.command, args.slice(0, 3).concat(missing));
    assert.notEqual(failed.code, 0);
    assert.equal(failed.stdout, '');
    assert.match(failed.stderr, /IMAGE_UNAVAILABLE/);
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
});

test('zed settings start the published stdio server', async () => {
  const repoRoot = path.resolve(packageRoot, '../..');
  const settings = JSON.parse(
    readFileSync(path.join(repoRoot, 'examples/zed/settings.json'), 'utf8')
  );
  const server = settings.context_servers.knolo;
  assert.equal(server.command, 'npx');
  assert.deepEqual(server.args.slice(0, 3), ['-y', published, '--config']);
  assert.equal(server.args[3], '/absolute/knolo-mcp.json');
  const encoded = JSON.stringify(settings);
  assert.doesNotMatch(encoded, /https?:\/\//);
  assert.doesNotMatch(encoded, /"url"/);
  assert.doesNotMatch(encoded, /\bport\b/i);
  assert.match(readme, /examples\/zed\/settings\.json/);
  assert.match(readme, /A missing or invalid config fails closed\./);
  const note = readFileSync(
    path.join(repoRoot, 'docs/integrations/zed.md'),
    'utf8'
  );
  assert.match(note, /There is no remote URL\./);
  assert.match(note, /A receipt is an integrity check\./);
  assert.match(note, /A missing or invalid config fails closed\./);
  const extension = readFileSync(
    path.join(repoRoot, 'packages/zed-extension/src/lib.rs'),
    'utf8'
  );
  assert.match(extension, /@knolo\/mcp@0\.2\.6/);
  assert.match(extension, /config_path/);
  assert.doesNotMatch(extension, /npm_package_latest_version/);
  assert.doesNotMatch(extension, /npm_install_package/);

  const destination = await mkdtemp(path.join(os.tmpdir(), 'knolo-zed-'));
  try {
    const prepared = await run(
      process.execPath,
      [
        path.join(repoRoot, 'examples/google_adk_python/prepare-fixture.mjs'),
        destination,
      ],
      repoRoot
    );
    assert.equal(prepared.code, 0, prepared.stderr);
    const configPath = prepared.stdout.trim().split('\n').at(-1);
    const args = server.args.slice();
    args[3] = configPath;
    const child = spawnHost(server.command, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    const send = (message) => {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    };
    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'zed-install', version: '0.0.0' },
        },
      });
      const initialized = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 1,
        90000
      );
      assert.equal(initialized.result.serverInfo.name, 'knolo');
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listed = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 2,
        20000
      );
      const names = listed.result.tools.map((tool) => tool.name);
      for (const name of [
        'knolo_search',
        'knolo_get',
        'knolo_verify',
        'knolo_status',
      ]) {
        assert.equal(names.includes(name), true, name);
      }
      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { query: 'refunds' },
        },
      });
      const searched = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 3,
        20000
      );
      assert.notEqual(searched.result.isError, true);
      const body = searched.result.structuredContent;
      assert.match(body.hits[0].excerpt, /Annual enterprise refunds/);
      assert.match(body.receipts[0].receiptId, /^qr_/);
    } finally {
      child.stdin.end();
      await stop(child);
    }

    const missing = path.join(destination, 'missing-knolo-mcp.json');
    const failed = await run(server.command, args.slice(0, 3).concat(missing));
    assert.notEqual(failed.code, 0);
    assert.equal(failed.stdout, '');
    assert.match(failed.stderr, /IMAGE_UNAVAILABLE/);
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
});

test('the Open WebUI smoke stops mcpo and its child processes', (t) => {
  const python = ['python3', 'python'].find(
    (name) =>
      spawnSync(name, [
        '-c',
        'import sys; sys.version_info[0] == 3 or sys.exit(1)',
      ]).status === 0
  );
  if (!python) return t.skip('Python 3 is not installed');
  // The first process stands in for mcpo, the second for the Knolo server.
  // Both hold the output pipe, so read() ends only when both are gone.
  const script = `
import subprocess, sys, threading
import smoke

bridge = """
import subprocess, sys
server = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
print("ready", flush=True)
server.wait()
"""
proc = subprocess.Popen(
    [sys.executable, "-c", bridge],
    start_new_session=True,
    stdout=subprocess.PIPE,
    text=True,
)
proc.stdout.readline()
smoke.stop(proc)
reader = threading.Thread(target=proc.stdout.read, daemon=True)
reader.start()
reader.join(10)
print(proc.poll() is not None, not reader.is_alive(), flush=True)
`;
  const stopped = spawnSync(python, ['-B', '-c', script], {
    cwd: path.resolve(packageRoot, '../../examples/open-webui'),
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(stopped.status, 0, stopped.stderr);
  assert.equal(stopped.stdout.trim(), 'True True');
});

test('documented pin commands search the fixture', async () => {
  const repoRoot = path.resolve(packageRoot, '../..');
  const destination = await mkdtemp(path.join(os.tmpdir(), 'knolo-cline-'));
  try {
    const prepared = await run(
      process.execPath,
      [
        path.join(repoRoot, 'examples/google_adk_python/prepare-fixture.mjs'),
        destination,
      ],
      repoRoot
    );
    assert.equal(prepared.code, 0, prepared.stderr);
    const configPath = prepared.stdout.trim().split('\n').at(-1);
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    const imagePath = config.mounts[0].path;
    const imageBytes = await readFile(imagePath);
    assert.equal(
      createHash('sha256').update(imageBytes).digest('hex'),
      config.mounts[0].sha256
    );

    const verified = await run(
      process.execPath,
      [path.join(repoRoot, 'packages/cli/bin/knolo.mjs'), 'verify', imagePath],
      repoRoot
    );
    assert.equal(verified.code, 0, verified.stderr);
    const verification = JSON.parse(verified.stdout);
    assert.equal(verification.verified, true);
    assert.equal(verification.stateRoot, config.mounts[0].stateRoot);

    const server = spawn(
      process.execPath,
      [path.join(packageRoot, 'bin/knolo-mcp.mjs'), '--config', configPath],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );
    let stdout = '';
    server.stdout.setEncoding('utf8');
    server.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    const send = (message) => {
      server.stdin.write(`${JSON.stringify(message)}\n`);
    };
    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'cline-install', version: '0.0.0' },
        },
      });
      const initialized = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 1
      );
      assert.equal(initialized.result.serverInfo.name, 'knolo');
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { query: 'enterprise refunds' },
        },
      });
      const searched = await waitFor(
        () => jsonLines(stdout),
        (message) => message.id === 2
      );
      assert.notEqual(searched.result.isError, true);
      const body = searched.result.structuredContent;
      assert.match(body.hits[0].excerpt, /Annual enterprise refunds/);
      assert.match(body.receipts[0].receiptId, /^qr_/);
      assert.equal(body.hits[0].stateRoot, verification.stateRoot);
    } finally {
      server.stdin.end();
      await stop(server);
    }
  } finally {
    await rm(destination, { recursive: true, force: true });
  }
});

function run(command, args, cwd) {
  const child = spawnHost(command, args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`timed out\n${stderr}`));
    }, 20000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

function jsonLines(stdout) {
  const parts = stdout.split('\n');
  if (!stdout.endsWith('\n')) parts.pop();
  return parts
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line));
}

async function waitFor(read, predicate, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const found = read().find(predicate);
      if (found) return found;
    } catch {
      // A partial stdout chunk can land between reads.
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('timed out waiting for an MCP response');
}

function stop(child) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill();
    }, 1000);
    child.on('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
