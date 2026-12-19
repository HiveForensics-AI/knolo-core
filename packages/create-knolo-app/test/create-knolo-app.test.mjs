import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const npmCache = mkdtempSync(path.join(tmpdir(), 'knolo-npm-cache-'));

function npmOptions(options = {}) {
  return {
    ...options,
    env: {
      ...process.env,
      npm_config_cache: npmCache,
    },
  };
}

// Windows exposes npm as a `.cmd` shim, and Node refuses to spawn a `.cmd`
// without a shell. A shell would re-split the tarball paths this test passes,
// so prefer the npm entry point npm reports while a test runs, and fall back to
// the shim elsewhere.
function runNpm(args, options = {}) {
  const execPath = process.env.npm_execpath;
  if (execPath && /npm-cli\.js$/i.test(execPath)) {
    return execFileSync(process.execPath, [execPath, ...args], npmOptions(options));
  }
  return execFileSync('npm', args, {
    shell: process.platform === 'win32',
    ...npmOptions(options),
  });
}

const canSpawnNpm = process.env.CODEX_SANDBOX_NETWORK_DISABLED
  ? false
  : (() => {
      try {
        runNpm(['--version'], { stdio: 'ignore' });
        return true;
      } catch {
        return false;
      }
    })();

function npmPack(workdir, destination) {
  let out;
  try {
    out = runNpm(['pack', '--json', '--pack-destination', destination], {
      cwd: workdir,
      encoding: 'utf8',
    });
  } catch (error) {
    process.stderr.write(
      error.stderr?.toString() || `${error.stack || error}\n`
    );
    throw error;
  }
  // npm 12 keys pack results by package name; earlier releases emit an array.
  const parsed = JSON.parse(out);
  const results = Array.isArray(parsed) ? parsed : Object.values(parsed);
  assert.equal(results.length, 1, 'expected exactly one packed package');
  const [result] = results;
  return path.join(destination, result.filename);
}

test(
  'scaffolded app installs and builds with publish-style tarball dependencies',
  { skip: !canSpawnNpm && 'npm subprocesses are unavailable in this sandbox' },
  () => {
    const cwd = mkdtempSync(path.join(tmpdir(), 'create-knolo-app-'));
    const packDir = mkdtempSync(path.join(tmpdir(), 'knolo-pack-'));

    const coreDir = path.resolve(process.cwd(), '../core');
    const exchangeDir = path.resolve(process.cwd(), '../exchange');
    runNpm(['run', 'build', '--prefix', coreDir], { stdio: 'inherit' });
    runNpm(['run', 'build', '--prefix', exchangeDir], { stdio: 'inherit' });
    const coreTarball = npmPack(coreDir, packDir);
    const exchangeTarball = npmPack(exchangeDir, packDir);
    const cliTarball = npmPack(path.resolve(process.cwd(), '../cli'), packDir);
    const createAppTarball = npmPack(process.cwd(), packDir);

    const launcherDir = mkdtempSync(
      path.join(tmpdir(), 'create-knolo-launcher-')
    );
    writeFileSync(
      path.join(launcherDir, 'package.json'),
      `${JSON.stringify({ name: 'launcher', private: true, type: 'module' }, null, 2)}\n`,
      'utf8'
    );
    runNpm(
      [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        createAppTarball,
      ],
      {
        cwd: launcherDir,
        stdio: 'inherit',
      }
    );

    execFileSync(
      process.execPath,
      [
        path.join(launcherDir, 'node_modules/create-knolo-app/bin/index.mjs'),
        'my-kb-chat',
      ],
      {
        cwd,
        stdio: 'inherit',
      }
    );

    const target = path.join(cwd, 'my-kb-chat');
    const ignore = readFileSync(path.join(target, '.gitignore'), 'utf8');
    const rules = ignore.split(/\r?\n/);
    for (const rule of ['node_modules/', '.next/', 'dist/', '.env*.local']) {
      assert.ok(rules.includes(rule), `missing ignore rule: ${rule}`);
    }
    assert.equal(existsSync(path.join(target, 'gitignore')), false);
    assert.ok(existsSync(path.join(target, 'knolo.config.json')));
    assert.ok(existsSync(path.join(target, 'docs', 'getting-started.md')));
    assert.ok(existsSync(path.join(target, 'docs', 'citations.md')));

    const packageJsonPath = path.join(target, 'package.json');
    const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
    assert.equal(packageJson.name, 'my-kb-chat');
    assert.equal(packageJson.scripts['knolo:build'], 'knolo build');
    const v6Range = '^6.0.0';
    assert.equal(packageJson.dependencies['@knolo/core'], v6Range);
    assert.equal(packageJson.devDependencies['@knolo/cli'], v6Range);
    assert.doesNotMatch(
      packageJson.dependencies['@knolo/core'],
      /^(file:|workspace:|link:)/
    );
    assert.doesNotMatch(
      packageJson.devDependencies['@knolo/cli'],
      /^(file:|workspace:|link:)/
    );

    const installPackageJson = {
      name: packageJson.name,
      private: true,
      type: 'module',
      scripts: packageJson.scripts,
      dependencies: {
        '@knolo/core': coreTarball,
      },
      devDependencies: {
        '@knolo/cli': cliTarball,
      },
      overrides: {
        '@knolo/exchange': `file:${exchangeTarball}`,
      },
    };
    writeFileSync(
      packageJsonPath,
      `${JSON.stringify(installPackageJson, null, 2)}\n`,
      'utf8'
    );

    runNpm(['install', '--ignore-scripts', '--no-audit', '--no-fund'], {
      cwd: target,
      stdio: 'inherit',
    });

    runNpm(['run', 'knolo:build'], {
      cwd: target,
      stdio: 'inherit',
    });

    assert.ok(existsSync(path.join(target, 'dist', 'knowledge.knolo')));
  }
);

