import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkReleaseMetadata } from '../scripts/check-release-metadata.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(repoRoot, 'scripts/check-release-metadata.mjs');

function createMetadataMirror(destRoot) {
  const pkgRoot = path.join(repoRoot, 'packages');
  for (const entry of readdirSync(pkgRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const rel of [
      'package.json',
      'README.md',
      'Cargo.toml',
      'pyproject.toml',
      'server.json',
      'template/package.json',
      'src/index.ts',
      'src/knolo/__init__.py',
    ]) {
      const src = path.join(pkgRoot, entry.name, rel);
      if (!existsSync(src)) continue;
      const dst = path.join(destRoot, 'packages', entry.name, rel);
      mkdirSync(path.dirname(dst), { recursive: true });
      copyFileSync(src, dst);
    }
  }
}

test('real repository passes check-release-metadata including @knolo/evidence-gate and @knolo/code', () => {
  const summary = checkReleaseMetadata(repoRoot);
  assert.match(summary, /@knolo\/evidence-gate is 0\.1\.3/);
  assert.match(summary, /@knolo\/code is 0\.1\.3/);

  const res = spawnSync(process.execPath, [scriptPath], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /@knolo\/evidence-gate is 0\.1\.3/);
  assert.match(res.stdout, /@knolo\/code is 0\.1\.3/);
});

test('fails closed when @knolo/evidence-gate or @knolo/code manifest metadata is broken', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-rel-meta-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  createMetadataMirror(dir);

  // Baseline mirror passes.
  checkReleaseMetadata(dir);

  // Corrupt @knolo/evidence-gate version and license.
  const egPath = path.join(dir, 'packages/evidence-gate/package.json');
  const origEg = readFileSync(egPath, 'utf8');
  const badEg = JSON.parse(origEg);
  badEg.version = '9.9.9';
  writeFileSync(egPath, `${JSON.stringify(badEg, null, 2)}\n`, 'utf8');
  assert.throws(() => checkReleaseMetadata(dir), /9\.9\.9|0\.1\.3/);
  writeFileSync(egPath, origEg, 'utf8');

  // Corrupt @knolo/code publishConfig and private flag.
  const codePath = path.join(dir, 'packages/code/package.json');
  const origCode = readFileSync(codePath, 'utf8');
  const badCode = JSON.parse(origCode);
  badCode.private = true;
  writeFileSync(codePath, `${JSON.stringify(badCode, null, 2)}\n`, 'utf8');
  assert.throws(() => checkReleaseMetadata(dir));
  writeFileSync(codePath, origCode, 'utf8');

  // Adding an uncovered publishable workspace package fails closed.
  const newPkgDir = path.join(dir, 'packages/new-public-pkg');
  mkdirSync(newPkgDir, { recursive: true });
  writeFileSync(
    path.join(newPkgDir, 'package.json'),
    `${JSON.stringify({ name: '@knolo/new-public-pkg', version: '0.1.0', license: 'Apache-2.0' }, null, 2)}\n`,
    'utf8'
  );
  assert.throws(
    () => checkReleaseMetadata(dir),
    /not covered by scripts\/check-release-metadata\.mjs/
  );
});
