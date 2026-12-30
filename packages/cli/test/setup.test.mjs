import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  statSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  binCandidates,
  findOnPath,
  resolveGrokHome,
  runKnoloSetup,
} from '../bin/setup.mjs';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);
const boxBin = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../box/bin/knolo-box.mjs'
);

function tempDir() {
  return mkdtempSync(path.join(tmpdir(), 'knolo-setup-'));
}

// The fake knolo-box is a POSIX script. On Windows the CLI resolves the
// npm-style .cmd shim, so write one that forwards to the same script. The
// tests set PATH to the shim directory only, so the wrapper embeds an
// absolute bash path instead of relying on PATH.
function bashPath() {
  if (process.platform !== 'win32') return 'bash';
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    const candidate = path.join(dir, 'bash.exe');
    if (existsSync(candidate)) return candidate;
  }
  return 'bash';
}

function writeBox(binDir, script) {
  const file = path.join(binDir, 'knolo-box');
  writeFileSync(file, script);
  chmodSync(file, 0o755);
  if (process.platform === 'win32') {
    writeFileSync(
      path.join(binDir, 'knolo-box.cmd'),
      `@"${bashPath()}" "%~dp0knolo-box" %*\r\n`
    );
  }
  return file;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test('windows lookup tries PATHEXT shims before the bare name', () => {
  assert.deepEqual(binCandidates('knolo-box', 'win32', '.COM;.EXE;.BAT;.CMD'), [
    'knolo-box.COM',
    'knolo-box.EXE',
    'knolo-box.BAT',
    'knolo-box.CMD',
    'knolo-box',
  ]);
  assert.deepEqual(binCandidates('knolo-box', 'linux'), ['knolo-box']);
  assert.equal(binCandidates('knolo-box', 'win32', '').at(-1), 'knolo-box');
});

function runSetup(args, env, cwd) {
  // setup resolves the home directory with os.homedir(). On Windows that
  // reads USERPROFILE, not HOME, so mirror the test home there.
  const childEnv =
    process.platform === 'win32' && env?.HOME
      ? { ...env, USERPROFILE: env.HOME }
      : env;
  return spawnSync(process.execPath, [cliPath, 'setup', ...args], {
    env: childEnv,
    cwd,
    encoding: 'utf8',
  });
}

// knolo-box.mjs imports packages/box/dist. The CLI suite only builds core,
// so this test compiles the connector when that file is absent.
function ensureBoxBuilt() {
  const dist = path.resolve(path.dirname(boxBin), '../dist/cli.js');
  if (existsSync(dist)) return;
  const repo = path.resolve(path.dirname(boxBin), '../../..');
  const built = spawnSync(
    'npm',
    ['run', 'build', '--workspace', '@knolo/box'],
    { cwd: repo, encoding: 'utf8', env: process.env }
  );
  assert.equal(built.status, 0, built.stderr || built.stdout);
}

function fakeBox(bin, log) {
  writeBox(
    bin,
    `#!/bin/sh
printf '%s\\n' "$*" >> "$KNOLO_BOX_LOG"
if [ "$1" = build ]; then
  exit 2
fi
exit 0
`
  );
  return log;
}

test('setup runs init then build and prints the connector', () => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  const log = path.join(root, 'box.log');
  mkdirSync(path.join(home, '.grok'), { recursive: true });
  mkdirSync(bin);
  writeBox(
    bin,
    `#!/bin/sh
printf '%s\\n' "$*" >> "$KNOLO_BOX_LOG"
exit 0
`
  );
  const result = runSetup(['--registry', 'https://hub.example.test'], {
    PATH: bin,
    HOME: home,
    KNOLO_BOX_LOG: log,
  });
  assert.equal(result.status, 0, result.stderr);
  const lines = readFileSync(log, 'utf8').trim().split('\n');
  assert.match(lines[0], /^init /);
  assert.match(lines[0], /--tolerant/);
  assert.match(lines[0], /--hub-skills/);
  assert.match(lines[1], /^build --config /);
  assert.doesNotMatch(result.stdout, /box-status/);
  const configPath = path.join(home, '.knolo', 'box', 'box.config.json');
  assert.match(
    result.stdout,
    new RegExp(`Config: ${escapeRegExp(configPath)}`)
  );
  assert.match(
    result.stdout,
    /First install: knolo skill install <publisher>\/<name>/
  );
  assert.match(
    result.stdout,
    new RegExp(`Connector: knolo-box mcp --config ${escapeRegExp(configPath)}`)
  );
  assert.match(
    result.stdout,
    /Publish needs a token from https:\/\/hub\.example\.test\/dashboard\/tokens/
  );
  assert.match(result.stderr, /No Grok skill folder was found/);
  assert.equal(existsSync(path.join(home, '.config', 'knolo')), false);
});

