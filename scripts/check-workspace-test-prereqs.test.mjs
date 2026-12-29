import assert from 'node:assert/strict';
import {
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
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const defaultRepoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

const LOCAL_BUILD_CALL =
  /\bnpm\s+run\s+build\b(?!\s+(?:--workspace(?:=|\s)|--prefix\s|-w\s))/g;
const TEST_EXEC_MARKER =
  /\b(?:node\s+--test|run-node-tests\.mjs|vitest|jest|mocha)\b/;

function readPkg(rootDir, dirName) {
  const pkgPath = path.join(rootDir, 'packages', dirName, 'package.json');
  if (!existsSync(pkgPath)) return null;
  return JSON.parse(readFileSync(pkgPath, 'utf8'));
}

function collectTestFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...collectTestFiles(full));
    } else if (entry.isFile() && /\.(m?js|ts|mts)$/.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}

function effectiveTestCommand(pkg) {
  const pretest = pkg.scripts?.pretest ?? '';
  const testScript = pkg.scripts?.test ?? '';
  const buildScript = pkg.scripts?.build ?? '';
  const raw = pretest ? `${pretest} && ${testScript}` : testScript;
  // Expand pkg.scripts.build ONLY where pretest/test actually invokes local `npm run build`.
  return raw.replace(LOCAL_BUILD_CALL, () => buildScript);
}

function directWorkspaceBuildIndex(command, workspaceName, dirName) {
  const patterns = [
    `--workspace ${workspaceName}`,
    `--workspace=${workspaceName}`,
    `-w ${workspaceName}`,
    `--prefix ../${dirName}`,
  ];
  let earliest = -1;
  for (const pat of patterns) {
    const idx = command.indexOf(pat);
    if (idx >= 0 && (earliest < 0 || idx < earliest)) {
      earliest = idx;
    }
  }
  return earliest;
}

function buildsWorkspaceBeforeTests(
  command,
  workspaceName,
  dirName,
  byName,
  visited = new Set()
) {
  const testExecMatch = command.match(TEST_EXEC_MARKER);
  const preTestSlice = testExecMatch
    ? command.slice(0, testExecMatch.index)
    : command;

  if (directWorkspaceBuildIndex(preTestSlice, workspaceName, dirName) >= 0) {
    return true;
  }

  // Allow transitive workspace builds (e.g., building @knolo/mcp runs @knolo/mcp's build,
  // which itself builds @knolo/tools before tests execute).
  for (const [candidateName, candidateInfo] of byName.entries()) {
    if (candidateName === workspaceName || visited.has(candidateName)) continue;
    if (
      directWorkspaceBuildIndex(
        preTestSlice,
        candidateName,
        candidateInfo.dirName
      ) >= 0
    ) {
      const nextVisited = new Set(visited);
      nextVisited.add(candidateName);
      const candidateBuild = candidateInfo.pkg.scripts?.build ?? '';
      if (
        buildsWorkspaceBeforeTests(
          candidateBuild,
          workspaceName,
          dirName,
          byName,
          nextVisited
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

function hasCompileBuildStep(pkg) {
  const buildScript = pkg?.scripts?.build ?? '';
  if (!buildScript.trim()) return false;
  if (/^\s*node\s+-e\b/.test(buildScript)) return false;
  return true;
}

export function checkWorkspaceTestPrereqs(rootDir = defaultRepoRoot) {
  const packagesDir = path.join(rootDir, 'packages');
  const allPackages = readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      dirName: entry.name,
      pkg: readPkg(rootDir, entry.name),
    }))
    .filter(({ pkg }) => pkg && typeof pkg.name === 'string');

  const byName = new Map(
    allPackages.map(({ dirName, pkg }) => [pkg.name, { dirName, pkg }])
  );
  const compiledWorkspaces = new Map(
    allPackages
      .filter(({ pkg }) => hasCompileBuildStep(pkg))
      .map(({ dirName, pkg }) => [pkg.name, { dirName, pkg }])
  );

  for (const { dirName, pkg } of allPackages) {
    if (!pkg.scripts?.test) continue;
    if (pkg.name === '@knolo/core') continue;

    const effectiveCmd = effectiveTestCommand(pkg);
    const deps = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
    };

    for (const depName of Object.keys(deps)) {
      if (depName === pkg.name) continue;
      const upstream = compiledWorkspaces.get(depName);
      if (!upstream) continue;
      assert.ok(
        buildsWorkspaceBeforeTests(
          effectiveCmd,
          depName,
          upstream.dirName,
          byName
        ),
        `${pkg.name} (packages/${dirName}) depends on ${depName} but its test command does not build ${depName} before running tests`
      );
    }

    // Recursively inspect test files for direct workspace imports not listed in dependencies.
    const testDir = path.join(rootDir, 'packages', dirName, 'test');
    if (existsSync(testDir)) {
      const files = collectTestFiles(testDir);
      const content = files.map((f) => readFileSync(f, 'utf8')).join('\n');
      if (
        content.includes('@knolo/core') &&
        compiledWorkspaces.has('@knolo/core')
      ) {
        assert.ok(
          buildsWorkspaceBeforeTests(
            effectiveCmd,
            '@knolo/core',
            'core',
            byName
          ),
          `${pkg.name} tests import @knolo/core without building it before running tests`
        );
      }
      for (const [wsName, wsInfo] of compiledWorkspaces.entries()) {
        if (wsInfo.dirName === dirName) continue;
        if (content.includes(`/${wsInfo.dirName}/dist/`)) {
          assert.ok(
            buildsWorkspaceBeforeTests(
              effectiveCmd,
              wsName,
              wsInfo.dirName,
              byName
            ),
            `${pkg.name} tests import packages/${wsInfo.dirName}/dist without building ${wsName} before running tests`
          );
        }
      }
    }
  }
}

test('workspace test scripts build upstream @knolo/* prerequisites before testing', () => {
  checkWorkspaceTestPrereqs(defaultRepoRoot);
});

test('fails when test script omits npm run build even if build script builds @knolo/core', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-prereqs-nobuild-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  mkdirSync(path.join(dir, 'packages/core'), { recursive: true });
  writeFileSync(
    path.join(dir, 'packages/core/package.json'),
    JSON.stringify({
      name: '@knolo/core',
      scripts: { build: 'tsc -p tsconfig.json', test: 'npm run build' },
    })
  );
  mkdirSync(path.join(dir, 'packages/consumer'), { recursive: true });
  writeFileSync(
    path.join(dir, 'packages/consumer/package.json'),
    JSON.stringify({
      name: '@knolo/consumer',
      dependencies: { '@knolo/core': '^6.0.0' },
      scripts: {
        build: 'npm run build --workspace @knolo/core && tsc -p tsconfig.json',
        test: 'tsc -p tsconfig.json && node --test test/*.test.mjs',
      },
    })
  );

  assert.throws(
    () => checkWorkspaceTestPrereqs(dir),
    /does not build @knolo\/core before running tests/
  );
});

