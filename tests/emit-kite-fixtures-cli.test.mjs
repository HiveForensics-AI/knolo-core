import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(
  repoRoot,
  'packages/core-rust/tests/emit-kite-fixtures.mjs'
);
const casesPath = path.join(
  repoRoot,
  'packages/core-rust/tests/fixtures/kite-v1/cases.json'
);

test('emit-kite-fixtures rejects unknown flags and extra arguments without writing cases.json', () => {
  const beforeBytes = readFileSync(casesPath);
  for (const badArgs of [
    ['--chek'],
    ['--unknown'],
    ['--check=1'],
    ['--'],
    [''],
    ['--check', '--extra'],
    ['--check', '--check'],
    ['extra'],
  ]) {
    assert.throws(
      () =>
        execFileSync(process.execPath, [scriptPath, ...badArgs], {
          cwd: repoRoot,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
      (err) =>
        err?.status === 1 &&
        /Usage: node packages\/core-rust\/tests\/emit-kite-fixtures\.mjs \[--check\]/.test(
          String(err?.stderr ?? err?.message ?? '')
        )
    );
  }
  assert.equal(Buffer.compare(beforeBytes, readFileSync(casesPath)), 0);
});

test('emit-kite-fixtures --check succeeds', () => {
  const out = execFileSync(process.execPath, [scriptPath, '--check'], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.match(out, /KITE Rust fixtures match/);
});
