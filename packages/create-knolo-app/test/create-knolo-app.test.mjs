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
    const toolsDir = path.resolve(process.cwd(), '../knolo-tools');
    const runlogDir = path.resolve(process.cwd(), '../runlog');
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
    execFileSync(
      'npm',
      ['run', 'build', '--prefix', toolsDir],
      npmOptions({ stdio: 'inherit' })
    );
    execFileSync(
      'npm',
      ['run', 'build', '--prefix', runlogDir],
      npmOptions({ stdio: 'inherit' })
    );
    const coreTarball = npmPack(coreDir, packDir);
    const exchangeTarball = npmPack(exchangeDir, packDir);
    const toolsTarball = npmPack(toolsDir, packDir);
    const runlogTarball = npmPack(runlogDir, packDir);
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
        '@knolo/tools': `file:${toolsTarball}`,
        '@knolo/runlog': `file:${runlogTarball}`,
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

test('scaffolded chat route answers with the part of a file that matches', async () => {
  const { buildPack } = await import('@knolo/core');
  const cwd = mkdtempSync(path.join(tmpdir(), 'create-knolo-part-'));
  mkdirSync(path.join(cwd, 'dist'));
  const filler = 'This section has general notes about the shop.\n'.repeat(20);
  const bytes = await buildPack([
    {
      id: 'returns.md',
      text: `# Returns\n\n${filler}\nA refund takes 30 days after the café gets the parcel.\n\n${filler}`,
    },
    {
      id: 'warranty.md',
      text: `# Warranty\n\n${filler}\nThe warranty covers two years. Keep the invoice.\n`,
    },
  ]);
  writeFileSync(path.join(cwd, 'dist', 'knowledge.knolo'), bytes);

  const routeUrl = `${
    pathToFileURL(
      path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../template/app/api/chat/route.js'
      )
    ).href
  }?part-test=1`;
  const previousCwd = process.cwd();
  process.chdir(cwd);
  try {
    const { POST } = await import(routeUrl);
    for (const [message, start] of [
      ['How long does a refund take?', 'A refund takes 30 days after'],
      ['CAFE parcel', 'A refund takes 30 days after'],
      ['warranty years', 'The warranty covers two years.'],
      ['invoice', 'Keep the invoice.'],
      ['keep the invoice', 'Keep the invoice.'],
    ]) {
      const response = await POST(
        new Request('http://localhost/api/chat', {
          method: 'POST',
          body: JSON.stringify({ message }),
        })
      );
      const { answer, hits } = await response.json();
      assert.equal(hits[0].snippet.slice(0, start.length), start, message);
      assert.ok(hits[0].snippet.length <= 220);
      assert.ok(answer.includes(`1. ${start}`), message);
    }
  } finally {
    process.chdir(previousCwd);
    rmSync(cwd, { recursive: true, force: true });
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

test('create-knolo-app rejects Windows reserved device names and creates destination atomically without recursive mkdir', () => {
  const binPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../bin/index.mjs'
  );
  const cwd = mkdtempSync(path.join(tmpdir(), 'create-knolo-reserved-'));
  try {
    const reservedNames = [
      'CON',
      'con',
      'PRN',
      'AUX',
      'NUL',
      'COM1',
      'com9',
      'LPT1',
      'lpt9',
    ];
    for (const name of reservedNames) {
      let failed = false;
      try {
        execFileSync(process.execPath, [binPath, name], {
          cwd,
          encoding: 'utf8',
          stdio: 'pipe',
        });
      } catch (error) {
        failed = true;
        assert.equal(error.status, 1);
        const stderr = String(error.stderr || '');
        assert.match(stderr, /reserved/i);
      }
      assert.equal(
        failed,
        true,
        `expected Windows reserved device name ${name} to be rejected`
      );
      assert.equal(
        existsSync(path.join(cwd, name)),
        false,
        `expected no directory created for ${name}`
      );
    }

    // Existing directory must be rejected atomically without overwriting its files.
    const existingDir = path.join(cwd, 'existing-app');
    mkdirSync(existingDir);
    const sentinel = path.join(existingDir, 'keep.txt');
    writeFileSync(sentinel, 'do-not-overwrite', 'utf8');
    let dirFailed = false;
    try {
      execFileSync(process.execPath, [binPath, 'existing-app'], {
        cwd,
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (error) {
      dirFailed = true;
      assert.equal(error.status, 1);
      assert.match(
        String(error.stderr || ''),
        /Target directory already exists/
      );
    }
    assert.equal(dirFailed, true);
    assert.equal(readFileSync(sentinel, 'utf8'), 'do-not-overwrite');

    // Existing regular file at destination must also be rejected atomically.
    const existingFile = path.join(cwd, 'existing-file');
    writeFileSync(existingFile, 'preserve', 'utf8');
    let fileFailed = false;
    try {
      execFileSync(process.execPath, [binPath, 'existing-file'], {
        cwd,
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (error) {
      fileFailed = true;
      assert.equal(error.status, 1);
      assert.match(
        String(error.stderr || ''),
        /Target directory already exists/
      );
    }
    assert.equal(fileFailed, true);
    assert.equal(readFileSync(existingFile, 'utf8'), 'preserve');

    // Ensure destination creation does not use recursive mkdirSync (which suppresses EEXIST).
    const source = readFileSync(binPath, 'utf8');
    assert.equal(
      /mkdirSync\(\s*destination\s*,\s*\{\s*recursive\s*:\s*true/.test(source),
      false,
      'destination creation must use atomic mkdirSync(destination) without recursive: true'
    );

    // Valid non-reserved names containing reserved prefixes still succeed.
    execFileSync(process.execPath, [binPath, 'com10-app'], {
      cwd,
      encoding: 'utf8',
      stdio: 'pipe',
    });
    assert.ok(existsSync(path.join(cwd, 'com10-app', 'package.json')));
    assert.ok(existsSync(path.join(cwd, 'com10-app', '.gitignore')));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('create-knolo-app validateName and scaffold reject all COM1-9/LPT1-9 reserved names and EEXIST directly', async () => {
  const binUrl = pathToFileURL(
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../bin/index.mjs'
    )
  ).href;
  const { validateName, scaffold } = await import(binUrl);

  for (let i = 1; i <= 9; i += 1) {
    assert.equal(validateName(`COM${i}`), false);
    assert.equal(validateName(`com${i}`), false);
    assert.equal(validateName(`LPT${i}`), false);
    assert.equal(validateName(`lpt${i}`), false);
  }
  for (const bad of ['CON', 'PRN', 'AUX', 'NUL', 'CON.txt', 'prn.json', '']) {
    assert.equal(validateName(bad), false);
  }
  for (const ok of ['my-app', 'console-app', 'com10', 'lpt10', 'null-safe']) {
    assert.equal(validateName(ok), true);
  }

  const cwd = mkdtempSync(path.join(tmpdir(), 'create-knolo-atomic-'));
  try {
    scaffold('atomic-app', cwd);
    assert.ok(existsSync(path.join(cwd, 'atomic-app', 'package.json')));
    assert.throws(
      () => scaffold('atomic-app', cwd),
      /Target directory already exists: atomic-app/
    );
    assert.throws(() => scaffold('CON', cwd), /Windows reserved device name/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
