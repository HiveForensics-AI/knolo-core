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

test('core-load-hook normalizes percent-encoding and Windows %3A, blocks escapes/bad epochs, and avoids synthesizing format', async () => {
  const { resolve } = await import('../bin/core-load-hook.mjs');

  // Percent-encoding hex-case difference and Windows %3A still propagate knolo-epoch.
  const hexCase = await resolve(
    './a.js',
    { parentURL: 'file:///repo/%e8%b5%8f/packages/core/dist/index.js?knolo-epoch=7' },
    async () => ({ url: 'file:///repo/%E8%B5%8F/packages/core/dist/a.js' })
  );
  assert.equal(hexCase.url, 'file:///repo/%E8%B5%8F/packages/core/dist/a.js?knolo-epoch=7');
  assert.equal(Object.prototype.hasOwnProperty.call(hexCase, 'format'), false);

  const winEncoded = await resolve(
    './a.js',
    { parentURL: 'file:///C%3A/repo/packages/core/dist/index.js?knolo-epoch=7' },
    async () => ({ url: 'file:///c:/repo/packages/core/dist/a.js' })
  );
  assert.equal(winEncoded.url, 'file:///c:/repo/packages/core/dist/a.js?knolo-epoch=7');

  // Encoded path escape (%2f) and bare /dist/ directory are NOT tagged.
  const escaped = await resolve(
    './x.js',
    { parentURL: 'file:///repo/packages/core/dist/index.js?knolo-epoch=7' },
    async () => ({ url: 'file:///repo/packages/core/dist/..%2foutside.js' })
  );
  assert.equal(escaped.url, 'file:///repo/packages/core/dist/..%2foutside.js');

  const bareDir = await resolve(
    './',
    { parentURL: 'file:///repo/packages/core/dist/index.js?knolo-epoch=7' },
    async () => ({ url: 'file:///repo/packages/core/dist/' })
  );
  assert.equal(bareDir.url, 'file:///repo/packages/core/dist/');

  // Duplicate knolo-epoch params on child are normalized to a single epoch.
  const dupChild = await resolve(
    './a.js',
    { parentURL: 'file:///repo/packages/core/dist/index.js?knolo-epoch=7' },
    async () => ({ url: 'file:///repo/packages/core/dist/a.js?knolo-epoch=7&knolo-epoch=999' })
  );
  assert.equal(dupChild.url, 'file:///repo/packages/core/dist/a.js?knolo-epoch=7');

  // Invalid or multiple parent epochs and inherited parentURL are ignored.
  for (const badParent of [
    'file:///repo/packages/core/dist/index.js?knolo-epoch=evil',
    'file:///repo/packages/core/dist/index.js?knolo-epoch=0',
    'file:///repo/packages/core/dist/index.js?knolo-epoch=7&knolo-epoch=8',
  ]) {
    const res = await resolve(
      './a.js',
      { parentURL: badParent },
      async () => ({ url: 'file:///repo/packages/core/dist/a.js' })
    );
    assert.equal(res.url, 'file:///repo/packages/core/dist/a.js');
  }

  const inheritedCtx = Object.create({
    parentURL: 'file:///repo/packages/core/dist/index.js?knolo-epoch=7',
  });
  const inhRes = await resolve(
    './a.js',
    inheritedCtx,
    async () => ({ url: 'file:///repo/packages/core/dist/a.js' })
  );
  assert.equal(inhRes.url, 'file:///repo/packages/core/dist/a.js');
});
