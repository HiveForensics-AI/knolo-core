import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

function run(args, cwd) {
  const res = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('semantic:inspect names the sidecar file it cannot read', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-semantic-inspect-'));

  // A sidecar file that is missing.
  const res = run(
    ['semantic:inspect', '--sidecar', 'missing-sidecar.json'],
    dir
  );
  assert.equal(res.status, 1);
  assert.match(
    res.stderr,
    /SEMANTIC_SIDECAR: missing-sidecar\.json is not a readable sidecar file \(ENOENT\)/
  );

  // A directory given where the sidecar file is expected.
  const sidecarDir = path.join(dir, 'sidecar-dir');
  mkdirSync(sidecarDir);
  const resDir = run(
    ['semantic:inspect', '--sidecar', sidecarDir],
    dir
  );
  assert.equal(resDir.status, 1);
  assert.match(
    resDir.stderr,
    /SEMANTIC_SIDECAR: .*sidecar-dir is not a readable sidecar file \(EISDIR\)/
  );

  // A plain file in the parent position of the sidecar path.
  const fileParent = path.join(dir, 'file-parent');
  writeFileSync(fileParent, 'not a directory');
  const resParent = run(
    ['semantic:inspect', '--sidecar', path.join(fileParent, 'sidecar.json')],
    dir
  );
  assert.equal(resParent.status, 1);
  assert.match(
    resParent.stderr,
    /SEMANTIC_SIDECAR: .*file-parent.*sidecar\.json is not a readable sidecar file \(ENOTDIR\)/
  );
});
