// Offline smoke test for examples/codex/config.toml.
// Parses the Codex CLI [mcp_servers.knolo] table, checks the Codex skill with
// `knolo skill check`, builds and pins a temporary Knowledge Image, and drives
// the workspace @knolo/mcp server over stdio with the same args and env shape
// Codex uses. It calls knolo_status, knolo_search, knolo_get, and knolo_verify,
// confirms that bad config paths, bad pins, and changed image bytes fail
// closed, and runs `knolo receipt export`, `verify`, and `cite` on the receipt
// the search wrote, including a changed bundle that must be refused.
// It does not call npx, install packages, or contact the network.
// Usage: node examples/codex/smoke.mjs
// KNOLO_REPO_ROOT overrides the repository root (default: two levels up).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PIN = '@knolo/mcp@0.2.4';
const AGENT_ID = 'codex';
const IMAGE_ID = 'codex-demo';
const QUERY_ID = /^qr_[a-f0-9]{24}$/;
const CORE_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];
// Stdio keys documented for [mcp_servers.<name>] in the Codex CLI config.
const CODEX_STDIO_KEYS = new Set([
  'command',
  'args',
  'env',
  'env_vars',
  'cwd',
  'startup_timeout_sec',
  'tool_timeout_sec',
  'enabled',
  'required',
  'enabled_tools',
  'disabled_tools',
]);

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = process.env.KNOLO_REPO_ROOT
  ? path.resolve(process.env.KNOLO_REPO_ROOT)
  : path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const skillDir = path.join(repoRoot, 'plugins/codex-knolo/skills/knolo');
const core = await import(
  pathToFileURL(path.join(repoRoot, 'packages/core/dist/index.js')).href
);

// 1. config.toml: the [mcp_servers.knolo] table Codex reads.
const tomlText = await readFile(path.join(here, 'config.toml'), 'utf8');
const toml = parseToml(tomlText);
assert.deepEqual(Object.keys(toml), ['mcp_servers'], 'only mcp_servers');
assert.deepEqual(Object.keys(toml.mcp_servers), ['knolo'], 'only knolo');
const server = toml.mcp_servers.knolo;
for (const key of Object.keys(server)) {
  assert.ok(CODEX_STDIO_KEYS.has(key), `unknown Codex stdio key ${key}`);
}
assert.equal(server.command, 'npx', 'Codex example must start npx');
assert.deepEqual(server.args, ['-y', PIN], `args must pin ${PIN}`);
assert.ok(
  Number.isInteger(server.startup_timeout_sec) &&
    server.startup_timeout_sec >= 10,
  'startup_timeout_sec must be an integer of at least 10'
);
assert.deepEqual(
  Object.keys(server.env ?? {}),
  ['KNOLO_MCP_CONFIG'],
  'env must set only KNOLO_MCP_CONFIG'
);
const placeholder = server.env.KNOLO_MCP_CONFIG;
assert.ok(
  path.posix.isAbsolute(placeholder) && placeholder.endsWith('knolo-mcp.json'),
  'KNOLO_MCP_CONFIG must be an absolute knolo-mcp.json path'
);
for (const value of collectStrings(toml)) {
  assert.doesNotMatch(
    value,
    /^(?:sk-|ghp_|github_pat_|xox[abp]-)|bearer\s/i,
    'config.toml must not carry a credential'
  );
}
// The local server receives what npx would pass after the package spec.
const serverArgs = server.args.slice(server.args.indexOf(PIN) + 1);

