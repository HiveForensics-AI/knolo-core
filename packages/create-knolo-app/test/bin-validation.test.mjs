import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/index.mjs'
);

test('rejects uppercase and overlong npm project names before creating a directory', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'create-knolo-app-name-'));
  try {
    for (const badName of ['MyApp', 'demoApp', 'a'.repeat(215)]) {
      const result = spawnSync(process.execPath, [BIN_PATH, badName], {
        cwd,
        encoding: 'utf8',
      });
      assert.notEqual(
        result.status,
        0,
        `expected non-zero exit for invalid npm name ${badName.slice(0, 20)}`
      );
      assert.equal(
        existsSync(path.join(cwd, badName)),
        false,
        `must not leave directory behind for ${badName.slice(0, 20)}`
      );
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('scaffolds valid lowercase project names cleanly', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'create-knolo-app-ok-'));
  try {
    const result = spawnSync(process.execPath, [BIN_PATH, 'my_kb-app01'], {
      cwd,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(existsSync(path.join(cwd, 'my_kb-app01', '.gitignore')), true);
    assert.equal(existsSync(path.join(cwd, 'my_kb-app01', 'package.json')), true);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
