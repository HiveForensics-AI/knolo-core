import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildPack } from '../../core/dist/index.js';

const cliPath = path.resolve(process.cwd(), 'bin/knolo.mjs');

function run(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' });
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

test('cortex help says verification is not a truth verdict', () => {
  const help = run(['cortex', '--help'], process.cwd());
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /does not mean the answer is true/);
  assert.match(help.stdout, /does not mean a claim is proven/);
  assert.doesNotMatch(help.stdout, /Claim proven/);
});

test('cortex find, explain, verify, and refuse a tampered trace', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-cortex-'));
  try {
    const bytes = await buildPack([
      { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
      { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
    ]);
    const image = path.join(dir, 'knowledge.knolo');
    writeFileSync(image, bytes);
    const found = run(['cortex', 'find', image, '--question', 'valve inspection', '--out', 'candidates.json'], dir);
    assert.equal(found.status, 0, found.stderr);
    assert.match(found.stdout, /^ANSWERED sha256-/);
    const trace = JSON.parse(readFileSync(path.join(dir, 'candidates.json'), 'utf8'));
    assert.equal(trace.format, 'knolo-cortex-trace-1');
    assert.equal(trace.answer.text, '');
    const explained = run(['cortex', 'explain', 'candidates.json'], dir);
    assert.equal(explained.status, 0, explained.stderr);
    assert.match(explained.stdout, /valve inspection/);
    const verified = run(['cortex', 'verify', '--image', image, '--answer', 'candidates.json'], dir);
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /^ok sha256-/);
    trace.answer.gaps.push({ subquestion: trace.question, reason: 'tampered' });
    writeFileSync(path.join(dir, 'tampered.json'), `${JSON.stringify(trace, null, 2)}\n`);
    const bad = run(['cortex', 'verify', '--image', image, '--answer', 'tampered.json'], dir);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /CORTEX_ROOT_MISMATCH/);
    const again = run(['cortex', 'find', image, '--question', 'valve inspection', '--out', 'candidates.json'], dir);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /Refusing to overwrite/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cortex runs from a global install where @knolo/core is nested under the CLI', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-cortex-global-'));
  try {
    // npm install -g keeps dependencies inside the package folder, so there
    // is no @knolo/core next to @knolo/cli.
    const cliRoot = path.join(dir, 'lib/node_modules/@knolo/cli');
    cpSync(path.resolve(process.cwd(), 'bin'), path.join(cliRoot, 'bin'), { recursive: true });
    cpSync(path.resolve(process.cwd(), 'package.json'), path.join(cliRoot, 'package.json'));
    mkdirSync(path.join(cliRoot, 'node_modules/@knolo'), { recursive: true });
    symlinkSync(path.resolve(process.cwd(), '../core'), path.join(cliRoot, 'node_modules/@knolo/core'), 'junction');
    const bytes = await buildPack([
      { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
      { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
    ]);
    const image = path.join(dir, 'knowledge.knolo');
    writeFileSync(image, bytes);
    const result = spawnSync(
      process.execPath,
      [path.join(cliRoot, 'bin/knolo.mjs'), 'cortex', 'find', image, '--question', 'valve inspection', '--out', 'candidates.json'],
      { cwd: dir, encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^ANSWERED sha256-/);
    const verified = spawnSync(
      process.execPath,
      [path.join(cliRoot, 'bin/knolo.mjs'), 'cortex', 'verify', '--image', image, '--answer', 'candidates.json'],
      { cwd: dir, encoding: 'utf8' }
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /^ok sha256-/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cortex rejects value flags with a missing value instead of reading the next flag', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-cortex-flags-'));
  try {
    const bytes = await buildPack([{ id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' }]);
    const image = path.join(dir, 'knowledge.knolo');
    writeFileSync(image, bytes);
    const found = run(['cortex', 'find', image, '--question', 'valve inspection', '--out', 'candidates.json'], dir);
    assert.equal(found.status, 0, found.stderr);

    const base = {
      find: ['cortex', 'find', image, '--question', 'valve inspection'],
      ask: ['cortex', 'ask', image, '--question', 'valve inspection'],
      verify: ['cortex', 'verify', '--image', image, '--answer', 'candidates.json'],
    };
    const cases = [
      ['find', '--question'],
      ['find', '--top-k'],
      ['find', '--policy'],
      ['find', '--out'],
      ['ask', '--graph'],
      ['ask', '--plan'],
      ['ask', '--mode'],
      ['ask', '--created-at'],
      ['verify', '--image'],
      ['verify', '--answer'],
      ['verify', '--graph'],
      ['verify', '--question'],
    ];
    for (const [sub, flag] of cases) {
      for (const tail of [[], [''], ['--out', 'swallowed.json']]) {
        const result = run([...base[sub], flag, ...tail], dir);
        const label = `${sub} ${flag} ${JSON.stringify(tail)}`;
        assert.equal(result.status, 1, label);
        assert.match(result.stderr, new RegExp(`^knolo: Missing value for ${flag}\\.\\n`), label);
        assert.equal(result.stdout, '', label);
      }
    }
    for (const name of ['swallowed.json', '--out', '--answer', '--image']) {
      assert.equal(existsSync(path.join(dir, name)), false, name);
    }

    const explained = run(['cortex', 'explain', '--answer'], dir);
    assert.equal(explained.status, 1);
    assert.match(explained.stderr, /^knolo: Missing value for --answer\./);

    const negative = run([...base.find, '--top-k', '-1'], dir);
    assert.equal(negative.status, 1);
    assert.match(negative.stderr, /--top-k must be a positive integer/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
