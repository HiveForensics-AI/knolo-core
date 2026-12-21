import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

function readPkg(dirName) {
  const pkgPath = path.join(repoRoot, 'packages', dirName, 'package.json');
  if (!existsSync(pkgPath)) return null;
  return JSON.parse(readFileSync(pkgPath, 'utf8'));
}

function combinedCommand(pkg) {
  const build = pkg.scripts?.build ?? '';
  const testScript = pkg.scripts?.test ?? '';
  return `${build}\n${testScript}`;
}

function buildsWorkspace(command, workspaceName, dirName) {
  return (
    command.includes(`--workspace ${workspaceName}`) ||
    command.includes(`--workspace=${workspaceName}`) ||
    command.includes(`-w ${workspaceName}`) ||
    command.includes(`--prefix ../${dirName}`)
  );
}

test('workspace test scripts build upstream @knolo/* prerequisites before testing', () => {
  const packagesDir = path.join(repoRoot, 'packages');
  const workspacePackages = readdirSync(packagesDir)
    .map((dirName) => ({ dirName, pkg: readPkg(dirName) }))
    .filter(({ pkg }) => pkg && pkg.scripts?.test);

  const byName = new Map(
    workspacePackages.map(({ dirName, pkg }) => [pkg.name, { dirName, pkg }])
  );

  for (const { dirName, pkg } of workspacePackages) {
    if (pkg.name === '@knolo/core') continue;

    const testScript = pkg.scripts.test;
    const cmd = combinedCommand(pkg);
    const deps = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
    };

    if (deps['@knolo/core']) {
      assert.ok(
        buildsWorkspace(cmd, '@knolo/core', 'core'),
        `${pkg.name} (packages/${dirName}) depends on @knolo/core but does not build it in build/test`
      );
      if (testScript.includes('npm run build')) {
        assert.ok(
          buildsWorkspace(cmd, '@knolo/core', 'core'),
          `${pkg.name} runs npm run build in test without building @knolo/core`
        );
      }
    }

    if (deps['@knolo/tools']) {
      assert.ok(
        buildsWorkspace(cmd, '@knolo/tools', 'knolo-tools') ||
          buildsWorkspace(cmd, '@knolo/mcp', 'mcp'),
        `${pkg.name} (packages/${dirName}) depends on @knolo/tools but does not build it`
      );
    }

    if (deps['@knolo/mcp']) {
      assert.ok(
        buildsWorkspace(cmd, '@knolo/mcp', 'mcp'),
        `${pkg.name} (packages/${dirName}) depends on @knolo/mcp but does not build it`
      );
    }

    if (deps['@knolo/exchange']) {
      assert.ok(
        buildsWorkspace(cmd, '@knolo/exchange', 'exchange'),
        `${pkg.name} (packages/${dirName}) depends on @knolo/exchange but does not build it`
      );
    }

    // Also inspect direct test file imports from @knolo/core when not listed in dependencies
    const testDir = path.join(repoRoot, 'packages', dirName, 'test');
    if (existsSync(testDir)) {
      const files = readdirSync(testDir).filter((f) =>
        /\.(m?js|ts|mts)$/.test(f)
      );
      const content = files
        .map((f) => readFileSync(path.join(testDir, f), 'utf8'))
        .join('\n');
      if (content.includes('@knolo/core') && byName.has('@knolo/core')) {
        assert.ok(
          buildsWorkspace(cmd, '@knolo/core', 'core'),
          `${pkg.name} tests import @knolo/core without building it in build/test`
        );
      }
      if (
        dirName !== 'box' &&
        content.includes('/box/dist/') &&
        byName.has('@knolo/box')
      ) {
        assert.ok(
          buildsWorkspace(cmd, '@knolo/box', 'box'),
          `${pkg.name} tests import packages/box/dist without building @knolo/box in build/test`
        );
      }
    }
  }
});