test('setup still builds when no Grok home exists and skips a missing binary', () => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  const log = path.join(root, 'box.log');
  mkdirSync(home, { recursive: true });
  mkdirSync(bin);
  writeBox(
    bin,
    `#!/bin/sh
printf '%s\\n' "$*" >> "$KNOLO_BOX_LOG"
exit 0
`
  );
  const missingHome = runSetup(['--registry', 'https://hub.example.test'], {
    PATH: bin,
    HOME: home,
    KNOLO_BOX_LOG: log,
  });
  assert.equal(missingHome.status, 0, missingHome.stderr);
  assert.doesNotMatch(missingHome.stderr, /No Grok home at/);
  assert.match(readFileSync(log, 'utf8'), /^init /m);
  assert.match(missingHome.stdout, /First install:/);
  assert.match(missingHome.stderr, /No Grok skill folder was found/);

  const missingBox = runSetup(['--registry', 'https://hub.example.test'], {
    PATH: path.join(root, 'empty'),
    HOME: home,
    KNOLO_BOX_LOG: path.join(root, 'unused.log'),
  });
  assert.equal(missingBox.status, 0, missingBox.stderr);
  assert.match(missingBox.stderr, /knolo-box is not on PATH/);
  assert.equal(existsSync(path.join(root, 'unused.log')), false);
  assert.match(missingBox.stdout, /First install:/);
  assert.match(missingBox.stdout, /Connector: knolo-box mcp --config /);
});

test('setup uses GROK_HOME and fails when build exits non-zero', () => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const grok = path.join(root, 'grok');
  const bin = path.join(root, 'bin');
  const log = path.join(root, 'box.log');
  mkdirSync(home, { recursive: true });
  mkdirSync(grok);
  mkdirSync(bin);
  fakeBox(bin, log);
  const built = runSetup([], {
    PATH: bin,
    HOME: home,
    GROK_HOME: grok,
    KNOLO_BOX_LOG: log,
    KNOLO_HUB_URL: 'https://hub.example.test/',
  });
  assert.notEqual(built.status, 0);
  assert.match(built.stderr, /knolo-box build exited with status 2/);
  assert.doesNotMatch(built.stderr, /\bat /);
  assert.equal(built.stderr.trim().split('\n').length, 1);
  const lines = readFileSync(log, 'utf8').trim().split('\n');
  assert.match(lines[0], /^init /);
  assert.match(lines[0], new RegExp(`--root ${escapeRegExp(grok)}`));
  assert.match(lines[1], /^build --config /);
  assert.doesNotMatch(built.stdout, /First install:/);
});

test('setup resolves a relative GROK_HOME from the current directory', () => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  const work = path.join(root, 'work');
  const log = path.join(root, 'box.log');
  mkdirSync(home, { recursive: true });
  mkdirSync(path.join(work, 'grok'), { recursive: true });
  mkdirSync(bin);
  writeBox(
    bin,
    `#!/bin/sh
printf '%s\\n' "$*" >> "$KNOLO_BOX_LOG"
exit 0
`
  );
  const result = runSetup(
    ['--registry', 'https://hub.example.test'],
    {
      PATH: bin,
      HOME: home,
      GROK_HOME: 'work/grok',
      KNOLO_BOX_LOG: log,
    },
    root
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    readFileSync(log, 'utf8'),
    new RegExp('--root .*[\\\\/]work[\\\\/]grok')
  );
  assert.doesNotMatch(result.stderr, /No Grok home/);
});

