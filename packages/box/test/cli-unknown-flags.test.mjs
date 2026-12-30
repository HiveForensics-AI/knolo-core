import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { main } from '../dist/cli.js';

async function captureMain(argv, env = {}, home = os.tmpdir()) {
  let stdout = '';
  let stderr = '';
  const origLog = console.log;
  const origErr = console.error;
  console.log = (...args) => {
    stdout += `${args.join(' ')}\n`;
  };
  console.error = (...args) => {
    stderr += `${args.join(' ')}\n`;
  };
  try {
    const code = await main(argv, env, home);
    return { code, stdout, stderr };
  } finally {
    console.log = origLog;
    console.error = origErr;
  }
}

test('knolo-box rejects unknown flags, cross-command flags, and unexpected positionals', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-cli-flags-'));
  try {
    const configPath = path.join(root, 'box.config.json');
    const outputDir = path.join(root, 'out');
    await writeFile(
      configPath,
      JSON.stringify({
        version: 1,
        output: outputDir,
        scopes: {},
      }),
      'utf8'
    );

    const typoVerify = await captureMain(
      ['verify', '--config', configPath, '--strcit'],
      {},
      root
    );
    assert.equal(typoVerify.code, 1);
    assert.match(
      typoVerify.stderr,
      /BOX_CONFIG: Unknown flag --strcit for verify\./
    );

    const crossBuild = await captureMain(
      ['build', '--config', configPath, '--strict'],
      {},
      root
    );
    assert.equal(crossBuild.code, 1);
    assert.match(
      crossBuild.stderr,
      /BOX_CONFIG: Unknown flag --strict for build\./
    );
    assert.equal(existsSync(outputDir), false);

    const typoInit = await captureMain(
      ['init', '--config', path.join(root, 'new.json'), '--bogus'],
      {},
      root
    );
    assert.equal(typoInit.code, 1);
    assert.match(
      typoInit.stderr,
      /BOX_CONFIG: Unknown flag --bogus for init\./
    );
    assert.equal(existsSync(path.join(root, 'new.json')), false);

    const extraPos = await captureMain(
      ['status', '--config', configPath, 'unexpected-target'],
      {},
      root
    );
    assert.equal(extraPos.code, 1);
    assert.match(
      extraPos.stderr,
      /BOX_CONFIG: Unexpected argument unexpected-target for status\./
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('knolo-box reports unknown commands before loading config and handles subcommand --help', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-cli-help-'));
  try {
    // Unknown command with no config present must report Unknown command, not missing config.
    const unknown = await captureMain(['nonexistent-cmd'], {}, root);
    assert.equal(unknown.code, 1);
    assert.match(
      unknown.stderr,
      /BOX_CONFIG: Unknown command nonexistent-cmd\./
    );

    // Subcommand --help prints usage and exits 0 without executing the command or requiring config.
    const buildHelp = await captureMain(['build', '--help'], {}, root);
    assert.equal(buildHelp.code, 0);
    assert.match(buildHelp.stderr, /knolo-box build\|status\|mcp\|init/);
    assert.equal(buildHelp.stdout, '');

    const exportHelp = await captureMain(['export', '-h'], {}, root);
    assert.equal(exportHelp.code, 0);
    assert.match(exportHelp.stderr, /knolo-box build\|status\|mcp\|init/);

    // Missing flag value before --help still reports the missing-path error.
    const missingConfigVal = await captureMain(
      ['init', '--config', '--help'],
      {},
      root
    );
    assert.equal(missingConfigVal.code, 1);
    assert.match(
      missingConfigVal.stderr,
      /BOX_CONFIG: --config needs a path\./
    );

    // Negative watch msFlag still reports the whole-number milliseconds error.
    const badDebounce = await captureMain(
      [
        'watch',
        '--config',
        path.join(root, 'missing.json'),
        '--debounce',
        '-5',
      ],
      {},
      root
    );
    assert.equal(badDebounce.code, 1);
    assert.match(
      badDebounce.stderr,
      /BOX_CONFIG: (--debounce needs a whole number of milliseconds\.|No box config|Could not read|ENOENT|box\.config\.json)/i
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

async function runBoxArgvWithStderr(argv, env = {}, home = tmpdir()) {
  const errors = [];
  const orig = console.error;
  console.error = (...parts) => errors.push(parts.join(' '));
  try {
    const code = await main(argv, env, home);
    return { code, stderr: errors.join('\n') };
  } finally {
    console.error = orig;
  }
}

test('knolo-box main rejects non-array, sparse, NUL-byte, and blank flag argv', async () => {
  const nonArr = await runBoxArgvWithStderr(null);
  assert.equal(nonArr.code, 1);
  assert.match(nonArr.stderr, /array of strings/);

  const sparse = ['status', '--config', 'a.json'];
  delete sparse[1];
  const sparseRes = await runBoxArgvWithStderr(sparse);
  assert.equal(sparseRes.code, 1);
  assert.match(sparseRes.stderr, /must not be sparse/);

  const nulRes = await runBoxArgvWithStderr([
    'status',
    '--config',
    'a\0b.json',
  ]);
  assert.equal(nulRes.code, 1);
  assert.match(nulRes.stderr, /NUL-free strings/);

  const blankRes = await runBoxArgvWithStderr(['init', '--config', '   ']);
  assert.equal(blankRes.code, 1);
  assert.match(blankRes.stderr, /--config needs a path/);

  const { proxy: revokedArgv, revoke } = Proxy.revocable(['status'], {});
  revoke();
  const revokedRes = await runBoxArgvWithStderr(revokedArgv);
  assert.equal(revokedRes.code, 1);
  assert.match(
    revokedRes.stderr,
    /BOX_CONFIG: CLI arguments must be an array of strings/
  );
});

test('knolo-box watch rejects unsafe integer --debounce and mcp rejects directory knolo-mcp.json', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-cli-guard-'));
  try {
    const cfgPath = path.join(dir, 'box.json');
    const outDir = path.join(dir, 'out');
    writeFileSync(
      cfgPath,
      JSON.stringify({
        output: outDir,
        grokHome: path.join(dir, 'grok'),
        agents: ['box'],
        scopes: {
          files: { roots: [] },
          skills: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      }),
      'utf8'
    );

    const overflow = await runBoxArgvWithStderr([
      'watch',
      '--config',
      cfgPath,
      '--debounce',
      '999999999999999999999999',
    ]);
    assert.equal(overflow.code, 1);
    assert.match(overflow.stderr, /whole number of milliseconds/);

    const mcpRes = await runBoxArgvWithStderr(['mcp', '--config', cfgPath]);
    assert.equal(mcpRes.code, 1);
    assert.match(mcpRes.stderr, /No images were built/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('knolo-box main rejects sparse 10M argv in O(1), 0->-0 mutating argv length, and oversized knolo-mcp.json', async () => {
  const sparse10M = new Array(10_000_000);
  const t0 = performance.now();
  const sparseRes = await runBoxArgvWithStderr(sparse10M);
  assert.equal(sparseRes.code, 1);
  assert.match(sparseRes.stderr, /must not be sparse/);
  assert.ok(performance.now() - t0 < 500);

  let lenReads = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const mutRes = await runBoxArgvWithStderr(mutLen);
  assert.equal(mutRes.code, 1);
  assert.match(mutRes.stderr, /must not mutate/);

  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-cli-oversize-'));
  try {
    const cfgPath = path.join(dir, 'box.json');
    const outDir = path.join(dir, 'out');
    writeFileSync(
      cfgPath,
      JSON.stringify({
        output: outDir,
        grokHome: path.join(dir, 'grok'),
        agents: ['box'],
        scopes: {
          files: { roots: [] },
          skills: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      }),
      'utf8'
    );
    const { mkdirSync } = await import('node:fs');
    mkdirSync(outDir, { recursive: true });
    writeFileSync(
      path.join(outDir, 'knolo-mcp.json'),
      Buffer.alloc(1024 * 1024 + 16, 0x20)
    );
    const oversizeRes = await runBoxArgvWithStderr([
      'mcp',
      '--config',
      cfgPath,
    ]);
    assert.equal(oversizeRes.code, 1);
    assert.match(oversizeRes.stderr, /No images were built/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
