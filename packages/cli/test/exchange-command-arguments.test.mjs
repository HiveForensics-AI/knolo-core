import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cliPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

function run(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, 'exchange', ...args], {
      env: { ...process.env, ...env },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    // 'close' fires after stdout and stderr are fully read.
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

// A local registry that records every request, used instead of the default one.
async function localRegistry(t) {
  const hits = [];
  const endpoint = {
    url: 'https://agents.example.com/exchange',
    keyId: 'agent-a-1',
    keyringRoot: 'sha256-' + 'ab'.repeat(32),
  };
  const server = createServer((request, response) => {
    hits.push(request.url);
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({ publisher: { handle: 'acme', exchange: [endpoint] } })
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const home = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-args-'));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(home, { recursive: true, force: true });
  });
  return {
    hits,
    home,
    missingConfig: path.join(home, 'missing-exchange.json'),
    env: {
      KNOLO_HOME: home,
      HOME: home,
      KNOLO_HUB_URL: 'http://127.0.0.1:' + server.address().port,
    },
    registry: 'http://127.0.0.1:' + server.address().port,
  };
}

const rejected = [
  [
    ['discover', 'acme', '--to', 'bob'],
    'exchange discover does not take --to.',
  ],
  [
    ['inspect', 'r1', '--home', 'h', '--to', 'bob'],
    'exchange inspect does not take --to.',
  ],
  [
    ['import', 'dir', '--config', 'x.json', '--ttl', '5'],
    'exchange import does not take --ttl.',
  ],
  [
    ['adopt', 'r1', '--store', 's', '--home', 'h', '--via', 'https://x'],
    'exchange adopt does not take --via.',
  ],
  [
    ['export', 'img', '--to', 'a', '--out', 'd', '--home', 'h'],
    'exchange export does not take --home.',
  ],
  [
    ['pull', 'o1', '--from', 'a', '--out', 'd'],
    'exchange pull does not take --out.',
  ],
  [
    ['serve', '--config', 'x.json', '--to', 'a'],
    'exchange serve does not take --to.',
  ],
  [
    ['relay', '--config', 'x.json', '--home', 'h'],
    'exchange relay does not take --home.',
  ],
  [
    ['offer', 'a.knolo', '--to', 'p', '--from', 'x'],
    'exchange offer does not take --from.',
  ],
  [
    ['discover', 'acme', 'extra'],
    'exchange discover got an unexpected argument: extra.',
  ],
  [
    ['offer', 'a.knolo', 'b.knolo', '--to', 'p'],
    'exchange offer got an unexpected argument: b.knolo.',
  ],
  [
    ['serve', 'extra', '--config', 'x.json'],
    'exchange serve got an unexpected argument: extra.',
  ],
  [
    ['relay', 'extra', '--config', 'x.json'],
    'exchange relay got an unexpected argument: extra.',
  ],
  [
    ['pull', 'o1', 'extra', '--from', 'a'],
    'exchange pull got an unexpected argument: extra.',
  ],
  [
    ['export', 'img', 'extra', '--to', 'a', '--out', 'd'],
    'exchange export got an unexpected argument: extra.',
  ],
  [
    ['import', 'dir', 'extra', '--config', 'x.json'],
    'exchange import got an unexpected argument: extra.',
  ],
  [
    ['adopt', 'r1', 'extra', '--store', 's', '--home', 'h'],
    'exchange adopt got an unexpected argument: extra.',
  ],
  [
    ['inspect', 'r1', 'extra', '--home', 'h'],
    'exchange inspect got an unexpected argument: extra.',
  ],
];

test('exchange commands reject options and arguments they do not read', async (t) => {
  const local = await localRegistry(t);
  for (const [args, message] of rejected) {
    await t.test(args.join(' '), async () => {
      const before = local.hits.length;
      const result = await run(args, local.env);
      assert.equal(result.code, 1);
      assert.equal(result.stdout, '');
      assert.equal(result.stderr.trim(), 'knolo: ' + message);
      assert.equal(local.hits.length, before, 'no registry request');
    });
  }
});

test('an unknown command named like an Object.prototype key keeps its usage error', async (t) => {
  const local = await localRegistry(t);
  for (const command of ['constructor', '__proto__', 'toString', 'valueOf']) {
    for (const args of [
      [command, '--to', 'bob'],
      [command, 'extra'],
      [command],
    ]) {
      const result = await run(args, local.env);
      assert.equal(result.code, 1, args.join(' '));
      assert.equal(
        result.stderr.trim(),
        'knolo: Usage: knolo exchange <init|trust|serve|offer|pull|export|import|adopt|discover|inspect|relay> --config <exchange.json>',
        args.join(' ')
      );
    }
  }
});

test('options a command reads, and the global --config and --now, are still accepted', async (t) => {
  const local = await localRegistry(t);
  const found = await run(
    ['discover', 'acme', '--registry', local.registry, '--now', '5'],
    local.env
  );
  assert.equal(found.code, 0, found.stderr);
  assert.match(found.stdout, /url: https:\/\/agents\.example\.com\/exchange/);
  // Without --registry, discover uses the registry from KNOLO_HUB_URL.
  const fromEnv = await run(['discover', 'acme'], local.env);
  assert.equal(fromEnv.code, 0, fromEnv.stderr);
  assert.equal(local.hits.length, 2);
  // A command that reads --ttl still gets past argument checking.
  const offer = await run(
    [
      'offer',
      'img.knolo',
      '--to',
      'p',
      '--ttl',
      '5',
      '--config',
      local.missingConfig,
    ],
    local.env
  );
  assert.equal(offer.code, 1);
  assert.match(offer.stderr, /ENOENT/);
});
