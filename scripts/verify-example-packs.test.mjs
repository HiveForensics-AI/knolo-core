import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { discoverVerifyScripts, runVerifyScripts } from './verify-example-packs.mjs';

function makeTree() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-verify-example-packs-'));
  const examples = path.join(root, 'examples');
  for (const name of ['alpha', 'beta', 'gamma', 'tool', '.scratch']) {
    mkdirSync(path.join(examples, name, 'verification'), { recursive: true });
  }
  // gamma ships a smoke, not a verify; tool ships an argument-taking verify.mjs
  // without a verification/ directory; the hidden directory is skipped.
  writeFileSync(path.join(examples, 'gamma', 'smoke.mjs'), 'process.exit(0);\n');
  rmSync(path.join(examples, 'gamma', 'verification'), { recursive: true });
  writeFileSync(path.join(examples, 'tool', 'verify.mjs'), 'process.exit(2);\n');
  rmSync(path.join(examples, 'tool', 'verification'), { recursive: true });
  writeFileSync(
    path.join(examples, '.scratch', 'verify.mjs'),
    'process.exit(0);\n'
  );
  return { root, examples };
}

test('discovery lists pack verifiers in sorted order and skips tools and hidden dirs', () => {
  const { root, examples } = makeTree();
  try {
    writeFileSync(path.join(examples, 'beta', 'verify.mjs'), '');
    writeFileSync(path.join(examples, 'alpha', 'verify.mjs'), '');
    assert.deepEqual(discoverVerifyScripts(examples), ['alpha', 'beta']);
    mkdirSync(path.join(examples, 'delta', 'verification'), { recursive: true });
    writeFileSync(path.join(examples, 'delta', 'verify.mjs'), '');
    assert.deepEqual(discoverVerifyScripts(examples), ['alpha', 'beta', 'delta']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a failing verify script is reported and the runner keeps going', () => {
  const { root, examples } = makeTree();
  try {
    for (const name of ['alpha', 'beta']) {
      writeFileSync(path.join(examples, name, 'verify.mjs'), '');
    }
    mkdirSync(path.join(examples, 'gamma', 'verification'), { recursive: true });
    writeFileSync(path.join(examples, 'gamma', 'verify.mjs'), '');
    const calls = [];
    const results = runVerifyScripts(examples, {
      spawn: (node, args) => {
        calls.push(path.basename(path.dirname(args[0])));
        return { status: args[0].includes('/beta/') ? 3 : 0 };
      },
    });
    assert.deepEqual(calls, ['alpha', 'beta', 'gamma']);
    assert.deepEqual(
      results.map((result) => [result.name, result.ok]),
      [
        ['alpha', true],
        ['beta', false],
        ['gamma', true],
      ]
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the CLI lists a tree and exits nonzero when a real verify script fails', () => {
  const { root, examples } = makeTree();
  try {
    writeFileSync(path.join(examples, 'alpha', 'verify.mjs'), 'process.exit(0);\n');
    writeFileSync(path.join(examples, 'beta', 'verify.mjs'), 'process.exit(3);\n');
    const script = path.resolve(
      path.dirname(new URL(import.meta.url).pathname),
      'verify-example-packs.mjs'
    );
    const listed = spawnSync(process.execPath, [script, '--list', examples], {
      encoding: 'utf8',
    });
    assert.equal(listed.status, 0, listed.stderr);
    assert.equal(listed.stdout, 'alpha\nbeta\n');
    const run = spawnSync(process.execPath, [script, examples], {
      encoding: 'utf8',
    });
    assert.equal(run.status, 1);
    assert.match(run.stdout, /^PASS alpha$/m);
    assert.match(run.stdout, /^FAIL beta$/m);
    assert.match(run.stderr, /1 example pack verification script\(s\) failed: beta/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