test('setup help names the caller and auto-rebuild flags', () => {
  const root = tempDir();
  const result = runSetup(['--help'], {
    PATH: path.join(root, 'missing'),
    HOME: root,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /--root/);
  assert.match(result.stdout, /--agent/);
  assert.match(result.stdout, /--auto-rebuild/);
  assert.match(result.stdout, /--reset/);
  assert.doesNotMatch(result.stdout, /Does not run knolo-box init/);
});

test('setup writes agent, auto-rebuild, and hub skills from a skill folder', () => {
  ensureBoxBuilt();
  const root = tempDir();
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  const source = path.join(root, 'bot');
  mkdirSync(
    path.join(source, 'agent-data', 'managed-skills', 'skills', 'hive'),
    { recursive: true }
  );
  writeFileSync(
    path.join(
      source,
      'agent-data',
      'managed-skills',
      'skills',
      'hive',
      'SKILL.md'
    ),
    '# Hive\n\nSETUP_SKILL_PHRASE\n'
  );
  mkdirSync(bin);
  writeBox(
    bin,
    `#!/bin/sh
exec ${JSON.stringify(process.execPath)} ${JSON.stringify(boxBin)} "$@"
`
  );
  const result = runSetup(
    [
      '--root',
      source,
      '--agent',
      'grok-bot',
      '--auto-rebuild',
      '--registry',
      'https://hub.example.test',
    ],
    { PATH: bin, HOME: home }
  );
  assert.equal(result.status, 0, result.stderr);
  const configPath = path.join(home, '.knolo', 'box', 'box.config.json');
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  assert.equal(config.agentId, 'grok-bot');
  assert.equal(config.autoRebuild, true);
  const hubStats = statSync(path.join(home, '.knolo', 'skills'));
  assert.ok(hubStats.isDirectory(), 'The hub skills root must be a directory.');
  assert.notEqual(
    hubStats.ino,
    0,
    'File identity must be available for the hub root.'
  );
  assert.ok(
    config.scopes.skills.roots.some((rootPath) => {
      try {
        const candidate = statSync(rootPath);
        return (
          candidate.isDirectory() &&
          candidate.dev === hubStats.dev &&
          candidate.ino === hubStats.ino
        );
      } catch {
        return false;
      }
    }),
    'Configured hub root must identify the same directory (including Windows 8.3 aliases).'
  );
  assert.equal(
    config.scopes.skills.roots.some((rootPath) =>
      rootPath.includes(`${path.sep}managed-skills${path.sep}`)
    ),
    true
  );
  assert.match(
    result.stdout,
    new RegExp(`Connector: knolo-box mcp --config ${escapeRegExp(configPath)}`)
  );
  assert.doesNotMatch(result.stderr, /No Grok skill folder was found/);
  rmSync(root, { recursive: true, force: true });
});

test('setup keeps an existing config and only rebuilds it', () => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  const log = path.join(root, 'box.log');
  const configPath = path.join(home, '.knolo', 'box', 'box.config.json');
  mkdirSync(path.dirname(configPath), { recursive: true });
  const hub = path.join(home, '.knolo', 'skills');
  const original = `${JSON.stringify(
    { output: '/keep-me', scopes: { skills: { roots: [hub] } } },
    null,
    2
  )}\n`;
  writeFileSync(configPath, original);
  mkdirSync(bin);
  writeBox(
    bin,
    `#!/bin/sh
printf '%s\\n' "$*" >> "$KNOLO_BOX_LOG"
exit 0
`
  );
  const result = runSetup(['--registry', 'https://hub.example.test'], {
    PATH: bin,
    HOME: home,
    KNOLO_BOX_LOG: log,
  });
  assert.equal(result.status, 0, result.stderr);
  const calls = readFileSync(log, 'utf8');
  assert.match(calls, /^build --config /);
  assert.doesNotMatch(calls, /\binit\b/);
  assert.equal(readFileSync(configPath, 'utf8'), original);
  assert.match(result.stderr, /Kept the existing config/);
  rmSync(root, { recursive: true, force: true });
});

test('setup merges flags into an existing config', () => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  const log = path.join(root, 'box.log');
  const configPath = path.join(home, '.knolo', 'box', 'box.config.json');
  mkdirSync(path.dirname(configPath), { recursive: true });
  const original = `${JSON.stringify({ agentId: 'kept', output: '/keep-me' })}\n`;
  writeFileSync(configPath, original);
  mkdirSync(bin);
  writeBox(
    bin,
    `#!/bin/sh
printf '%s\\n' "$*" >> "$KNOLO_BOX_LOG"
exit 0
`
  );
  const merged = runSetup(
    ['--agent', 'grok-bot', '--root', path.join(root, 'agent-data')],
    {
      PATH: bin,
      HOME: home,
      KNOLO_BOX_LOG: log,
    }
  );
  assert.equal(merged.status, 0, merged.stderr);
  const calls = readFileSync(log, 'utf8');
  assert.match(calls, /init /);
  assert.match(calls, /--merge/);
  assert.match(calls, /--agent grok-bot/);
  assert.match(calls, /--hub-skills/);
  assert.doesNotMatch(calls, /--force/);
  assert.match(merged.stderr, /Kept the existing config/);
  assert.equal(readFileSync(configPath, 'utf8'), original);
  const reset = runSetup(['--reset'], {
    PATH: bin,
    HOME: home,
    KNOLO_BOX_LOG: log,
  });
  assert.equal(reset.status, 0, reset.stderr);
  assert.match(readFileSync(log, 'utf8'), /--force/);
  rmSync(root, { recursive: true, force: true });
});