test('scaffolded chat route answers from a pack on disk', async () => {
  const { buildPack } = await import('@knolo/core');
  const cwd = mkdtempSync(path.join(tmpdir(), 'create-knolo-route-'));
  mkdirSync(path.join(cwd, 'dist'));
  const bytes = await buildPack([
    { id: 'citations.md', text: 'Citations show where an answer came from.' },
  ]);
  writeFileSync(path.join(cwd, 'dist', 'knowledge.knolo'), bytes);

  const routeUrl = pathToFileURL(
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../template/app/api/chat/route.js'
    )
  ).href;
  const previousCwd = process.cwd();
  process.chdir(cwd);
  try {
    const { POST } = await import(routeUrl);
    const response = await POST(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'citations' }),
      })
    );
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.ok(payload.hits.length > 0);
    assert.match(payload.hits[0].snippet, /Citations/);

    for (const rawBody of ['null', '[]', '"hello"', '42']) {
      const bad = await POST(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          body: rawBody,
        })
      );
      assert.equal(bad.status, 400);
      assert.deepEqual(await bad.json(), { error: 'message is required' });
    }
  } finally {
    process.chdir(previousCwd);
  }
});

test('scaffolded chat route keeps surrogate pairs intact when truncating snippets', async () => {
  const { buildPack } = await import('@knolo/core');
  const cwd = mkdtempSync(path.join(tmpdir(), 'create-knolo-surrogate-'));
  mkdirSync(path.join(cwd, 'dist'));
  const splitBoundary = `boundary\n\t  ${'a'.repeat(210)}🚀 tail`;
  const fitBoundary = `intact ${'b'.repeat(211)}𠮷 tail`;
  const bytes = await buildPack([
    { id: 'split.md', text: splitBoundary },
    { id: 'fit.md', text: fitBoundary },
  ]);
  writeFileSync(path.join(cwd, 'dist', 'knowledge.knolo'), bytes);

  const routeUrl = `${
    pathToFileURL(
      path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../template/app/api/chat/route.js'
      )
    ).href
  }?surrogate-test=1`;
  const previousCwd = process.cwd();
  process.chdir(cwd);
  try {
    const { POST } = await import(routeUrl);
    const splitRes = await POST(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'boundary' }),
      })
    );
    assert.equal(splitRes.status, 200);
    const splitPayload = await splitRes.json();
    assert.equal(splitPayload.hits[0].snippet, `boundary ${'a'.repeat(210)}`);
    assert.equal(splitPayload.hits[0].snippet.isWellFormed(), true);
    assert.equal(splitPayload.answer.isWellFormed(), true);

    const fitRes = await POST(
      new Request('http://localhost/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'intact' }),
      })
    );
    assert.equal(fitRes.status, 200);
    const fitPayload = await fitRes.json();
    assert.equal(fitPayload.hits[0].snippet.length, 220);
    assert.equal(fitPayload.hits[0].snippet.endsWith('𠮷'), true);
    assert.equal(fitPayload.hits[0].snippet.isWellFormed(), true);
  } finally {
    process.chdir(previousCwd);
    rmSync(cwd, { recursive: true, force: true });
  }
});
