import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scriptPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../install-cli.mjs'
);

test('install-cli rejects malformed SemVer versions before invoking npm', () => {
  for (const invalid of [
    '',
    'latest',
    '^6.2.11',
    '01.2.3',
    '1.02.3',
    '1.2.03',
    '1.0.0-',
    '1.0.0+',
    '1.0.0-alpha..1',
    '1.0.0-01',
    '1.0.0+build+extra',
    '1.0.0-alpha.',
    '1.0.0+build.',
  ]) {
    const res = spawnSync(process.execPath, [scriptPath], {
      env: { KNOLO_CLI_VERSION: invalid, PATH: '' },
      encoding: 'utf8',
    });
    assert.equal(
      res.status,
      1,
      `expected exit 1 for ${JSON.stringify(invalid)}`
    );
    assert.match(res.stderr, /cli-version must be an exact version/);
  }
});

test('install-cli helper validates strict SemVer 2.0 and builds cross-platform npm command', async () => {
  const { isExactSemver, resolveNpmInstallCommand } =
    await import('../install-cli.mjs');
  for (const valid of [
    '0.0.0',
    '6.2.11',
    '6.2.11-rc.1',
    '6.2.11-0.alpha-1+build.42',
    '1.0.0+20130313144700',
  ]) {
    assert.equal(isExactSemver(valid), true, `expected valid: ${valid}`);
  }
  for (const invalid of [
    '01.2.3',
    '1.0.0-',
    '1.0.0+',
    '1.0.0-01',
    '1.0.0-a..b',
    '1.0.0+a+b',
  ]) {
    assert.equal(isExactSemver(invalid), false, `expected invalid: ${invalid}`);
  }

  assert.deepEqual(
    resolveNpmInstallCommand('6.2.11', { platform: 'linux', env: {} }),
    {
      command: 'npm',
      args: ['install', '--global', '@knolo/cli@6.2.11', '--ignore-scripts'],
    }
  );

  assert.deepEqual(
    resolveNpmInstallCommand('6.2.11', {
      platform: 'win32',
      execPath: 'C:\\Program Files\\nodejs\\node.exe',
      env: {
        npm_execpath:
          'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js',
      },
    }),
    {
      command: 'C:\\Program Files\\nodejs\\node.exe',
      args: [
        'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js',
        'install',
        '--global',
        '@knolo/cli@6.2.11',
        '--ignore-scripts',
      ],
    }
  );

  assert.deepEqual(
    resolveNpmInstallCommand('6.2.11', {
      platform: 'win32',
      env: { ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
    }),
    {
      command: 'C:\\Windows\\System32\\cmd.exe',
      args: [
        '/d',
        '/s',
        '/c',
        'npm.cmd',
        'install',
        '--global',
        '@knolo/cli@6.2.11',
        '--ignore-scripts',
      ],
    }
  );
});
