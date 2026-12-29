import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { main } = await import('../dist/cli.js');

async function runMain(argv) {
  const log = console.log;
  const error = console.error;
  const out = [];
  const errs = [];
  console.log = (line) => out.push(String(line));
  console.error = (line) => errs.push(String(line));
  try {
    const code = await main(argv);
    return { code, out: out.join('\n'), errs: errs.join('\n') };
  } finally {
    console.log = log;
    console.error = error;
  }
}

test('unknown and misplaced flags fail closed', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-cli-flags-'));
  try {
    const cases = [
      [['build', '--bogus-flag'], /Unknown flag --bogus-flag for build/],
      [['build', '--root', root, '--bogus'], /Unknown flag/],
      [['status', '--root'], /--root needs a value/],
      [['status', '--top-k', '5'], /Unknown flag --top-k for status/],
      [['query', '--root', root, '--bogus', 'hello'], /Unknown flag/],
      [['query', '--root', root, '--top-k', 'abc', 'hello'], /whole number/],
      [['query', '--root', root, '--top-k', '0x10', 'hello'], /whole number/],
      [['query', '--root', root, '--top-k', '1e2', 'hello'], /whole number/],
      [['query', '--root', root, '--type', 'bogus-kind', 'hello'], /kind/],
      [
        ['status', '--root', root, '--root', root],
        /may only be specified once/,
      ],
      [['build', '--root', root, 'extra'], /Unexpected argument/],
      [['structure', '--root', root, 'a', 'b'], /Unexpected argument/],
      [['expand', '--root', root, 'chunk', '--start'], /needs a value/],
      [['expand', '--root', root, 'chunk', '--start', '-1'], /whole number/],
      [['mcp', '--bogus'], /Unknown argument --bogus for mcp/],
    ];
    for (const [argv, pattern] of cases) {
      const result = await runMain(argv);
      assert.equal(result.code, 1, argv.join(' '));
      const body = JSON.parse(result.out);
      assert.equal(body.ok, false, argv.join(' '));
      assert.equal(body.error, 'CODE_QUERY', argv.join(' '));
      assert.match(body.message, pattern, argv.join(' '));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('valid invocations still work and -- separates query text', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-cli-flags-'));
  try {
    const status = await runMain(['status', '--root', root]);
    assert.equal(status.code, 0);
    assert.equal(JSON.parse(status.out).ok, true);
    const query = await runMain(['query', '--root', root, '--', '--literal']);
    assert.equal(query.code, 1);
    assert.doesNotMatch(JSON.parse(query.out).message, /Unknown flag/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
