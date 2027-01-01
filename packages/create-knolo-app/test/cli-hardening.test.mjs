import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const binPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/index.mjs'
);

test('create-knolo-app refuses a dangling symlink destination without creating its target', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'create-knolo-symlink-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const outsideTarget = path.join(root, 'outside-target');
  const linkPath = path.join(root, 'demo-app');
  symlinkSync(outsideTarget, linkPath, 'dir');

  let failed = false;
  try {
    execFileSync(process.execPath, [binPath, 'demo-app'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    failed = true;
    assert.match(
      String(error.stderr),
      /Target directory already exists: demo-app/
    );
  }
  assert.equal(failed, true);
  assert.equal(existsSync(outsideTarget), false);
  assert.equal(lstatSync(linkPath).isSymbolicLink(), true);
});
