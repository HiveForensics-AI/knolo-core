import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  resolveKnoloBin,
  verifyPackOutput,
} from '../templates/icp-knowledge-canister/scripts/build-sample-pack.mjs';

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../templates/icp-knowledge-canister/scripts/build-sample-pack.mjs'
);

test('resolveKnoloBin trims env, keeps bare command names, resolves relative paths, and rejects flags/NUL', () => {
  assert.equal(resolveKnoloBin(undefined, '/work'), 'knolo');
  assert.equal(resolveKnoloBin('   ', '/work'), 'knolo');
  assert.equal(resolveKnoloBin('  knolo  ', '/work'), 'knolo');
  assert.equal(
    resolveKnoloBin('./bin/knolo.mjs', '/work'),
    path.resolve('/work', './bin/knolo.mjs')
  );
  for (const bad of ['--evil', 'knolo\0bad', 'knolo\nevil']) {
    assert.throws(
      () => resolveKnoloBin(bad, '/work'),
      /KNOLO_BIN must be a valid command or path/
    );
  }
});

test('verifyPackOutput rejects missing paths, directories, 0-byte files, and symlinks', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-pack-out-'));
  try {
    assert.throws(
      () => verifyPackOutput(path.join(dir, 'missing.knolo')),
      /Expected non-empty pack file/
    );

    const asDir = path.join(dir, 'dir.knolo');
    mkdirSync(asDir);
    assert.throws(
      () => verifyPackOutput(asDir),
      /Expected non-empty pack file/
    );

    const emptyFile = path.join(dir, 'empty.knolo');
    writeFileSync(emptyFile, '', 'utf8');
    assert.throws(
      () => verifyPackOutput(emptyFile),
      /Expected non-empty pack file/
    );

    const goodFile = path.join(dir, 'good.knolo');
    writeFileSync(goodFile, 'KNOLO', 'utf8');
    verifyPackOutput(goodFile);

    const linkPath = path.join(dir, 'link.knolo');
    let symlinkCreated = false;
    try {
      symlinkSync(goodFile, linkPath);
      symlinkCreated = true;
    } catch {
      // Unprivileged Windows environments may disallow symlinks.
    }
    if (symlinkCreated) {
      assert.throws(() => verifyPackOutput(linkPath), /must not be a symlink/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build-sample-pack CLI handles --help and rejects unknown arguments', () => {
  const helpRes = spawnSync(process.execPath, [SCRIPT, '--help'], {
    encoding: 'utf8',
  });
  assert.equal(helpRes.status, 0, helpRes.stderr);
  assert.match(helpRes.stdout, /Usage:/);

  const badRes = spawnSync(process.execPath, [SCRIPT, '--unknown'], {
    encoding: 'utf8',
  });
  assert.notEqual(badRes.status, 0);
  assert.match(badRes.stderr, /Usage:/);
});
