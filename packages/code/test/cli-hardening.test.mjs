import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { main, parseCliArgs } from '../dist/cli.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sampleDir = path.resolve(here, '../examples/sample');
const cliBin = path.resolve(here, '../bin/knolo-code.mjs');

async function captureMain(argv) {
  const stdout = [];
  const stderr = [];
  const origLog = console.log;
  const origErr = console.error;
  console.log = (...args) => stdout.push(args.join(' '));
  console.error = (...args) => stderr.push(args.join(' '));
  try {
    const code = await main(argv);
    return { code, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
  } finally {
    console.log = origLog;
    console.error = origErr;
  }
}

test('parseCliArgs and main do not let --help or -h hijack post-double-dash positionals or inline flag values', async () => {
  const afterDashHelp = parseCliArgs(['query', '--', '--help']);
  assert.equal(afterDashHelp.kind, 'command');
  assert.equal(afterDashHelp.command, 'query');
  assert.deepEqual(afterDashHelp.args.positionals, ['--help']);

  const afterDashH = parseCliArgs(['query', '--', '-h']);
  assert.equal(afterDashH.kind, 'command');
  assert.deepEqual(afterDashH.args.positionals, ['-h']);

  const inlinePath = parseCliArgs(['query', '--path=-h', 'routes']);
  assert.equal(inlinePath.kind, 'command');
  assert.equal(inlinePath.args.path, '-h');

  const topHelp = parseCliArgs(['--help']);
  assert.equal(topHelp.kind, 'help');
  assert.equal(topHelp.exitCode, 0);

  const subHelp = parseCliArgs(['query', '-h']);
  assert.equal(subHelp.kind, 'help');
  assert.equal(subHelp.exitCode, 0);

  const unknownHelp = parseCliArgs(['bogus', '--help']);
  assert.equal(unknownHelp.kind, 'error');
  assert.equal(unknownHelp.failure.error, 'CODE_QUERY');

  const missingBeforeHelp = parseCliArgs(['build', '--root', '--help']);
  assert.equal(missingBeforeHelp.kind, 'error');
  assert.equal(missingBeforeHelp.failure.error, 'CODE_QUERY');

  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-cli-'));
  try {
    await cp(sampleDir, dir, { recursive: true });
    const built = spawnSync(
      process.execPath,
      [cliBin, 'build', '--root', dir],
      { encoding: 'utf8' }
    );
    assert.equal(built.status, 0, built.stderr);

    // Querying for "-h" after "--" executes query JSON rather than printing USAGE
    const q = spawnSync(
      process.execPath,
      [cliBin, 'query', '--root', dir, '--', '-h'],
      { encoding: 'utf8' }
    );
    assert.equal(q.status, 0, q.stderr);
    const parsed = JSON.parse(q.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.tool, 'code_image_query');
    assert.equal(q.stderr, '');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('main fails closed with structured CODE_QUERY JSON on malformed, sparse, NUL-byte, and revoked-Proxy argv', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable([], {});
  revoke();

  const hugeSparse = new Array(10_000_000);
  hugeSparse[9_999_999] = 'status';

  const negZeroLen = new Proxy(['status'], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });

  const mutatingLastElem = new Proxy(['status'], {
    get(target, prop, receiver) {
      const val = Reflect.get(target, prop, receiver);
      if (prop === '0') {
        target.push('extra');
      }
      return val;
    },
  });
  assert.equal(parseCliArgs(mutatingLastElem).kind, 'error');

  for (const badArgv of [
    null,
    undefined,
    'status',
    {},
    revoked,
    hugeSparse,
    negZeroLen,
    new Proxy(['status'], {
      get(target, prop, receiver) {
        const val = Reflect.get(target, prop, receiver);
        if (prop === '0') target.push('extra');
        return val;
      },
    }),
    ['status', 123],
    ['build', '--root', 'bad\0path'],
    ['query', 'hello\0world'],
    ['query', '--path', 'a\0b', 'routes'],
  ]) {
    const res = await captureMain(badArgv);
    assert.equal(res.code, 1);
    const payload = JSON.parse(res.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.error, 'CODE_QUERY');
  }
});

test('cli rejects empty --root, invalid --type, bad integer ranges, start > end, unknown/duplicate/cross flags, and stray positionals', async () => {
  const cases = [
    ['constructor'],
    ['toString'],
    ['build', '--root', ''],
    ['build', '--root='],
    ['build', '--root'],
    ['build', '--bogus'],
    ['build', '--top-k', '3'],
    ['build', 'extra'],
    ['status', '--root', 'a', '--root', 'b'],
    ['status', 'extra'],
    ['query', '--type', 'bogus', 'routes'],
    ['query', '--top-k', '0', 'routes'],
    ['query', '--top-k', '21', 'routes'],
    ['query', '--top-k', '1e1', 'routes'],
    ['query', '--top-k', '0x2', 'routes'],
    ['query', '--top-k', '-1', 'routes'],
    ['query', '--start', '0', 'routes'],
    ['query', '   '],
    ['structure', 'routes.ts', 'extra'],
    ['expand', '--start', '10', '--end', '5', 'chunk-1'],
    ['expand', '--start', '-1', 'chunk-1'],
    ['expand', '--end', '1.5', 'chunk-1'],
    ['expand', 'chunk-1', 'extra'],
    ['mcp', 'extra'],
    ['mcp', '--root', '.'],
  ];

  for (const args of cases) {
    const res = await captureMain(args);
    assert.equal(res.code, 1, `expected exit 1 for ${args.join(' ')}`);
    const payload = JSON.parse(res.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.error, 'CODE_QUERY');
  }

  // Valid expand with start === end parses cleanly
  const validExpand = parseCliArgs([
    'expand',
    '--start=4',
    '--end=4',
    'chunk-1',
  ]);
  assert.equal(validExpand.kind, 'command');
  assert.equal(validExpand.args.start, 4);
  assert.equal(validExpand.args.end, 4);

  // Valid query with --flag=value and -- executes end-to-end
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-cli-ok-'));
  try {
    await cp(sampleDir, dir, { recursive: true });
    const buildRes = await captureMain(['build', `--root=${dir}`]);
    assert.equal(buildRes.code, 0, buildRes.stdout);
    const queryRes = await captureMain([
      'query',
      `--root=${dir}`,
      '--type=function',
      '--top-k=2',
      '--',
      'addRouteHandler',
    ]);
    assert.equal(queryRes.code, 0, queryRes.stdout);
    const payload = JSON.parse(queryRes.stdout);
    assert.equal(payload.ok, true);
    assert.ok(payload.chunks.some((c) => c.name === 'addRouteHandler'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
