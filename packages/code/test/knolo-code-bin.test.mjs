import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const binPath = path.resolve(here, '../bin/knolo-code.mjs');

test('knolo-code bin exports runCli that writes unexpected rejection errors to stderr', async () => {
  const mod = await import('../bin/knolo-code.mjs');
  assert.equal(typeof mod.runCli, 'function');

  const errs = [];
  const code = await mod.runCli(
    ['status'],
    async () => {
      throw new Error('unexpected runtime failure');
    },
    (chunk) => errs.push(chunk)
  );
  assert.equal(code, 1);
  assert.match(errs.join(''), /unexpected runtime failure/);
});

test('knolo-code bin reports non-Error rejections and preserves normal exit codes', async () => {
  const mod = await import('../bin/knolo-code.mjs');
  const errs = [];
  const code = await mod.runCli(
    ['status'],
    async () => {
      throw 'raw failure string';
    },
    (chunk) => errs.push(chunk)
  );
  assert.equal(code, 1);
  assert.match(errs.join(''), /raw failure string/);

  const okCode = await mod.runCli(
    ['--help'],
    async () => 0,
    () => {}
  );
  assert.equal(okCode, 0);

  const help = spawnSync(process.execPath, [binPath, '--help'], {
    encoding: 'utf8',
  });
  assert.equal(help.status, 0);
  assert.match(help.stderr, /knolo-code <command>/);
});