test('setup names the scanned root when no skill folder is found', () => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  const agentData = path.join(root, 'agent-data');
  mkdirSync(bin);
  writeBox(
    bin,
    `#!/bin/sh
exit 0
`
  );
  const result = runSetup(['--root', agentData], { PATH: bin, HOME: home });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /No Grok skill folder was found/);
  assert.match(result.stderr, new RegExp(`Scanned ${escapeRegExp(agentData)}`));
  assert.match(
    result.stderr,
    /A root needs to contain agent-data or sand-data, or be the skill folder itself/
  );
  rmSync(root, { recursive: true, force: true });
});

test('setup errors stay on one line unless --debug is set', () => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const plain = runSetup(['--nope'], { PATH: '', HOME: home });
  assert.equal(plain.status, 1);
  assert.match(plain.stderr, /^knolo: Unknown argument for setup: --nope\n$/);
  assert.doesNotMatch(plain.stderr, /\bat /);
  const debug = spawnSync(
    process.execPath,
    [cliPath, '--debug', 'setup', '--nope'],
    {
      env: { PATH: '', HOME: home },
      encoding: 'utf8',
    }
  );
  assert.equal(debug.status, 1);
  assert.match(debug.stderr, /\n {4}at /);
  rmSync(root, { recursive: true, force: true });
});

test('setup skips a directory named knolo-box on PATH', () => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const shadow = path.join(root, 'shadow');
  const bin = path.join(root, 'bin');
  const log = path.join(root, 'box.log');
  mkdirSync(home, { recursive: true });
  // A checkout or build folder called knolo-box passes an X_OK check.
  mkdirSync(path.join(shadow, 'knolo-box'), { recursive: true });
  mkdirSync(bin);
  writeBox(
    bin,
    `#!/bin/sh
printf '%s\\n' "$*" >> "$KNOLO_BOX_LOG"
exit 0
`
  );

  const onlyDirectory = runSetup(['--registry', 'https://hub.example.test'], {
    PATH: shadow,
    HOME: home,
    KNOLO_BOX_LOG: log,
  });
  assert.equal(onlyDirectory.status, 0, onlyDirectory.stderr);
  assert.match(onlyDirectory.stderr, /knolo-box is not on PATH/);
  assert.equal(existsSync(log), false);

  const shadowed = runSetup(['--registry', 'https://hub.example.test'], {
    PATH: [shadow, bin].join(path.delimiter),
    HOME: home,
    KNOLO_BOX_LOG: log,
  });
  assert.equal(shadowed.status, 0, shadowed.stderr);
  const lines = readFileSync(log, 'utf8').trim().split('\n');
  assert.match(lines[0], /^init /);
  assert.match(lines[1], /^build --config /);
  rmSync(root, { recursive: true, force: true });
});

