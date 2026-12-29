import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  checkNpmPackage,
  hasForbiddenV6Files,
} from '../../../scripts/check-package-publication.mjs';

test('hasForbiddenV6Files catches normalized and parent docs/v6 paths', () => {
  for (const badEntry of [
    'docs/v6/',
    'docs/v6',
    './docs/v6/plan.md',
    '/docs/v6/plan.md',
    'docs\\v6\\plan.md',
    'docs',
    'docs/',
    './docs/',
  ]) {
    assert.equal(
      hasForbiddenV6Files([badEntry]),
      true,
      `expected ${badEntry} to be rejected`
    );
  }
  assert.equal(
    hasForbiddenV6Files(['dist', 'README.md', 'docs/v5/guide.md']),
    false
  );
});

test('checkNpmPackage verifies manifest name, string private flag, and normalized V6 files', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-pub-check-'));
  try {
    const pkgDir = path.join(dir, 'packages', 'demo');
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(path.join(pkgDir, 'README.md'), '# demo\n', 'utf8');

    // Wrong manifest.name must fail
    writeFileSync(
      path.join(pkgDir, 'package.json'),
      JSON.stringify({ name: '@knolo/other', files: ['README.md'] }),
      'utf8'
    );
    assert.throws(
      () =>
        checkNpmPackage(
          { name: '@knolo/demo', directory: 'demo', expected: ['README.md'] },
          dir
        ),
      /manifest name/i
    );

    // String private: "true" must fail
    writeFileSync(
      path.join(pkgDir, 'package.json'),
      JSON.stringify({
        name: '@knolo/demo',
        private: 'true',
        files: ['README.md'],
      }),
      'utf8'
    );
    assert.throws(
      () =>
        checkNpmPackage(
          { name: '@knolo/demo', directory: 'demo', expected: ['README.md'] },
          dir
        ),
      /publishable/i
    );

    // Normalized ./docs/v6 entry must fail
    writeFileSync(
      path.join(pkgDir, 'package.json'),
      JSON.stringify({
        name: '@knolo/demo',
        files: ['README.md', './docs/v6/internal.md'],
      }),
      'utf8'
    );
    assert.throws(
      () =>
        checkNpmPackage(
          { name: '@knolo/demo', directory: 'demo', expected: ['README.md'] },
          dir
        ),
      /V6 materials/i
    );

    // Valid manifest passes
    writeFileSync(
      path.join(pkgDir, 'package.json'),
      JSON.stringify({ name: '@knolo/demo', files: ['README.md'] }),
      'utf8'
    );
    checkNpmPackage(
      { name: '@knolo/demo', directory: 'demo', expected: ['README.md'] },
      dir
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hasForbiddenV6Files fails closed on revoked Proxy and handles sparse arrays cleanly', () => {
  const { proxy: revoked, revoke } = Proxy.revocable([], {});
  revoke();
  assert.equal(hasForbiddenV6Files(revoked), true);

  const sparse = [];
  sparse[5_000_000] = './docs/v6/secret.md';
  assert.equal(hasForbiddenV6Files(sparse), true);

  const safeSparse = [];
  safeSparse[5_000_000] = 'dist/index.js';
  assert.equal(hasForbiddenV6Files(safeSparse), false);
});

test('checkNpmPackage rejects invalid UTF-8 in package.json', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-pub-utf8-'));
  try {
    const pkgDir = path.join(dir, 'packages', 'demo');
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(path.join(pkgDir, 'README.md'), '# demo\n', 'utf8');
    writeFileSync(
      path.join(pkgDir, 'package.json'),
      Buffer.from([0x7b, 0xff, 0xfe, 0x7d])
    );
    assert.throws(
      () =>
        checkNpmPackage(
          { name: '@knolo/demo', directory: 'demo', expected: ['README.md'] },
          dir
        ),
      TypeError
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
