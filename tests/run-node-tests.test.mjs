import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(repoRoot, 'scripts/run-node-tests.mjs');

function runScript(args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return execFileSync(process.execPath, [scriptPath, ...args], {
    cwd: repoRoot,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

test('run-node-tests ignores subdirectories ending with .test.mjs and runs real test files', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-run-tests-'));
  try {
    mkdirSync(path.join(dir, 'nested.test.mjs'));
    const marker = path.join(dir, 'ran.txt');
    writeFileSync(
      path.join(dir, 'ok.test.mjs'),
      `import { writeFileSync } from 'node:fs';\nimport test from 'node:test';\ntest('passes', () => { writeFileSync(${JSON.stringify(marker)}, 'ok'); });\n`,
      'utf8'
    );
    runScript([dir]);
    assert.equal(existsSync(marker), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('run-node-tests rejects extra positional args and unknown flags', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-run-tests-cli-'));
  try {
    writeFileSync(
      path.join(dir, 'ok.test.mjs'),
      "import test from 'node:test';\ntest('passes', () => {});\n",
      'utf8'
    );
    assert.throws(
      () => runScript([dir, 'extra']),
      /Usage: node scripts\/run-node-tests\.mjs \[dir\]/
    );
    assert.throws(
      () => runScript(['--unknown']),
      /Usage: node scripts\/run-node-tests\.mjs \[dir\]/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
