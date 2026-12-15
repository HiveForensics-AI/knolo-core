import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { check, parse, square } from './coefficients.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const bin = (name) =>
  join(
    here,
    '../../packages',
    name,
    'bin',
    name === 'cli' ? 'knolo.mjs' : 'knolo-' + name + '.mjs'
  );
const temp = mkdtempSync(join(tmpdir(), 'knolo-matrix-'));
const env = { HOME: temp, USERPROFILE: temp, PATH: process.env.PATH };
const run = (pkg, ...args) =>
  execFileSync(process.execPath, [bin(pkg), ...args], {
    cwd: temp,
    env,
    encoding: 'utf8',
    timeout: 30000,
  });
const load = (path) => JSON.parse(readFileSync(path, 'utf8'));
const record = process.argv.includes('--record');
const dir = join(here, 'verification');
const pack = join(dir, 'skills.v5');
const config = join(temp, 'mount.json');

function build() {
  const box = join(temp, 'box.json');
  const out = join(temp, 'out');
  mkdirSync(join(temp, 'managed'));
  run(
    'box',
    'init',
    '--config',
    box,
    '--skills',
    join(here, 'skills'),
    '--managed-skills',
    join(temp, 'managed'),
    '--agent',
    'publisher'
  );
  run('box', 'build', '--config', box);
  run(
    'box',
    'export',
    '--config',
    box,
    '--out',
    out,
    '--license',
    'Apache-2.0'
  );
  mkdirSync(dir);
  for (const name of ['skills.v5', 'pins.json']) {
    copyFileSync(
      join(name === 'pins.json' ? join(temp, '.knolo', 'box') : out, name),
      join(dir, name)
    );
  }
}

async function replay() {
  const { sha256, stateRoot } = load(join(dir, 'pins.json')).scopes.skills;
  writeFileSync(
    config,
    JSON.stringify({
      agentId: 'reader',
      auditDir: join(temp, 'audit'),
      mounts: [
        {
          id: 'skills',
          path: pack,
          sha256,
          stateRoot,
          policyPath: join(here, 'policy.json'),
          agents: ['reader'],
          principal: 'box:reader',
        },
      ],
    })
  );
  const child = spawn(process.execPath, [bin('mcp'), '--config', config], {
    cwd: temp,
    env,
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 90000,
  });
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  let id = 0;
  async function send(method, params, notify = false) {
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        method,
        params,
        id: notify ? undefined : ++id,
      }) + '\n'
    );
    if (notify) return;
    for (;;) {
      const line = await lines.next();
      assert.ok(!line.done, 'MCP closed before reply');
      const message = JSON.parse(line.value);
      if (message.id !== id) continue;
      assert.ok(!message.error && !message.result.isError, line.value);
      return message.result.structuredContent;
    }
  }
  try {
    await send('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'matrix-receipt', version: '1' },
    });
    await send('notifications/initialized', {}, true);
    for (const query of ['exactseven', 'flippedseven']) {
      const search = await send('tools/call', {
        name: 'knolo_search',
        arguments: { query },
      });
      assert.equal(search.hits.length, 1);
      const bundle = join(dir, query + '.json');
      const fresh = join(temp, query + '.json');
      run(
        'cli',
        'receipt',
        'export',
        search.receipts[0].receiptId,
        '--config',
        config,
        '--redact',
        '--out',
        fresh
      );
      if (record) copyFileSync(fresh, bundle);
      const objectId = search.hits[0].objectId;
      for (const file of [bundle, fresh]) {
        const receipt = load(file).receipt;
        assert.equal(receipt.query, query);
        assert.deepEqual(
          receipt.queryResult.hits.map((h) => h.objectId),
          [objectId]
        );
        const verified = JSON.parse(
          run('cli', 'receipt', 'verify', file, '--pack', pack)
        );
        assert.equal(verified.ok, true);
        assert.equal(verified.byteSha256, sha256);
        assert.equal(verified.stateRoot, stateRoot);
        if (file === bundle) {
          console.log(query, verified.integrity, verified.receiptId);
          console.log(
            run('cli', 'receipt', 'cite', file, '--pack', pack).trim()
          );
        }
      }
      const hit = await send('tools/call', {
        name: 'knolo_get',
        arguments: { imageId: 'skills', stateRoot, objectId },
      });
      const rows = parse(hit.content);
      const errors = check(rows, 2);
      if (query === 'exactseven') {
        assert.deepEqual(errors, []);
        assert.deepEqual(check(square(rows), 4), []);
        console.log('7 products: 64/64. 49 products: 4096/4096.');
      } else {
        assert.deepEqual(
          errors,
          [0, 1].map((a) => ({ a, b: 3, c: 0, expected: 0, actual: 2 }))
        );
        console.log('Negative control: two wrong coefficients', errors);
      }
    }
  } finally {
    child.kill();
  }
}

try {
  if (record) build();
  await replay();
} finally {
  rmSync(temp, { recursive: true, force: true });
}
