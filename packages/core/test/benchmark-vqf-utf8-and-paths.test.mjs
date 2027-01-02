import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  compareCodePoints,
  configuration,
  readJsonFileFatal,
  readUtf8FileFatal,
  repositoryFiles,
  validateOutputPath,
  validatePath,
} from '../scripts/benchmark-vqf.mjs';

test('W6-BUG-07: readUtf8FileFatal and readJsonFileFatal reject invalid UTF-8 bytes instead of substituting U+FFFD', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-vqf-utf8-'));
  try {
    const validJson = path.join(dir, 'valid.json');
    writeFileSync(validJson, '{"ok":true,"label":"cafe"}\n', 'utf8');
    assert.deepEqual(readJsonFileFatal(validJson, 'baseline'), {
      ok: true,
      label: 'cafe',
    });

    // Invalid UTF-8 bytes inside a JSON string: readFileSync(..., 'utf8') would
    // silently replace 0xFF 0xFE with U+FFFD and let JSON.parse succeed.
    const badUtf8Json = path.join(dir, 'bad-utf8.json');
    writeFileSync(
      badUtf8Json,
      Buffer.concat([
        Buffer.from('{"label":"', 'ascii'),
        Buffer.from([0xff, 0xfe]),
        Buffer.from('"}', 'ascii'),
      ])
    );
    assert.throws(
      () => readJsonFileFatal(badUtf8Json, 'compare baseline'),
      /Invalid UTF-8/
    );
    assert.throws(
      () => readUtf8FileFatal(badUtf8Json, 'source'),
      /Invalid UTF-8/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('W6-BUG-07: rejects NUL bytes, directories, existing targets, and symlinks on paths', () => {
  assert.throws(() => validatePath('report\0.json', 'output'), /NUL/);
  assert.throws(() => validatePath('   ', 'output'), /Invalid output path/);
  assert.throws(() => configuration(['--output', 'bad\0.json']), /NUL/);
  assert.throws(() => configuration(['--compare', 'baseline\0.json']), /NUL/);

  // Revoked Proxy args must fail closed instead of leaking raw Proxy TypeError.
  const { proxy: revokedArgs, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => configuration(revokedArgs), /Invalid arguments/);

  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-vqf-paths-'));
  try {
    const subDir = path.join(dir, 'subdir');
    mkdirSync(subDir);
    assert.throws(
      () => readUtf8FileFatal(subDir, 'compare baseline'),
      /regular file/
    );

    const existingFile = path.join(dir, 'existing.json');
    writeFileSync(existingFile, '{}', 'utf8');
    assert.throws(
      () => validateOutputPath(existingFile, 'output'),
      /Refusing existing/
    );

    const freshOut = path.join(dir, 'fresh-out.json');
    assert.equal(
      validateOutputPath(freshOut, 'output'),
      path.resolve(freshOut)
    );

    // Symlink rejection (when OS allows creating symlinks).
    const linkPath = path.join(dir, 'link.json');
    let symlinkCreated = false;
    try {
      symlinkSync(existingFile, linkPath);
      symlinkCreated = true;
    } catch {
      // Unprivileged Windows environments may disallow file symlinks.
    }
    if (symlinkCreated) {
      assert.throws(
        () => readUtf8FileFatal(linkPath, 'compare baseline'),
        /symlink/
      );
      assert.throws(
        () => validateOutputPath(linkPath, 'output'),
        /Refusing existing/
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('W6-BUG-07: deterministic code-point comparator sorts repositoryFiles reproducibly', () => {
  const sample = ['b', 'A', 'a', 'B', 'spec/KIP-0002.md', 'README.md'];
  const sorted = [...sample].sort(compareCodePoints);
  assert.deepEqual(sorted, [
    'A',
    'B',
    'README.md',
    'a',
    'b',
    'spec/KIP-0002.md',
  ]);
  const expectedRepo = [...repositoryFiles].sort(compareCodePoints);
  assert.deepEqual(repositoryFiles, expectedRepo);
  assert.equal(compareCodePoints('same', 'same'), 0);
});

test('W6-BUG-07: CLI --help succeeds and invalid path options fail closed', async () => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const scriptFile = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../scripts/benchmark-vqf.mjs'
  );
  const helpOut = execFileSync(process.execPath, [scriptFile, '--help'], {
    encoding: 'utf8',
  });
  assert.match(helpOut, /benchmark-vqf\.mjs/);

  assert.throws(
    () =>
      execFileSync(process.execPath, [scriptFile, '--output', '   '], {
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    /Invalid output path/
  );
});
