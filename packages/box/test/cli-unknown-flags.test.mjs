import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { buildBox } = await import('../dist/index.js');
const { main } = await import('../dist/cli.js');

async function setup() {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-cli-flags-'));
  const grok = path.join(home, 'grok');
  const topicDir = path.join(grok, 'memory-v2', 'topics');
  await mkdir(topicDir, { recursive: true });
  const notePath = path.join(topicDir, 'note.md');
  await writeFile(notePath, 'CLI_FLAGS_PHRASE stays pinned.\n');
  const config = {
    output: path.join(home, 'out'),
    grokHome: grok,
    agents: ['box'],
    scopes: {
      files: { roots: [] },
      skills: { roots: [] },
      memory: { roots: [path.join(grok, 'memory-v2')] },
      transcripts: { roots: [] },
    },
  };
  const configPath = path.join(home, 'box.config.json');
  await writeFile(configPath, JSON.stringify(config));
  await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
  return { home, configPath, notePath };
}

async function runMain(argv, home) {
  const log = console.log;
  const error = console.error;
  const out = [];
  const errs = [];
  console.log = (line) => out.push(String(line));
  console.error = (line) => errs.push(String(line));
  try {
    const code = await main(argv, {}, home);
    return { code, out: out.join('\n'), errs: errs.join('\n') };
  } finally {
    console.log = log;
    console.error = error;
  }
}

test('a misspelled --strict fails closed instead of passing relaxed', async () => {
  const { home, configPath, notePath } = await setup();
  try {
    await writeFile(notePath, 'CLI_FLAGS_PHRASE changed after build.\n');
    const strict = await runMain(
      ['verify', '--strict', '--config', configPath],
      home
    );
    assert.equal(strict.code, 1);
    const typo = await runMain(
      ['verify', '--strictt', '--config', configPath],
      home
    );
    assert.equal(typo.code, 1);
    assert.match(typo.errs, /Unknown flag --strictt for verify/);
    assert.doesNotMatch(typo.out, /"ok": true/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('unknown, misplaced, and positional arguments are rejected', async () => {
  const { home, configPath } = await setup();
  try {
    const cases = [
      [['verify', '--bogus-flag', '--config', configPath], /Unknown flag/],
      [['status', '--strict', '--config', configPath], /Unknown flag/],
      [['verify', '--allow-private', '--config', configPath], /Unknown flag/],
      [
        [
          'export',
          '--scopes',
          'memory',
          '--config',
          configPath,
          '--license',
          'Apache-2.0',
        ],
        /Unknown flag --scopes for export/,
      ],
      [['status', '--config', configPath, 'extra'], /Unexpected argument/],
      [['init', '--config', configPath, '--bogus'], /Unknown flag/],
      [['build', '--config'], /--config needs a path/],
      [['bogus-command', '--config', configPath], /Unknown command/],
      [
        ['watch', '--config', configPath, '--debounce', '99999999999999999999'],
        /whole number/,
      ],
    ];
    for (const [argv, pattern] of cases) {
      const result = await runMain(argv, home);
      assert.equal(result.code, 1, argv.join(' '));
      assert.match(result.errs, pattern, argv.join(' '));
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('valid invocations and --help still work', async () => {
  const { home, configPath } = await setup();
  try {
    assert.equal(
      (await runMain(['verify', '--config', configPath], home)).code,
      0
    );
    assert.equal(
      (await runMain(['status', '--config', configPath], home)).code,
      0
    );
    const help = await runMain(['verify', '--help'], home);
    assert.equal(help.code, 0);
    assert.match(help.errs, /knolo-box/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('duplicate boolean flags are rejected', async () => {
  const { home, configPath } = await setup();
  try {
    for (const argv of [
      ['verify', '--config', configPath, '--strict', '--strict'],
      [
        'export',
        '--config',
        configPath,
        '--out',
        home,
        '--license',
        'MIT',
        '--allow-private',
        '--allow-private',
      ],
    ]) {
      const result = await runMain(argv, home);
      assert.equal(result.code, 1, argv.join(' '));
      assert.match(result.errs, /Duplicate flag/, argv.join(' '));
    }
    // A single boolean still works.
    assert.equal(
      (await runMain(['verify', '--config', configPath, '--strict'], home))
        .code,
      0
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