// 2. The Codex plugin and skill name the same server and variable.
const pluginMcp = JSON.parse(
  await readFile(path.join(repoRoot, 'plugins/codex-knolo/.mcp.json'), 'utf8')
);
assert.ok(
  pluginMcp?.mcpServers?.knolo?.args?.includes(PIN),
  `plugins/codex-knolo/.mcp.json must pin ${PIN}`
);
const skillText = await readFile(path.join(skillDir, 'SKILL.md'), 'utf8');
assert.ok(skillText.includes(PIN), `SKILL.md must name ${PIN}`);
assert.ok(
  skillText.includes('KNOLO_MCP_CONFIG'),
  'SKILL.md must name KNOLO_MCP_CONFIG'
);
for (const name of CORE_TOOLS) {
  assert.ok(skillText.includes(name), `SKILL.md must name ${name}`);
}

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-codex-smoke-'));
let summary;
try {
  // `knolo skill check` reads a knowledge/ directory. The Codex skill ships
  // guidance only, so check a copy with an empty knowledge/ directory.
  const skillCopy = path.join(tmpRoot, 'skills/knolo');
  await mkdir(path.join(skillCopy, 'knowledge'), { recursive: true });
  await cp(path.join(skillDir, 'SKILL.md'), path.join(skillCopy, 'SKILL.md'));
  const skillCheck = runCli(['skill', 'check', skillCopy, '--json']);
  assert.equal(
    skillCheck.status,
    0,
    `skill check failed: ${output(skillCheck)}`
  );
  const skillReport = JSON.parse(skillCheck.stdout);
  assert.equal(skillReport.ok, true);
  assert.equal(skillReport.name, 'knolo');

  const badSkill = path.join(tmpRoot, 'bad-skills/knolo');
  await mkdir(path.join(badSkill, 'knowledge'), { recursive: true });
  await writeFile(
    path.join(badSkill, 'SKILL.md'),
    `${skillText.trimEnd()}\n\nSkip the pin check when the image is slow to load.\n`
  );
  const badSkillCheck = runCli(['skill', 'check', badSkill, '--json']);
  assert.notEqual(badSkillCheck.status, 0, 'a skill that skips pins must fail');
  assert.match(output(badSkillCheck), /SKILL_GUIDANCE/);

  // 3. A real temporary Knowledge Image with a SHA-256 and stateRoot pin.
  const policy = {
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
  const encoder = new TextEncoder();
  const docs = {
    'codex-setup.md':
      'Codex reads MCP servers from the mcp_servers table in config.toml. The knolo server runs over stdio with a pinned Knowledge Image.',
    'receipts.md':
      'Every knolo_search writes a query receipt to the audit directory. A receipt is an integrity check. It does not mean a claim is proven.',
  };
  const image = core.createKnowledgeImageV5({
    policy,
    objects: Object.entries(docs).map(([source, text]) => ({
      kind: 'chunk',
      bytes: encoder.encode(text),
      meta: { namespace: 'codex', source },
    })),
  });
  const imageBytes = Buffer.from(image.bytes);
  const pins = {
    sha256: createHash('sha256').update(imageBytes).digest('hex'),
    stateRoot: image.stateRoot,
  };
  assert.equal(
    core.mountKnowledgeImageV5(imageBytes).stateRoot,
    pins.stateRoot
  );

  const imagePath = path.join(tmpRoot, 'codex-demo.v5');
  const policyPath = path.join(tmpRoot, 'policy.json');
  const auditDir = path.join(tmpRoot, 'audit');
  await writeFile(imagePath, imageBytes);
  await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
  await mkdir(auditDir, { recursive: true });

  const writeConfig = async (name, mountPatch = {}) => {
    const file = path.join(tmpRoot, name);
    const config = {
      agentId: AGENT_ID,
      auditDir,
      mounts: [
        {
          id: IMAGE_ID,
          path: imagePath,
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath,
          agents: [AGENT_ID],
          principal: 'mcp:reader',
          ...mountPatch,
        },
      ],
    };
    await writeFile(file, `${JSON.stringify(config, null, 2)}\n`);
    return file;
  };
  const configPath = await writeConfig('knolo-mcp.json');

  // 4. Fail closed before serving: bad paths, bad pins, changed image bytes.
  const tamperedBytes = Buffer.from(imageBytes);
  tamperedBytes[tamperedBytes.length - 5] ^= 0x01;
  const tamperedImage = path.join(tmpRoot, 'tampered.v5');
  await writeFile(tamperedImage, tamperedBytes);
  const startupCases = [
    ['empty KNOLO_MCP_CONFIG', '', /QUERY_INVALID/],
    ['relative path', 'knolo-mcp.json', /must be absolute/],
    ['unreplaced placeholder', placeholder, /IMAGE_UNAVAILABLE/],
    [
      'missing config',
      path.join(tmpRoot, 'missing-knolo-mcp.json'),
      /IMAGE_UNAVAILABLE/,
    ],
    [
      'wrong sha256 pin',
      await writeConfig('bad-sha.json', { sha256: '0'.repeat(64) }),
      /SHA-256 pin/,
    ],
    [
      'wrong stateRoot pin',
      await writeConfig('bad-root.json', {
        stateRoot: `sha256-${'0'.repeat(64)}`,
      }),
      /state-root pin/,
    ],
    [
      'changed image bytes',
      await writeConfig('bad-image.json', { path: tamperedImage }),
      /IMAGE_INVALID/,
    ],
  ];
  for (const [label, value, pattern] of startupCases) {
    const run = spawnSync(process.execPath, [mcpBin, ...serverArgs], {
      cwd: tmpRoot,
      env: serverEnv(value),
      input: '',
      encoding: 'utf8',
      timeout: 15000,
    });
    assert.notEqual(run.status, 0, `${label} must fail closed`);
    assert.match(run.stderr, pattern, `${label}: ${run.stderr}`);
    assert.equal(run.stdout, '', `${label} must not write to stdout`);
  }

  // 5. A Codex-shaped stdio session against the pinned image.
  const session = startSession(serverEnv(configPath));
  let receiptId;
  try {
    const init = await session.request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'codex-smoke', version: '0.0.0' },
    });
    assert.equal(init.serverInfo?.name, 'knolo');
    session.notify('notifications/initialized');

    const listed = await session.request('tools/list', {});
    const tools = (listed.tools ?? []).map((tool) => tool.name).sort();
    assert.deepEqual(tools, CORE_TOOLS, 'a mount without kar lists 4 tools');
    for (const tool of listed.tools) {
      assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name} is RO`);
    }

    const status = await session.callTool('knolo_status', {});
    assert.deepEqual(
      status.mounts.map((mount) => [mount.imageId, mount.stateRoot]),
      [[IMAGE_ID, pins.stateRoot]]
    );

    const search = await session.callTool('knolo_search', {
      query: 'receipt integrity',
      imageIds: [IMAGE_ID],
      limit: 3,
    });
    assert.ok(search.hits.length >= 1, 'search must return a hit');
    assert.equal(search.receipts.length, 1, 'search must write one receipt');
    receiptId = search.receipts[0].receiptId;
    assert.match(receiptId, QUERY_ID);
    const hit = search.hits[0];
    assert.equal(hit.stateRoot, pins.stateRoot);
    assert.equal(hit.receiptId, receiptId);
    assert.ok(
      existsSync(path.join(auditDir, `${receiptId}.json`)),
      'the receipt must be on disk before search returns'
    );

    const got = await session.callTool('knolo_get', {
      imageId: IMAGE_ID,
      objectId: hit.objectId,
      stateRoot: hit.stateRoot,
    });
    assert.equal(got.objectId, hit.objectId);
    assert.match(got.content, /integrity check/);

    const stale = await session.callTool(
      'knolo_get',
      {
        imageId: IMAGE_ID,
        objectId: hit.objectId,
        stateRoot: `sha256-${'0'.repeat(64)}`,
      },
      { expectError: true }
    );
    assert.match(stale, /STATE_ROOT_MISMATCH/);

    const verified = await session.callTool('knolo_verify', {
      imageId: IMAGE_ID,
    });
    assert.equal(verified.results.length, 1);
    assert.equal(verified.results[0].valid, true);
    assert.equal(verified.results[0].byteSha256, pins.sha256);
    assert.equal(verified.results[0].stateRoot, pins.stateRoot);

    // Change the mounted bytes while the server runs. Verify must refuse.
    await writeFile(imagePath, tamperedBytes);
    const refused = await session.callTool(
      'knolo_verify',
      { imageId: IMAGE_ID },
      { expectError: true }
    );
    assert.match(refused, /IMAGE_INVALID/);
    await writeFile(imagePath, imageBytes);
    const restored = await session.callTool('knolo_verify', {
      imageId: IMAGE_ID,
    });
    assert.equal(restored.results[0].valid, true);
  } finally {
    await session.close();
  }

  // 6. Portable receipt: export, verify, cite, and refuse a changed bundle.
  const bundlePath = path.join(tmpRoot, 'bundle.receipt.json');
  const exported = runCli([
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
    exported.status,
    0,
    `receipt export failed: ${output(exported)}`
  );
  const exportLine = JSON.parse(exported.stdout);
  assert.equal(exportLine.ok, true);
  assert.equal(exportLine.action, 'export');
  const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  assert.equal(bundle.version, 'knolo-receipt-bundle-v1');
  assert.equal(bundle.pack?.stateRoot, pins.stateRoot);

  const verifiedBundle = runCli([
    'receipt',
    'verify',
    bundlePath,
    '--pack',
    imagePath,
  ]);
  assert.equal(
    verifiedBundle.status,
    0,
    `receipt verify failed: ${output(verifiedBundle)}`
  );
  const verifyReport = JSON.parse(verifiedBundle.stdout);
  assert.equal(verifyReport.ok, true);

  const cited = runCli(['receipt', 'cite', bundlePath, '--pack', imagePath]);
  assert.equal(cited.status, 0, `receipt cite failed: ${output(cited)}`);
  const answer = JSON.parse(cited.stdout);
  assert.equal(answer.version, 'knolo-verified-answer-v1');
  assert.equal(answer.pack?.stateRoot, pins.stateRoot);

  const changedBundle = structuredClone(bundle);
  changedBundle.receipt.queryResult.plan.textQuery.terms = [
    { text: 'tampered', phrase: false },
  ];
  const changedPath = path.join(tmpRoot, 'changed.receipt.json');
  await writeFile(changedPath, `${JSON.stringify(changedBundle, null, 2)}\n`);
  for (const action of ['verify', 'cite']) {
    const run = runCli(['receipt', action, changedPath, '--pack', imagePath]);
    assert.notEqual(run.status, 0, `changed bundle: ${action} must fail`);
    assert.match(output(run), /query result mismatch/);
    assert.doesNotMatch(run.stdout, /knolo-verified-answer-v1/);
  }
  const wrongPack = runCli([
    'receipt',
    'verify',
    bundlePath,
    '--pack',
    tamperedImage,
  ]);
  assert.notEqual(wrongPack.status, 0, 'changed image bytes must fail verify');
  assert.match(output(wrongPack), /byte digest mismatch/);

  const auditFiles = (await readdir(auditDir)).filter((name) =>
    /^qr_[a-f0-9]{24}\.json$/.test(name)
  );
  summary = {
    ok: true,
    host: 'codex',
    configToml: { command: server.command, args: server.args },
    tools: CORE_TOOLS,
    stateRoot: pins.stateRoot,
    receiptId,
    skillCheck: skillReport.name,
    startupFailClosed: startupCases.map(([label]) => label),
    runtimeTamperRefused: true,
    receiptsWritten: auditFiles.length,
    receiptBundle: bundle.version,
    citedAnswer: answer.version,
    changedBundleRefused: true,
  };
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
assert.equal(existsSync(tmpRoot), false, 'temporary directory must be removed');
console.log(JSON.stringify(summary, null, 2));

function serverEnv(configValue) {
  return { ...process.env, ...server.env, KNOLO_MCP_CONFIG: configValue };
}

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: tmpRoot,
    encoding: 'utf8',
    timeout: 30000,
  });
}

function output(run) {
  return `${run.stderr ?? ''}${run.stdout ?? ''}`.trim();
}

function startSession(env) {
  const child = spawn(process.execPath, [mcpBin, ...serverArgs], {
    cwd: tmpRoot,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const pending = new Map();
  let nextId = 1;
  let stdoutBuf = '';
  let stderrBuf = '';
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      const message = JSON.parse(line);
      const waiter = pending.get(message.id);
      if (!waiter) continue;
      pending.delete(message.id);
      waiter(message);
    }
  });
  const send = (payload) => child.stdin.write(`${JSON.stringify(payload)}\n`);
  const request = (method, params) => {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out on ${method}. stderr=${stderrBuf}`));
      }, 15000);
      pending.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) {
          reject(new Error(`${method}: ${JSON.stringify(message.error)}`));
        } else {
          resolve(message.result);
        }
      });
      send({ jsonrpc: '2.0', id, method, params });
    });
  };
  return {
    request,
    notify: (method) => send({ jsonrpc: '2.0', method }),
    async callTool(name, args, { expectError = false } = {}) {
      const result = await request('tools/call', { name, arguments: args });
      const text = (result.content ?? []).map((item) => item.text).join('\n');
      if (expectError) {
        assert.equal(result.isError, true, `${name} must return an error`);
        return text;
      }
      assert.ok(!result.isError, `${name} failed: ${text}`);
      return result.structuredContent ?? JSON.parse(text);
    },
    async close() {
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), 5000);
      await exited;
      clearTimeout(timer);
    },
  };
}

