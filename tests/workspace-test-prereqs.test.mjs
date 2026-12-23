import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const packagesDir = path.join(repoRoot, 'packages');

function loadWorkspaces() {
  const byName = new Map();
  const byDir = new Map();
  for (const dir of readdirSync(packagesDir).sort()) {
    const pkgPath = path.join(packagesDir, dir, 'package.json');
    if (!existsSync(pkgPath)) continue;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const entry = { dir, pkgPath, pkg };
    byName.set(pkg.name, entry);
    byDir.set(dir, entry);
  }
  return { byName, byDir };
}

function hasCompiledBuild(pkg) {
  const build = pkg.scripts?.build ?? '';
  return /\btsc\b/.test(build);
}

function collectTransitiveBuilds(
  entry,
  byName,
  byDir,
  scriptName,
  seen = new Set()
) {
  const key = entry.pkg.name + ':' + scriptName;
  if (seen.has(key)) return new Set();
  seen.add(key);

  const built = new Set();
  const script = entry.pkg.scripts?.[scriptName] ?? '';

  if (
    /\bnpm\s+run\s+build\b(?![^\n&|;]*(?:--workspace\b|-w\b|--prefix\b))/.test(
      script
    )
  ) {
    built.add(entry.pkg.name);
    for (const sub of collectTransitiveBuilds(
      entry,
      byName,
      byDir,
      'build',
      seen
    )) {
      built.add(sub);
    }
  }

  for (const match of script.matchAll(
    /npm\s+run\s+build\s+(?:--workspace|-w)\s+([^\s&|;]+)/g
  )) {
    const targetName = match[1].replace(/^['"]|['"]$/g, '');
    const target = byName.get(targetName);
    if (target) {
      built.add(target.pkg.name);
      for (const sub of collectTransitiveBuilds(
        target,
        byName,
        byDir,
        'build',
        seen
      )) {
        built.add(sub);
      }
    }
  }

  for (const match of script.matchAll(
    /npm\s+run\s+build\s+--prefix\s+\.\.\/([^\s&|;]+)/g
  )) {
    const targetDir = match[1].replace(/^['"]|['"]$/g, '');
    const target = byDir.get(targetDir);
    if (target) {
      built.add(target.pkg.name);
      for (const sub of collectTransitiveBuilds(
        target,
        byName,
        byDir,
        'build',
        seen
      )) {
        built.add(sub);
      }
    }
  }

  return built;
}

function testFileWorkspaceImports(dir, byDir) {
  const testDir = path.join(packagesDir, dir, 'test');
  const refs = new Set();
  if (!existsSync(testDir)) return refs;
  for (const file of readdirSync(testDir)) {
    if (!/\.(m?js|cjs|m?ts)$/.test(file)) continue;
    const text = readFileSync(path.join(testDir, file), 'utf8');
    for (const match of text.matchAll(
      /(?:\bfrom\s+|\bimport\s*\(\s*)['"](@knolo\/[a-z0-9-]+)(?:\/[^'"]*)?['"]/g
    )) {
      refs.add(match[1]);
    }
    for (const match of text.matchAll(
      /(?:\bfrom\s+|\bimport\s*\(\s*)['"]\.\.\/\.\.\/([a-z0-9-]+)\/dist\/[^'"]+['"]/g
    )) {
      const target = byDir.get(match[1]);
      if (target) refs.add(target.pkg.name);
    }
  }
  return refs;
}

test('every workspace test script transitively builds its compiled @knolo/* prerequisites (#2196)', () => {
  const { byName, byDir } = loadWorkspaces();
  const missing = [];

  for (const entry of byName.values()) {
    if (!entry.pkg.scripts?.test) continue;

    const declared = Object.keys({
      ...(entry.pkg.dependencies ?? {}),
      ...(entry.pkg.devDependencies ?? {}),
      ...(entry.pkg.peerDependencies ?? {}),
    }).filter((name) => name.startsWith('@knolo/'));

    const referenced = new Set([
      ...declared,
      ...testFileWorkspaceImports(entry.dir, byDir),
    ]);
    referenced.delete(entry.pkg.name);

    const built = collectTransitiveBuilds(entry, byName, byDir, 'test');

    for (const depName of referenced) {
      const dep = byName.get(depName);
      if (!dep || !hasCompiledBuild(dep.pkg)) continue;
      if (!built.has(depName)) {
        missing.push(
          entry.pkg.name +
            ' (packages/' +
            entry.dir +
            ') test script does not build prerequisite ' +
            depName
        );
      }
    }
  }

  assert.deepEqual(missing, []);
});