test('fails when prerequisite build runs after node --test or omits compiled @knolo/evidence-gate or nested test imports', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-prereqs-order-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  mkdirSync(path.join(dir, 'packages/core'), { recursive: true });
  writeFileSync(
    path.join(dir, 'packages/core/package.json'),
    JSON.stringify({
      name: '@knolo/core',
      scripts: { build: 'tsc -p tsconfig.json' },
    })
  );
  mkdirSync(path.join(dir, 'packages/evidence-gate'), { recursive: true });
  writeFileSync(
    path.join(dir, 'packages/evidence-gate/package.json'),
    JSON.stringify({
      name: '@knolo/evidence-gate',
      scripts: { build: 'tsc -p tsconfig.json' },
    })
  );

  // 1. Build-after-test ordering must fail.
  mkdirSync(path.join(dir, 'packages/late-build'), { recursive: true });
  writeFileSync(
    path.join(dir, 'packages/late-build/package.json'),
    JSON.stringify({
      name: '@knolo/late-build',
      dependencies: { '@knolo/core': '^6.0.0' },
      scripts: {
        test: 'node --test test/a.test.mjs && npm run build --workspace @knolo/core',
      },
    })
  );
  assert.throws(
    () => checkWorkspaceTestPrereqs(dir),
    /does not build @knolo\/core before running tests/
  );
  rmSync(path.join(dir, 'packages/late-build'), {
    recursive: true,
    force: true,
  });

  // 2. Missing @knolo/evidence-gate build must fail.
  mkdirSync(path.join(dir, 'packages/eg-consumer'), { recursive: true });
  writeFileSync(
    path.join(dir, 'packages/eg-consumer/package.json'),
    JSON.stringify({
      name: '@knolo/eg-consumer',
      dependencies: { '@knolo/evidence-gate': '^0.1.0' },
      scripts: {
        test: 'npm run build --workspace @knolo/core && node --test test/a.test.mjs',
      },
    })
  );
  assert.throws(
    () => checkWorkspaceTestPrereqs(dir),
    /does not build @knolo\/evidence-gate before running tests/
  );
  rmSync(path.join(dir, 'packages/eg-consumer'), {
    recursive: true,
    force: true,
  });

  // 3. Nested test subdirectory importing @knolo/core without building it must fail.
  mkdirSync(path.join(dir, 'packages/nested/test/sub'), { recursive: true });
  writeFileSync(
    path.join(dir, 'packages/nested/package.json'),
    JSON.stringify({
      name: '@knolo/nested',
      scripts: { test: 'node --test test/sub/deep.test.mjs' },
    })
  );
  writeFileSync(
    path.join(dir, 'packages/nested/test/sub/deep.test.mjs'),
    "import { buildPack } from '@knolo/core';\n"
  );
  assert.throws(
    () => checkWorkspaceTestPrereqs(dir),
    /tests import @knolo\/core without building it before running tests/
  );
});
