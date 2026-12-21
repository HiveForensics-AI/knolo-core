import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const scriptPath = path.join(repoRoot, 'scripts/check-package-publication.mjs');

test('check-package-publication rejects unexpected CLI args, canonical docs/v6 leak paths, wrong name, and directories', async () => {
  // Unexpected CLI argument must fail closed instead of exiting 0.
  assert.throws(() => {
    execFileSync(process.execPath, [scriptPath, '--bogus'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  });

  const mod = await import('../scripts/check-package-publication.mjs');
  assert.equal(typeof mod.checkNpmPackage, 'function');
  assert.equal(typeof mod.hasBlockedV6FilesEntry, 'function');

  // Canonical docs/v6 leak entries must all be blocked.
  for (const leak of [
    ['dist', 'docs/v6'],
    ['dist', './docs/v6'],
    ['dist', '/docs/v6/secret.md'],
    ['dist', 'docs\\v6'],
    ['dist', 'docs'],
    ['dist', 'docs/'],
    ['dist', 'docs/*'],
    ['dist', 'docs/**'],
    ['dist', '*'],
    ['dist', '**'],
  ]) {
    assert.equal(
      mod.hasBlockedV6FilesEntry(leak),
      true,
      `expected ${JSON.stringify(leak)} to be blocked`
    );
  }
  assert.equal(mod.hasBlockedV6FilesEntry(['dist', 'bin', 'README.md']), false);
  assert.equal(mod.hasBlockedV6FilesEntry(['dist', '!docs/v6']), false);

  // Temp package checks: wrong name, string private, omitted files, directory artifact, uncovered expected file.
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-pub-check-'));
  try {
    const pkgDir = path.join(dir, 'packages', 'demo');
    mkdirSync(path.join(pkgDir, 'dist'), { recursive: true });
    writeFileSync(path.join(pkgDir, 'README.md'), '# demo\n');
    writeFileSync(path.join(pkgDir, 'dist', 'index.js'), 'export {};\n');

    const writePkg = (manifest) =>
      writeFileSync(
        path.join(pkgDir, 'package.json'),
        JSON.stringify(manifest)
      );

    // Valid manifest passes.
    writePkg({ name: '@knolo/demo', files: ['dist', 'README.md'] });
    mod.checkNpmPackage(
      { name: '@knolo/demo', directory: 'demo', expected: ['README.md', 'dist/index.js'] },
      dir
    );

    // Wrong package name fails.
    writePkg({ name: '@knolo/wrong', files: ['dist'] });
    assert.throws(() =>
      mod.checkNpmPackage(
        { name: '@knolo/demo', directory: 'demo', expected: ['README.md', 'dist/index.js'] },
        dir
      )
    );

    // Non-boolean private: "true" fails.
    writePkg({ name: '@knolo/demo', private: 'true', files: ['dist'] });
    assert.throws(() =>
      mod.checkNpmPackage(
        { name: '@knolo/demo', directory: 'demo', expected: ['README.md', 'dist/index.js'] },
        dir
      )
    );

    // Omitted files array fails.
    writePkg({ name: '@knolo/demo' });
    assert.throws(() =>
      mod.checkNpmPackage(
        { name: '@knolo/demo', directory: 'demo', expected: ['README.md', 'dist/index.js'] },
        dir
      )
    );

    // docs/v6 without trailing slash fails.
    writePkg({ name: '@knolo/demo', files: ['dist', 'docs/v6'] });
    assert.throws(() =>
      mod.checkNpmPackage(
        { name: '@knolo/demo', directory: 'demo', expected: ['README.md', 'dist/index.js'] },
        dir
      )
    );

    // Directory in place of expected file fails.
    mkdirSync(path.join(pkgDir, 'dist', 'fake.js'), { recursive: true });
    writePkg({ name: '@knolo/demo', files: ['dist'] });
    assert.throws(() =>
      mod.checkNpmPackage(
        { name: '@knolo/demo', directory: 'demo', expected: ['README.md', 'dist/fake.js'] },
        dir
      )
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