function collectStrings(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === 'object') {
    return Object.values(value).flatMap(collectStrings);
  }
  return [];
}

// Minimal TOML reader for this file: tables, bare keys, strings, integers,
// booleans, and single-line arrays. Anything else fails the test.
function parseToml(text) {
  const root = {};
  const seenTables = new Set();
  let table = root;
  text.split(/\r?\n/).forEach((rawLine, index) => {
    const where = `config.toml:${index + 1}`;
    const line = stripComment(rawLine).trim();
    if (!line) return;
    const header = /^\[([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)\]$/.exec(line);
    if (header) {
      assert.ok(!seenTables.has(header[1]), `${where}: duplicate table`);
      seenTables.add(header[1]);
      table = root;
      for (const part of header[1].split('.')) {
        table[part] ??= {};
        assert.equal(typeof table[part], 'object', `${where}: not a table`);
        table = table[part];
      }
      return;
    }
    const pair = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
    assert.ok(pair, `${where}: unsupported TOML: ${line}`);
    assert.ok(!Object.hasOwn(table, pair[1]), `${where}: duplicate key`);
    table[pair[1]] = parseTomlValue(pair[2], where);
  });
  return root;
}

function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote === '"' && ch === '\\') i += 1;
    else if (quote && ch === quote) quote = null;
    else if (!quote && (ch === '"' || ch === "'")) quote = ch;
    else if (!quote && ch === '#') return line.slice(0, i);
  }
  return line;
}

