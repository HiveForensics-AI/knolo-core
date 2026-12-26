import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const cliPath = path.resolve(process.cwd(), 'bin/knolo.mjs');

function runCli(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

function withTempDir(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-unknown-command-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a mistyped command suggests the closest command and exits 2', () => {
  withTempDir((dir) => {
    for (const [typo, expected] of [
      ['serach', 'search'],
      ['biuld', 'build'],
      ['veriyf', 'verify'],
      ['persna', 'persona'],
      ['semantic:indx', 'semantic:index'],
      ['verify-attestaton', 'verify-attestation'],
    ]) {
      const { status, stderr } = runCli([typo], dir);
      assert.equal(status, 2, `exit code for ${typo}`);
      assert.match(
        stderr,
        new RegExp(`Unknown command "${typo}"\\. Did you mean "${expected}"\\?`)
      );
      assert.doesNotMatch(stderr, /ENOENT/);
    }
  });
});

test('a typo with --help reports the typo instead of direct-mode usage', () => {
  withTempDir((dir) => {
    const { status, stderr, stdout } = runCli(['serach', '--help'], dir);
    assert.equal(status, 2);
    assert.match(stderr, /Did you mean "search"\?/);
    assert.doesNotMatch(stdout, /Usage: knolo <input\.json>/);
  });
});

test('an unknown word with no close match points at knolo help', () => {
  withTempDir((dir) => {
    const { status, stderr } = runCli(['zzzzzz'], dir);
    assert.equal(status, 2);
    assert.match(
      stderr,
      /Unknown command "zzzzzz"\. Run "knolo help" to list commands\./
    );
  });
});

test('direct mode still builds from an existing file without an extension', () => {
  withTempDir((dir) => {
    writeFileSync(
      path.join(dir, 'notes'),
      JSON.stringify([{ id: 'a', text: 'hello knolo' }])
    );
    const { status, stdout, stderr } = runCli(['notes'], dir);
    assert.equal(status, 0, stderr);
    assert.match(stdout, /wrote knowledge\.knolo/);
    assert.ok(existsSync(path.join(dir, 'knowledge.knolo')));
  });
});

test('a missing path keeps the original file error and exit code 1', () => {
  withTempDir((dir) => {
    for (const missing of ['missing.json', './nope']) {
      const { status, stderr } = runCli([missing], dir);
      assert.equal(status, 1, `exit code for ${missing}`);
      assert.match(stderr, /ENOENT/);
      assert.doesNotMatch(stderr, /Unknown command/);
    }
  });
});

test('credentialsPath ignores relative XDG_CONFIG_HOME, saveCredentials uses wx temp writes, and promptForToken bounds stdin', async () => {
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { default: pathMod } = await import('node:path');
  const { Readable } = await import('node:stream');
  const { credentialsPath, loadCredentials, promptForToken, saveCredentials } =
    await import('../bin/registry/credentials.mjs');

  const homeDir = pathMod.resolve(tmpdir(), 'knolo-fake-home');
  assert.equal(
    credentialsPath({ env: { XDG_CONFIG_HOME: 'relative/xdg/dir' }, homeDir }),
    pathMod.join(homeDir, '.config', 'knolo', 'credentials.json')
  );
  const absXdg = pathMod.resolve(tmpdir(), 'knolo-abs-xdg');
  assert.equal(
    credentialsPath({ env: { XDG_CONFIG_HOME: absXdg }, homeDir }),
    pathMod.join(absXdg, 'knolo', 'credentials.json')
  );
  assert.throws(
    () =>
      credentialsPath({ env: { XDG_CONFIG_HOME: `${absXdg}\0bad` }, homeDir }),
    /NUL bytes/
  );
  assert.throws(
    () => credentialsPath({ env: {}, homeDir: 'bad\0home' }),
    /NUL bytes/
  );
  assert.throws(
    () => credentialsPath({ env: {}, homeDir: '   ' }),
    /non-empty string/
  );

  const source = readFileSync(
    new URL('../bin/registry/credentials.mjs', import.meta.url),
    'utf8'
  );
  assert.equal(source.includes("flag: 'wx'"), true);

  const dir = mkdtempSync(pathMod.join(tmpdir(), 'knolo-cred-test-'));
  try {
    await assert.rejects(
      () =>
        saveCredentials({
          registry: '   ',
          token: 'kno_abcdefgh1234',
          env: {},
          homeDir: dir,
        }),
      /Credential registry is required/
    );
    await assert.rejects(
      () =>
        saveCredentials({
          registry: 'https://hub.example\r\nX-Inject: 1',
          token: 'kno_abcdefgh1234',
          env: {},
          homeDir: dir,
        }),
      /Credential registry is required/
    );
    const saved = await saveCredentials({
      registry: 'https://hub.example',
      token: 'kno_abcdefgh1234',
      env: {},
      homeDir: dir,
    });
    const loaded = await loadCredentials({ env: {}, homeDir: dir });
    assert.equal(loaded.registry, saved.registry);
    assert.equal(loaded.prefix, 'kno_abcdefgh');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const valid = Readable.from(['  kno_valid_token_1234  \n']);
  assert.equal(
    await promptForToken({ input: valid, forceStdin: true }),
    'kno_valid_token_1234'
  );
  const huge = Readable.from([Buffer.alloc(5000, 0x61)]);
  await assert.rejects(
    () => promptForToken({ input: huge, forceStdin: true }),
    /exceeds 4096 bytes/
  );
});

test('credentialsPath fails closed to default home config on revoked proxy or throwing env getter', async () => {
  const { tmpdir } = await import('node:os');
  const { default: pathMod } = await import('node:path');
  const { credentialsPath } = await import('../bin/registry/credentials.mjs');

  const homeDir = pathMod.resolve(tmpdir(), 'knolo-proxy-home');
  const expected = pathMod.join(
    homeDir,
    '.config',
    'knolo',
    'credentials.json'
  );

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(credentialsPath({ env: revoked.proxy, homeDir }), expected);

  const throwingTrap = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new TypeError('trap-boom');
      },
    }
  );
  assert.equal(credentialsPath({ env: throwingTrap, homeDir }), expected);

  const throwingGetter = {
    get XDG_CONFIG_HOME() {
      throw new TypeError('getter-boom');
    },
  };
  assert.equal(credentialsPath({ env: throwingGetter, homeDir }), expected);

  const inheritedEnv = Object.create({
    XDG_CONFIG_HOME: pathMod.resolve(tmpdir(), 'knolo-inherited-xdg'),
  });
  assert.equal(credentialsPath({ env: inheritedEnv, homeDir }), expected);

  const defaultPath = credentialsPath();
  assert.equal(credentialsPath(null), defaultPath);
  assert.equal(credentialsPath(revoked.proxy), defaultPath);
  const inheritedOptions = Object.create({
    env: { XDG_CONFIG_HOME: pathMod.resolve(tmpdir(), 'knolo-inherited-xdg') },
    homeDir: pathMod.resolve(tmpdir(), 'knolo-inherited-home'),
  });
  assert.equal(credentialsPath(inheritedOptions), defaultPath);
  const throwingEnvOption = {
    get env() {
      throw new TypeError('env-getter-boom');
    },
    homeDir,
  };
  assert.equal(
    credentialsPath(throwingEnvOption),
    credentialsPath({ homeDir })
  );
});
