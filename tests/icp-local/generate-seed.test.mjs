import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  npmCommand,
  npmExecOptions,
  verifyGeneratedPack,
} from './generate-seed.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'generate-seed.mjs');

test('npmCommand and npmExecOptions work cleanly on Windows without EINVAL and on POSIX without shell', () => {
  assert.equal(npmCommand('win32'), 'npm.cmd');
  assert.equal(npmCommand('linux'), 'npm');
  assert.equal(npmCommand('darwin'), 'npm');

  assert.deepEqual(npmExecOptions('/repo', 'win32'), {
    cwd: '/repo',
    stdio: 'inherit',
    shell: true,
  });
  assert.deepEqual(npmExecOptions('/repo', 'linux'), {
    cwd: '/repo',
    stdio: 'inherit',
    shell: false,
  });

  // Live probe on current platform confirms no EINVAL on Windows Node 20.12+/22.
  const version = execFileSync(npmCommand(), ['--version'], {
    ...npmExecOptions(HERE),
    stdio: 'pipe',
    encoding: 'utf8',
  }).trim();
  assert.match(version, /^\d+\.\d+/);
});

test('verifyGeneratedPack rejects missing paths, directories, 0-byte files, and symlinks', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-gen-seed-'));
  try {
    assert.throws(
      () => verifyGeneratedPack(path.join(dir, 'missing.knolo')),
      /Expected non-empty pack file/
    );

    const dirPath = path.join(dir, 'dir.knolo');
    mkdirSync(dirPath);
    assert.throws(
      () => verifyGeneratedPack(dirPath),
      /Expected non-empty pack file/
    );

    const emptyPath = path.join(dir, 'empty.knolo');
    writeFileSync(emptyPath, '', 'utf8');
    assert.throws(
      () => verifyGeneratedPack(emptyPath),
      /Expected non-empty pack file/
    );

    const validPath = path.join(dir, 'valid.knolo');
    writeFileSync(validPath, 'KNOLO', 'utf8');
    verifyGeneratedPack(validPath);

    const linkPath = path.join(dir, 'link.knolo');
    let symlinkCreated = false;
    try {
      symlinkSync(validPath, linkPath);
      symlinkCreated = true;
    } catch {
      // Unprivileged Windows environments may disallow symlinks.
    }
    if (symlinkCreated) {
      assert.throws(
        () => verifyGeneratedPack(linkPath),
        /must not be a symlink/
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('generate-seed CLI handles --help and rejects unknown args without wiping .data', () => {
  const dataDir = path.join(HERE, '.data');
  const existed = existsSync(dataDir);
  const sentinel = path.join(dataDir, '.test-sentinel');
  if (!existed) mkdirSync(dataDir, { recursive: true });
  writeFileSync(sentinel, 'keep', 'utf8');
  try {
    const helpRes = spawnSync(process.execPath, [SCRIPT, '--help'], {
      encoding: 'utf8',
    });
    assert.equal(helpRes.status, 0, helpRes.stderr);
    assert.match(helpRes.stdout, /Usage:/);
    assert.equal(readFileSync(sentinel, 'utf8'), 'keep');

    const badRes = spawnSync(process.execPath, [SCRIPT, '--unknown'], {
      encoding: 'utf8',
    });
    assert.notEqual(badRes.status, 0);
    assert.match(badRes.stderr, /Usage:/);
    assert.equal(readFileSync(sentinel, 'utf8'), 'keep');
  } finally {
    rmSync(sentinel, { force: true });
    if (!existed) rmSync(dataDir, { recursive: true, force: true });
  }
});