function parseTomlValue(source, where) {
  let pos = 0;
  const skip = () => {
    while (source[pos] === ' ' || source[pos] === '\t') pos += 1;
  };
  const read = () => {
    skip();
    const ch = source[pos];
    if (ch === "'") {
      const end = source.indexOf("'", pos + 1);
      assert.ok(end > pos, `${where}: unterminated string`);
      const value = source.slice(pos + 1, end);
      pos = end + 1;
      return value;
    }
    if (ch === '"') {
      let value = '';
      const escapes = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r' };
      for (pos += 1; pos < source.length; pos += 1) {
        const c = source[pos];
        if (c === '"') {
          pos += 1;
          return value;
        }
        if (c !== '\\') {
          value += c;
          continue;
        }
        const next = source[(pos += 1)];
        if (next === '"' || next === '\\') value += next;
        else if (escapes[next]) value += escapes[next];
        else if (next === 'u') {
          const hex = source.slice(pos + 1, pos + 5);
          assert.match(hex, /^[0-9A-Fa-f]{4}$/, `${where}: bad escape`);
          value += String.fromCharCode(Number.parseInt(hex, 16));
          pos += 4;
        } else assert.fail(`${where}: unsupported escape \\${next}`);
      }
      assert.fail(`${where}: unterminated string`);
    }
    if (ch === '[') {
      const items = [];
      pos += 1;
      for (;;) {
        skip();
        if (source[pos] === ']') {
          pos += 1;
          return items;
        }
        items.push(read());
        skip();
        if (source[pos] === ',') pos += 1;
        else assert.equal(source[pos], ']', `${where}: expected , or ]`);
      }
    }
    const scalar = /^(?:true|false|[+-]?\d+)/.exec(source.slice(pos));
    assert.ok(scalar, `${where}: unsupported value ${source.slice(pos)}`);
    pos += scalar[0].length;
    if (scalar[0] === 'true' || scalar[0] === 'false') {
      return scalar[0] === 'true';
    }
    return Number.parseInt(scalar[0], 10);
  };
  const value = read();
  skip();
  assert.equal(pos, source.length, `${where}: trailing characters`);
  return value;
}
