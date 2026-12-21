import assert from 'node:assert/strict';
import test from 'node:test';
import { main } from '../dist/cli.js';

async function runCli(argv) {
  const lines = [];
  const origLog = console.log;
  console.log = (...args) => lines.push(args.join(' '));
  try {
    const code = await main(argv);
    return {
      code,
      payload: lines.length ? JSON.parse(lines.at(-1)) : null,
    };
  } finally {
    console.log = origLog;
  }
}

test('knolo-code rejects unknown, cross-subcommand, duplicate, missing-value, and stray CLI arguments', async () => {
  for (const args of [
    ['build', '--unknown'],
    ['status', '-x'],
    ['query', '--bogus', 'foo'],
    ['mcp', '--root', '.'],
  ]) {
    const res = await runCli(args);
    assert.equal(res.code, 1, args.join(' '));
    assert.equal(res.payload?.error, 'CODE_QUERY', args.join(' '));
  }

  for (const args of [
    ['build', '--top-k', '5'],
    ['status', '--path', 'src/index.ts'],
    ['structure', 'foo', '--top-k', '5'],
    ['expand', 'chunk-1', '--path', 'src/index.ts'],
    ['query', '--start', '1', 'hello'],
  ]) {
    const res = await runCli(args);
    assert.equal(res.code, 1, args.join(' '));
    assert.match(
      res.payload?.message ?? '',
      /Unknown option --.+ for /,
      args.join(' ')
    );
  }

  for (const args of [
    ['query', '--top-k'],
    ['query', '--top-k', '--path', 'a.ts', 'hello'],
    ['build', '--root', ''],
  ]) {
    const res = await runCli(args);
    assert.equal(res.code, 1, args.join(' '));
    assert.match(
      res.payload?.message ?? '',
      /Missing value for --/,
      args.join(' ')
    );
  }

  for (const args of [
    ['build', '--root', 'a', '--root', 'b'],
    ['query', '--top-k', '3', '--top-k', '5', 'hello'],
  ]) {
    const res = await runCli(args);
    assert.equal(res.code, 1, args.join(' '));
    assert.match(
      res.payload?.message ?? '',
      /Duplicate option --/,
      args.join(' ')
    );
  }

  for (const args of [
    ['build', 'extra'],
    ['status', 'extra'],
    ['structure', 'a', 'b'],
    ['expand', 'c1', 'c2'],
  ]) {
    const res = await runCli(args);
    assert.equal(res.code, 1, args.join(' '));
    assert.match(
      res.payload?.message ?? '',
      /Unexpected argument/,
      args.join(' ')
    );
  }

  for (const badInt of ['0', '-1', '1.5', '1e2', '0x10', 'abc']) {
    const res = await runCli(['query', '--top-k', badInt, 'hello']);
    assert.equal(res.code, 1, badInt);
    assert.match(
      res.payload?.message ?? '',
      /--top-k must be a positive integer/,
      badInt
    );
  }
});
