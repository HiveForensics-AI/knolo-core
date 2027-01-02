import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const bin = (name, file) => path.join(root, 'packages', name, 'bin', file);

let work;
let env;
let pin;
let knoloConfig;

function node(args) {
  return spawnSync(process.execPath, args, {
    cwd: root,
    env,
    encoding: 'utf8',
    timeout: 120_000,
  });
}

function must(args) {
  const result = node(args);
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

/** Run the preflight against the shipped mcp-config.json. */
function preflight(stateRoot, image = 'skills') {
  const result = node([
    path.join(here, 'preflight.mjs'),
    path.join(here, 'mcp-config.json'),
    '--image',
    image,
    '--state-root',
    stateRoot,
    '--local-mcp',
    bin('mcp', 'knolo-mcp.mjs'),
    '--knolo-config',
    knoloConfig,
    '--show-server-output',
  ]);
  console.log(`exit ${result.status}: ${result.stdout}${result.stderr}`.trim());
  return result;
}

before(async () => {
  work = await mkdtemp(path.join(tmpdir(), 'knolo-preflight-'));
  env = { ...process.env, HOME: work, USERPROFILE: work };
  for (const name of Object.keys(env)) {
    if (name.startsWith('KNOLO_')) delete env[name];
  }
  const skills = path.join(work, 'skills');
  await mkdir(path.join(skills, 'demo'), { recursive: true });
  await mkdir(path.join(work, 'managed'), { recursive: true });
  await writeFile(
    path.join(skills, 'demo', 'SKILL.md'),
    '# Preflight demo\n\nCheck the served stateRoot against the pin.\n'
  );

  const box = bin('box', 'knolo-box.mjs');
  const boxConfig = path.join(work, 'box.config.json');
  must([
    box,
    'init',
    '--config',
    boxConfig,
    '--skills',
    skills,
    '--managed-skills',
    path.join(work, 'managed'),
    '--agent',
    'publisher',
  ]);
  must([box, 'build', '--config', boxConfig]);
  const built = path.join(work, '.knolo/box');
  pin = JSON.parse(await readFile(path.join(built, 'pins.json'), 'utf8')).scopes
    .skills;
  knoloConfig = path.join(work, 'knolo-mcp.json');
  const auditDir = path.join(work, 'audit');
  await mkdir(auditDir, { recursive: true });
  must([
    bin('cli', 'knolo.mjs'),
    'mount',
    'add',
    `sha256:${pin.sha256}`,
    '--path',
    path.join(built, 'skills.v5'),
    '--policy',
    path.join(built, 'policy.json'),
    '--config',
    knoloConfig,
    '--id',
    'skills',
    '--agent',
    'receiver',
    '--audit-dir',
    auditDir,
  ]);
});

after(() => rm(work, { recursive: true, force: true }));

test('passes when the pinned image is served', () => {
  const result = preflight(pin.stateRoot);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), `PASS skills ${pin.stateRoot}`);
});

test('fails on a different stateRoot', () => {
  const result = preflight(`sha256-${'0'.repeat(64)}`);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /stateRoot mismatch/);
});

test('fails when the image id is not mounted', () => {
  const result = preflight(pin.stateRoot, 'absent');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /is not mounted/);
});

test('applies env and cwd from the config entry', async () => {
  const config = path.join(work, 'host-config.json');
  const entry = {
    command: process.execPath,
    args: ['knolo-mcp.mjs'],
    cwd: path.dirname(bin('mcp', 'knolo-mcp.mjs')),
    env: { KNOLO_MCP_CONFIG: knoloConfig },
  };
  await writeFile(config, JSON.stringify({ mcpServers: { knolo: entry } }));
  const result = node([
    path.join(here, 'preflight.mjs'),
    config,
    '--image',
    'skills',
    '--state-root',
    pin.stateRoot,
  ]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), `PASS skills ${pin.stateRoot}`);
});

test('rejects a timeout that is not a positive integer', () => {
  const result = node([
    path.join(here, 'preflight.mjs'),
    path.join(here, 'mcp-config.json'),
    '--image',
    'skills',
    '--state-root',
    pin.stateRoot,
    '--timeout-ms',
    'soon',
  ]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--timeout-ms must be a positive integer/);
});

/** Run the preflight against a stand-in server that misbehaves on purpose. */
async function standIn(source, ...flags) {
  const script = path.join(work, 'stand-in.mjs');
  const config = path.join(work, 'stand-in.json');
  await writeFile(script, source);
  const entry = { command: process.execPath, args: [script] };
  await writeFile(config, JSON.stringify({ mcpServers: { knolo: entry } }));
  const args = [path.join(here, 'preflight.mjs'), config];
  return node([...args, '--image', 'demo', '--state-root', 'root', ...flags]);
}

const answers = `
import { createInterface } from 'node:readline';
const tools = ['search', 'get', 'verify', 'status'];
const results = {
  initialize: {},
  'tools/list': { tools: tools.map((name) => ({ name: 'knolo_' + name })) },
  knolo_status: {
    structuredContent: { mounts: [{ imageId: 'demo', stateRoot: 'root' }] },
  },
  knolo_verify: {
    structuredContent: { results: [{ imageId: 'demo', valid: true }] },
  },
};
createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  const result = results[params?.name ?? method];
  if (id) console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
});
`;

test('hides server output unless asked', async () => {
  const leaks = [
    "console.error('hunter2'); process.exit(3);",
    "console.log('hunter2'); setInterval(() => {}, 1000);",
    `process.stdin.once('data', () => console.log(JSON.stringify({
      jsonrpc: '2.0', id: 1, error: { code: 1, message: 'hunter2' } })));`,
  ];
  for (const source of leaks) {
    const quiet = await standIn(source);
    assert.equal(quiet.status, 1);
    assert.match(quiet.stderr, /--show-server-output/);
    assert.doesNotMatch(quiet.stdout + quiet.stderr, /hunter2/);
    const shown = await standIn(source, '--show-server-output');
    assert.equal(shown.status, 1);
    assert.match(shown.stderr, /hunter2/);
  }
});

test('ignores a null line from the server', async () => {
  const result = await standIn(`console.log('null');${answers}`);
  assert.equal(result.status, 0, result.stderr);
});

test('exits when the server ignores the stop signal', async () => {
  const started = Date.now();
  const result = await standIn(
    `process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);${answers}`
  );
  assert.equal(result.status, 0, result.stderr);
  assert.ok(Date.now() - started < 20_000);
});

// Keep last: it damages the image the other tests use.
test('fails after the image bytes change', async () => {
  const image = path.join(work, '.knolo/box/skills.v5');
  const bytes = await readFile(image);
  bytes[Math.floor(bytes.length / 2)] ^= 0xff;
  await writeFile(image, bytes);
  const result = preflight(pin.stateRoot);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /IMAGE_INVALID|did not verify/);
});
