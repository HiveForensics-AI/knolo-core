import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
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

test('the README pack builds and answers the README query', (t) => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const example = readme.match(
    /`reflex-input\.json`:\s+```json\r?\n([\s\S]*?)```\s+```bash\r?\n([\s\S]*?)```/
  );
  assert.ok(example, 'the README has no build example');
  const cwd = mkdtempSync(path.join(tmpdir(), 'reflex-readme-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(path.join(cwd, 'reflex-input.json'), example[1]);
  mkdirSync(path.join(cwd, 'dist'));
  let last;
  for (const line of example[2].trim().split(/\r?\n/)) {
    const [name, ...args] = line
      .match(/"[^"]*"|\S+/g)
      .map((part) => part.replaceAll('"', ''));
    assert.equal(name, 'reflex');
    last = spawnSync(process.execPath, [cli, ...args], {
      cwd,
      encoding: 'utf8',
    });
    assert.equal(last.status, 0, `${line}: ${last.stderr}`);
  }
  assert.equal(JSON.parse(last.stdout).disposition, 'ready');
});

test('query, compare and evaluate reach atoms scoped to a locale and version', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'reflex-scope-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const fixture = (name) => new URL(`../fixtures/${name}`, import.meta.url);
  const input = JSON.parse(
    readFileSync(fixture('support-triage.json'), 'utf8')
  );
  input.atoms[0].scope.productVersion = '2';
  const inputPath = path.join(cwd, 'input.json');
  const image = path.join(cwd, 'support.knolo');
  writeFileSync(inputPath, JSON.stringify(input));
  const built = run('build', inputPath, image);
  assert.equal(built.status, 0, built.stderr);
  const tasks = fileURLToPath(fixture('tasks.json'));
  const answer = (...scope) => {
    const outputs = [
      run('query', image, 'support', 'account recovery', ...scope),
      run('compare', image, 'support', tasks, '--mock-pass', ...scope),
      run('evaluate', image, 'support', tasks, ...scope, '--mock-pass'),
    ].map((result) => {
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    });
    return [
      outputs[0].disposition,
      outputs[1].variants[1].answeredTasks,
      outputs[2].profile.metrics.answeredTasks,
    ];
  };
  const skipped = ['no_applicable_bundle', 0, 0];
  assert.deepEqual(answer(), skipped);
  assert.deepEqual(answer('--locale', 'en'), skipped);
  assert.deepEqual(answer('--locale', 'de', '--product-version', '2'), skipped);
  assert.deepEqual(answer('--locale', 'en', '--product-version', '2'), [
    'ready',
    1,
    1,
  ]);

  const noValue = run('query', image, 'support', 'account', '--locale');
  assert.equal(noValue.status, 1);
  assert.match(noValue.stderr, /--locale requires a value/);
  const misplaced = run('verify', image, '--locale', 'en');
  assert.equal(misplaced.status, 1);
  assert.match(misplaced.stderr, /Unknown option: --locale/);
});
