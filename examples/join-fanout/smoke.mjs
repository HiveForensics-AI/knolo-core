import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const sum = (values) => values.reduce((a, b) => a + b, 0);
const lines = [700, 300],
  payments = [600, 400];
const pairs = lines.flatMap((l) => payments.map((p) => [l, p]));
assert.deepEqual([sum(lines), sum(payments)], [1000, 1000]);
assert.deepEqual(
  [0, 1].map((i) => sum(pairs.map((pair) => pair[i]))),
  [2000, 2000]
);
const cwd = mkdtempSync(join(tmpdir(), 'fanout-'));
const path = (name) => join(cwd, name);
const bin = (name) =>
  fileURLToPath(new URL(`../../packages/${name}.mjs`, import.meta.url));
const env = {
  HOME: cwd,
  USERPROFILE: cwd,
  TMPDIR: cwd,
  TEMP: cwd,
  TMP: cwd,
  PATH: process.env.PATH,
};
if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
const run = (name, ...args) =>
  execFileSync(process.execPath, [bin(name), ...args], {
    cwd,
    env,
    encoding: 'utf8',
    timeout: 15000,
  });
const json = (name, obj) => writeFileSync(path(name), JSON.stringify(obj));
const box = (cmd, ...args) =>
  run('box/bin/knolo-box', cmd, '--config', path('box.json'), ...args);
const cli = (...args) => run('cli/bin/knolo', ...args);
let server;
try {
  mkdirSync(path('skills/fanout'), { recursive: true });
  mkdirSync(path('managed'));
  writeFileSync(
    path('skills/fanout/SKILL.md'),
    readFileSync(new URL('guide.md', import.meta.url), 'utf8').replaceAll(
      '\r\n',
      '\n'
    )
  );
  box(
    'init',
    '--skills',
    path('skills'),
    '--managed-skills',
    path('managed'),
    '--agent',
    'publisher'
  );
  box('build');
  box('export', '--out', path('export'), '--license', 'Apache-2.0');
  const pack = path('export/skills.v5');
  const { sha256, stateRoot } = JSON.parse(
    readFileSync(path('.knolo/box/pins.json'), 'utf8')
  ).scopes.skills;
  console.log({ sha256, stateRoot });
  const principal = 'box:reader';
  json('policy.json', {
    version: 1,
    default: 'deny',
    rules: ['query', 'read'].map((action) => ({
      effect: 'allow',
      action,
      principal,
      kind: 'chunk',
    })),
  });
  json('mcp.json', {
    agentId: 'mcp',
    auditDir: path('audit'),
    mounts: [
      {
        id: 'skills',
        path: pack,
        sha256,
        stateRoot,
        policyPath: path('policy.json'),
        agents: ['mcp'],
        principal,
      },
    ],
  });
  server = spawn(
    process.execPath,
    [bin('mcp/bin/knolo-mcp'), '--config', path('mcp.json')],
    { cwd, env, stdio: ['pipe', 'pipe', 'inherit'], timeout: 15000 }
  );
  const replies = createInterface({ input: server.stdout })[
    Symbol.asyncIterator
  ]();
  function send(message) {
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  }
  async function call(id, method, params) {
    send({ id, method, params });
    for (;;) {
      const { value, done } = await replies.next();
      assert(!done, 'MCP closed');
      const msg = JSON.parse(value);
      if (msg.id !== id) continue;
      assert(!msg.error && !msg.result.isError, value);
      return msg.result;
    }
  }
  await call(1, 'initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'join-fanout', version: '1' },
  });
  send({ method: 'notifications/initialized' });
  const { structuredContent: result } = await call(2, 'tools/call', {
    name: 'knolo_search',
    arguments: { query: 'invoice fanout', imageIds: ['skills'] },
  });
  assert.match(result.hits[0].excerpt, /fanout/i);
  cli(
    'receipt',
    'export',
    result.receipts[0].receiptId,
    '--config',
    path('mcp.json'),
    '--out',
    'proof.json'
  );
  const check = (cmd) =>
    JSON.parse(cli('receipt', cmd, 'proof.json', '--pack', pack));
  const verified = check('verify'),
    citation = check('cite');
  assert.equal(verified.ok, true);
  assert.equal(verified.receiptId, result.receipts[0].receiptId);
  assert.equal(citation.pack.byteSha256, sha256);
  assert.equal(citation.pack.stateRoot, stateRoot);
  console.log({ verified, citation });
  if (process.argv[2]) {
    mkdirSync(process.argv[2]);
    for (const [name, source] of [
      ['skills.v5', pack],
      ['proof.json', path('proof.json')],
    ]) {
      writeFileSync(join(process.argv[2], name), readFileSync(source), {
        flag: 'wx',
      });
    }
  }
} finally {
  if (server && server.exitCode === null && !server.signalCode) {
    const closed = new Promise((resolve) => server.once('close', resolve));
    server.stdin.end();
    await closed;
  }
  rmSync(cwd, { recursive: true, force: true });
}
