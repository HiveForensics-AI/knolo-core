import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildBox } from '../dist/index.js';
import { main } from '../dist/cli.js';

async function runCli(argv, home) {
  const stdout = [];
  const stderr = [];
  const origLog = console.log;
  const origErr = console.error;
  console.log = (value) => stdout.push(String(value));
  console.error = (value) => stderr.push(String(value));
  try {
    const code = await main(argv, {}, home);
    return { code, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
  } finally {
    console.log = origLog;
    console.error = origErr;
  }
}

async function setupBuiltBox() {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-cli-args-'));
  const skills = path.join(home, 'skills', 'demo');
  await mkdir(skills, { recursive: true });
  await writeFile(path.join(skills, 'SKILL.md'), 'Demo skill note.\n');
  const output = path.join(home, 'out');
  const config = {
    output,
    grokHome: path.join(home, 'grok'),
    agents: ['box'],
    scopes: {
      files: { roots: [] },
      skills: { roots: [path.join(home, 'skills')] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  await buildBox(config);
  const configPath = path.join(home, 'box.json');
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
  return { home, configPath };
}

test('rejects unknown flags, misspelled flags, cross-command flags, and stray positionals', async () => {
  const { home, configPath } = await setupBuiltBox();
  try {
    const typoVerify = await runCli(
      ['verify', '--config', configPath, '--stric'],
      home
    );
    assert.equal(typoVerify.code, 1);
    assert.match(
      typoVerify.stderr,
      /BOX_CONFIG: Unknown option --stric for verify/
    );

    const crossCommand = await runCli(
      ['build', '--config', configPath, '--strict'],
      home
    );
    assert.equal(crossCommand.code, 1);
    assert.match(
      crossCommand.stderr,
      /BOX_CONFIG: Unknown option --strict for build/
    );

    const typoExport = await runCli(
      [
        'export',
        '--config',
        configPath,
        '--out',
        path.join(home, 'exp'),
        '--license',
        'Apache-2.0',
        '--allow-privte',
      ],
      home
    );
    assert.equal(typoExport.code, 1);
    assert.match(
      typoExport.stderr,
      /BOX_CONFIG: Unknown option --allow-privte for export/
    );

    const strayPositional = await runCli(
      ['status', '--config', configPath, 'extra-arg'],
      home
    );
    assert.equal(strayPositional.code, 1);
    assert.match(
      strayPositional.stderr,
      /BOX_CONFIG: Unexpected argument extra-arg for status/
    );

    const missingScopeValue = await runCli(
      [
        'export',
        '--config',
        configPath,
        '--out',
        path.join(home, 'exp'),
        '--license',
        'Apache-2.0',
        '--scope',
      ],
      home
    );
    assert.equal(missingScopeValue.code, 1);
    assert.match(missingScopeValue.stderr, /BOX_CONFIG: --scope needs a value/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('rejects unknown commands (including Object.prototype names) before loading config', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-cli-unknown-'));
  try {
    for (const cmd of ['bogus', 'constructor', 'toString']) {
      const result = await runCli(
        [cmd, '--config', path.join(home, 'does-not-exist.json')],
        home
      );
      assert.equal(result.code, 1);
      assert.match(
        result.stderr,
        new RegExp(`BOX_CONFIG: Unknown command ${cmd}`)
      );
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('rejects unsafe integer watch durations before loading config', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-cli-ms-'));
  try {
    const huge = await runCli(
      [
        'watch',
        '--config',
        path.join(home, 'missing.json'),
        '--debounce',
        '99999999999999999999999',
      ],
      home
    );
    assert.equal(huge.code, 1);
    assert.match(
      huge.stderr,
      /BOX_CONFIG: --debounce needs a whole number of milliseconds/
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('supports subcommand --help/-h without masking missing --config values', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-cli-help-'));
  try {
    const buildHelp = await runCli(['build', '--help'], home);
    assert.equal(buildHelp.code, 0);
    assert.equal(buildHelp.stdout, '');
    assert.match(buildHelp.stderr, /knolo-box build\|status\|mcp\|init/);

    const exportShortHelp = await runCli(['export', '-h'], home);
    assert.equal(exportShortHelp.code, 0);
    assert.match(exportShortHelp.stderr, /knolo-box build\|status\|mcp\|init/);

    const missingConfigValue = await runCli(
      ['build', '--config', '--help'],
      home
    );
    assert.equal(missingConfigValue.code, 1);
    assert.match(
      missingConfigValue.stderr,
      /BOX_CONFIG: --config needs a path/
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('validates single-dash values still work for value flags', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-cli-dash-'));
  const configPath = path.join(home, 'box.json');
  try {
    const result = await runCli(
      [
        'init',
        '--config',
        configPath,
        '--tolerant',
        '--agent',
        '-custom-agent',
      ],
      home
    );
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.agentId, '-custom-agent');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