test('setup findOnPath unquotes Windows PATH entries and runKnoloSetup resolves Path/PathExt case-insensitively', async () => {
  const root = tempDir();
  try {
    const home = path.join(root, 'home');
    const spacedBin = path.join(root, 'Program Files', 'knolo bin');
    mkdirSync(home, { recursive: true });
    mkdirSync(spacedBin, { recursive: true });
    const shim = path.join(spacedBin, 'knolo-box.CMD');
    writeFileSync(shim, '@echo off\r\nexit /b 0\r\n');
    if (process.platform !== 'win32') chmodSync(shim, 0o755);

    const found = await findOnPath(
      'knolo-box',
      `"${spacedBin}";C:\\missing\\dir`,
      {
        platform: 'win32',
        pathExt: '.CMD',
      }
    );
    assert.equal(found, shim);

    const spawned = [];
    const errors = [];
    const result = await runKnoloSetup(
      ['--registry', 'https://hub.example.test'],
      {
        env: { Path: `"${spacedBin}"`, PathExt: '.CMD' },
        homeDir: home,
        platform: 'win32',
        spawnImpl: async (cmd, args) => {
          spawned.push({ cmd, args });
          return 0;
        },
        print: () => {},
        printError: (line) => errors.push(line),
      }
    );
    assert.equal(result.built, true);
    assert.equal(spawned.length, 2);
    assert.equal(spawned[0].cmd, shim);
    assert.equal(spawned[0].args[0], 'init');
    assert.equal(spawned[1].args[0], 'build');
    assert.equal(
      errors.some((line) => /knolo-box is not on PATH/.test(line)),
      false
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('setup expands Windows backslash tilde paths in GROK_HOME and existing box config', async () => {
  const root = tempDir();
  try {
    const home = path.join(root, 'home');
    const customGrok = path.join(home, 'custom', 'grok');
    const configPath = path.join(home, '.knolo', 'box', 'box.config.json');
    const bin = path.join(root, 'bin');
    mkdirSync(customGrok, { recursive: true });
    mkdirSync(path.dirname(configPath), { recursive: true });
    mkdirSync(bin, { recursive: true });

    assert.equal(
      resolveGrokHome({ GROK_HOME: '~\\custom\\grok' }, home),
      path.resolve(customGrok)
    );

    // Existing config storing Windows tilde hub path should be recognized without forcing --merge.
    writeFileSync(
      configPath,
      JSON.stringify({
        scopes: {
          skills: {
            roots: ['~\\.knolo\\skills'],
          },
        },
      })
    );
    const shim = path.join(bin, 'knolo-box.CMD');
    writeFileSync(shim, '@echo off\r\nexit /b 0\r\n');
    if (process.platform !== 'win32') chmodSync(shim, 0o755);

    const spawned = [];
    const result = await runKnoloSetup(
      ['--registry', 'https://hub.example.test'],
      {
        env: { Path: bin, PathExt: '.CMD' },
        homeDir: home,
        platform: 'win32',
        spawnImpl: async (cmd, args) => {
          spawned.push({ cmd, args });
          return 0;
        },
        print: () => {},
        printError: () => {},
      }
    );
    assert.equal(result.built, true);
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].args[0], 'build');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('setup env helpers fail closed on revoked Proxy env and throwing getters without leaking TypeError', async () => {
  const root = tempDir();
  try {
    const home = path.join(root, 'home');
    mkdirSync(home, { recursive: true });
    const { proxy: revokedEnv, revoke } = Proxy.revocable({}, {});
    revoke();

    assert.equal(
      resolveGrokHome(revokedEnv, home),
      path.resolve(path.join(home, '.grok'))
    );
    assert.equal(
      await findOnPath('knolo-box', revokedEnv, {
        platform: 'win32',
        pathExt: revokedEnv,
      }),
      null
    );
    assert.deepEqual(binCandidates('knolo-box', 'win32', revokedEnv), [
      'knolo-box.COM',
      'knolo-box.EXE',
      'knolo-box.BAT',
      'knolo-box.CMD',
      'knolo-box',
    ]);

    const errorsRevoked = [];
    const resRevoked = await runKnoloSetup(
      ['--registry', 'https://hub.example.test'],
      {
        env: revokedEnv,
        homeDir: home,
        platform: 'win32',
        spawnImpl: async () => 0,
        print: () => {},
        printError: (line) => errorsRevoked.push(line),
      }
    );
    assert.equal(resRevoked.ok, true);
    assert.equal(resRevoked.built, false);
    assert.equal(
      errorsRevoked.some((line) => /knolo-box is not on PATH/.test(line)),
      true
    );

    const throwingGetterEnv = {};
    for (const key of ['PATH', 'Path', 'PATHEXT', 'GROK_HOME']) {
      Object.defineProperty(throwingGetterEnv, key, {
        enumerable: true,
        get() {
          throw new TypeError(`${key}-getter-boom`);
        },
      });
    }
    const errorsGetter = [];
    const resGetter = await runKnoloSetup(
      ['--registry', 'https://hub.example.test'],
      {
        env: throwingGetterEnv,
        homeDir: home,
        platform: 'win32',
        spawnImpl: async () => 0,
        print: () => {},
        printError: (line) => errorsGetter.push(line),
      }
    );
    assert.equal(resGetter.ok, true);
    assert.equal(resGetter.built, false);

    const throwingKeysEnv = new Proxy(
      {},
      {
        ownKeys() {
          throw new TypeError('env-ownKeys-boom');
        },
      }
    );
    const resKeys = await runKnoloSetup(
      ['--registry', 'https://hub.example.test'],
      {
        env: throwingKeysEnv,
        homeDir: home,
        platform: 'win32',
        spawnImpl: async () => 0,
        print: () => {},
        printError: () => {},
      }
    );
    assert.equal(resKeys.ok, true);
    assert.equal(resKeys.built, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('findOnPath and binCandidates fail closed on null/revoked options, inherited options, and non-string names', async () => {
  const { proxy: revokedOpts, revoke } = Proxy.revocable({}, {});
  revoke();

  assert.equal(await findOnPath('knolo-box', '/nonexistent-dir', null), null);
  assert.equal(
    await findOnPath('knolo-box', '/nonexistent-dir', revokedOpts),
    null
  );
  assert.equal(
    await findOnPath(
      'knolo-box',
      '/nonexistent-dir',
      Object.create({ platform: 'win32', pathExt: '.CMD' })
    ),
    null
  );
  assert.equal(
    await findOnPath(Symbol('bin'), '/nonexistent-dir', { platform: 'win32' }),
    null
  );
  assert.equal(
    await findOnPath('', '/nonexistent-dir', { platform: 'win32' }),
    null
  );
  assert.deepEqual(binCandidates(Symbol('bin'), 'win32'), []);
  assert.deepEqual(binCandidates('', 'win32'), []);
});

test('runKnoloSetup skips undefined PATH/PATHEXT entries before matching case-insensitive Windows keys', async () => {
  const root = tempDir();
  try {
    const home = path.join(root, 'home');
    const bin = path.join(root, 'bin');
    mkdirSync(home, { recursive: true });
    mkdirSync(bin, { recursive: true });
    const shim = path.join(bin, 'knolo-box.CMD');
    writeFileSync(shim, '@echo off\r\nexit /b 0\r\n');
    if (process.platform !== 'win32') chmodSync(shim, 0o755);

    const spawned = [];
    const result = await runKnoloSetup(
      ['--registry', 'https://hub.example.test'],
      {
        env: {
          PATH: undefined,
          Path: bin,
          PATHEXT: undefined,
          PathExt: '.CMD',
        },
        homeDir: home,
        platform: 'win32',
        spawnImpl: async (cmd, args) => {
          spawned.push({ cmd, args });
          return 0;
        },
        print: () => {},
        printError: () => {},
      }
    );
    assert.equal(result.built, true);
    assert.equal(spawned.length, 2);
    assert.equal(spawned[0].cmd, shim);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('runKnoloSetup rejects stray args alongside --help/-h, whitespace flag values, and hostile arg arrays', async () => {
  const helpResult = await runKnoloSetup(['--help'], {
    print: () => {},
    printError: () => {},
  });
  assert.deepEqual(helpResult, { ok: true, help: true });

  const shortHelpResult = await runKnoloSetup(['-h'], {
    print: () => {},
    printError: () => {},
  });
  assert.deepEqual(shortHelpResult, { ok: true, help: true });

  for (const stray of [
    ['--help', '--bogus'],
    ['--reset', '--help'],
    ['-h', 'extra'],
    ['--help', '-h'],
  ]) {
    await assert.rejects(
      () => runKnoloSetup(stray, { print: () => {}, printError: () => {} }),
      /Unknown argument for setup:/
    );
  }

  for (const flag of [
    '--registry',
    '--root',
    '--agent',
    '--skills',
    '--managed-skills',
    '--memory',
    '--transcripts',
  ]) {
    for (const blank of ['', '   ', '\t\n']) {
      await assert.rejects(
        () =>
          runKnoloSetup([flag, blank], {
            print: () => {},
            printError: () => {},
          }),
        new RegExp(`Missing value for ${flag}`)
      );
    }
  }

  const { proxy: revokedArgs, revoke } = Proxy.revocable([], {});
  revoke();
  await assert.rejects(
    () => runKnoloSetup(revokedArgs, { print: () => {}, printError: () => {} }),
    /Setup arguments must be a dense array/
  );

  const sparse = [];
  sparse.length = 10_000_000;
  await assert.rejects(
    () => runKnoloSetup(sparse, { print: () => {}, printError: () => {} }),
    /Setup arguments must be a dense array/
  );

  let lenReads = 0;
  const negZeroMutatingArgs = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () =>
      runKnoloSetup(negZeroMutatingArgs, {
        print: () => {},
        printError: () => {},
      }),
    /Setup arguments must be a dense array/
  );

  await assert.rejects(
    () =>
      runKnoloSetup([Symbol('bad')], {
        print: () => {},
        printError: () => {},
      }),
    /Unknown argument for setup:/
  );
  await assert.rejects(
    () =>
      runKnoloSetup([Object.create(null)], {
        print: () => {},
        printError: () => {},
      }),
    /Unknown argument for setup:/
  );
});
