import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const binDir = fileURLToPath(new URL('../bin/', import.meta.url));
const binFile = path.join(binDir, 'evidence-gate.mjs');

function run(entry, args) {
  return spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8' });
}

function tempDir(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'knolo-evidence-gate-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function assertCliRuns(entry) {
  const help = run(entry, ['help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Evidence Gate CLI/);
  const missingImage = run(entry, ['check']);
  assert.equal(missingImage.status, 1);
  assert.match(missingImage.stderr, /evidence-gate: --image is required\./);
}

test('CLI runs when started from its own path', () => {
  assertCliRuns(binFile);
});

test('CLI runs when started through a linked bin directory', (t) => {
  const link = path.join(tempDir(t), 'bin');
  // A junction needs no extra privileges on Windows; POSIX ignores the type.
  symlinkSync(binDir, link, 'junction');
  assertCliRuns(path.join(link, 'evidence-gate.mjs'));
});

test('CLI runs when started through an npm-style bin symlink', (t) => {
  const link = path.join(tempDir(t), 'evidence-gate');
  try {
    symlinkSync(binFile, link, 'file');
  } catch (error) {
    if (error?.code === 'EPERM') {
      t.skip('this account cannot create file symlinks');
      return;
    }
    throw error;
  }
  assertCliRuns(link);
});
