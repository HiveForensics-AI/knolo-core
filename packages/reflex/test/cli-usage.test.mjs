import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/reflex.mjs'
);
const USAGE =
  'Usage: reflex <build|inspect|verify|query|compare|evaluate|calibrate> ...';

function run(...args) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
}

test('reflex --help, -h and help print the usage and succeed', () => {
  for (const flag of ['--help', '-h', 'help']) {
    const result = run(flag);
    assert.equal(result.status, 0, flag + ' exit status');
    assert.equal(result.stdout, USAGE + '\n', flag + ' stdout');
    assert.equal(result.stderr, '', flag + ' stderr');
  }
});

test('the usage lists every command the CLI runs, including verify', () => {
  const result = run('--help');
  const listed = /<([^>]+)>/.exec(result.stdout)?.[1].split('|');
  assert.deepEqual(listed, [
    'build',
    'inspect',
    'verify',
    'query',
    'compare',
    'evaluate',
    'calibrate',
  ]);
  // Each listed command is dispatched: without arguments it prints its own
  // usage line instead of the general one.
  for (const command of listed) {
    const own = run(command);
    assert.equal(own.status, 1, command);
    assert.match(own.stderr, new RegExp('^Usage: reflex ' + command + ' '));
  }
});

test('a missing or unknown command still fails with the usage on stderr', () => {
  for (const args of [[], ['nope'], ['--nope']]) {
    const result = run(...args);
    assert.equal(result.status, 1, JSON.stringify(args));
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, USAGE + '\n');
  }
});
