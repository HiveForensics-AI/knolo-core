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
import { cp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';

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

const canSpawnNpm = process.env.CODEX_SANDBOX_NETWORK_DISABLED
  ? false
  : (() => {
      try {
        execFileSync('npm', ['--version'], npmOptions({ stdio: 'ignore' }));
        return true;
      } catch {
        return false;
      }
    })();

function npmPack(workdir, destination) {
  let out;
  try {
    out = execFileSync(
      'npm',
      ['pack', '--json', '--pack-destination', destination],
      npmOptions({
        cwd: workdir,
        encoding: 'utf8',
      })
    );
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
    execFileSync(
      'npm',
      ['run', 'build', '--prefix', coreDir],
      npmOptions({ stdio: 'inherit' })
    );
    execFileSync(
      'npm',
      ['run', 'build', '--prefix', exchangeDir],
      npmOptions({ stdio: 'inherit' })
    );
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
    execFileSync(
      'npm',
      [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        createAppTarball,
      ],
      npmOptions({
        cwd: launcherDir,
        stdio: 'inherit',
      })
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

    execFileSync(
      'npm',
      ['install', '--ignore-scripts', '--no-audit', '--no-fund'],
      npmOptions({
        cwd: target,
        stdio: 'inherit',
      })
    );

    execFileSync(
      'npm',
      ['run', 'knolo:build'],
      npmOptions({
        cwd: target,
        stdio: 'inherit',
      })
    );

    assert.ok(existsSync(path.join(target, 'dist', 'knowledge.knolo')));
  }
);

test('scaffolds every template file under non-ASCII paths', async (t) => {
  const packageDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..'
  );
  const root = mkdtempSync(path.join(tmpdir(), 'create-knolo-한글-é-'));
  // rmSync() has the same Windows path problem as cpSync(), so use rm().
  t.after(() => rm(root, { recursive: true, force: true }));
  // npx installs this package under the user profile, whose name can be
  // non-ASCII too.
  const installed = path.join(root, '설치');
  await cp(path.join(packageDir, 'bin'), path.join(installed, 'bin'), {
    recursive: true,
  });
  await cp(
    path.join(packageDir, 'template'),
    path.join(installed, 'template'),
    {
      recursive: true,
    }
  );
  const listFiles = async (dir) =>
    (await readdir(dir, { recursive: true }))
      .map((name) => name.split(path.sep).join('/'))
      .sort();
  const expected = (await listFiles(path.join(packageDir, 'template')))
    .map((name) => (name === 'gitignore' ? '.gitignore' : name))
    .sort();

  for (const [name, source] of [
    ['target-only', packageDir],
    ['target-and-package', installed],
  ]) {
    await t.test(name, async () => {
      const result = spawnSync(
        process.execPath,
        [path.join(source, 'bin', 'index.mjs'), name],
        { cwd: root, encoding: 'utf8' }
      );
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, new RegExp(`Created ${name}`));
      assert.deepEqual(await listFiles(path.join(root, name)), expected);
    });
  }
});

test('exits with code 1 and no raw error when the thrown value cannot be read', async (t) => {
  const packageDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..'
  );
  const root = mkdtempSync(path.join(tmpdir(), 'create-knolo-throw-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const unreadable = 'the app could not be created.';
  const cases = [
    [
      'message-getter',
      "const thrown = Object.defineProperty(new Error(), 'message', { get() { throw new TypeError('raw detail'); } });",
      unreadable,
    ],
    [
      'revoked-proxy',
      'const { proxy: thrown, revoke } = Proxy.revocable(new Error(), {}); revoke();',
      unreadable,
    ],
    ['plain-error', "const thrown = new Error('disk full');", 'disk full'],
    ['thrown-string', "const thrown = 'disk full';", 'disk full'],
  ];
  for (const [name, setup, text] of cases) {
    await t.test(name, () => {
      // Loaded before the CLI, so its cp() throws the prepared value.
      const preload = path.join(root, `${name}.mjs`);
      writeFileSync(
        preload,
        `import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
${setup}
fs.cp = async () => { throw thrown; };
syncBuiltinESMExports();
`
      );
      const result = spawnSync(
        process.execPath,
        [
          '--import',
          pathToFileURL(preload).href,
          path.join(packageDir, 'bin', 'index.mjs'),
          name,
        ],
        { cwd: root, encoding: 'utf8' }
      );
      assert.equal(result.status, 1, result.stderr);
      assert.equal(result.stderr.trim(), `Error: ${text}`);
    });
  }
});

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
