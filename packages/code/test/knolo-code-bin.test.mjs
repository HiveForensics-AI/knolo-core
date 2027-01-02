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

test('knolo-code bin reports non-Error, null-proto, revoked-Proxy, and throwing-getter rejections safely', async () => {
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

  const symErrs = [];
  const symCode = await mod.runCli(
    ['status'],
    async () => {
      throw Symbol('boom');
    },
    (chunk) => symErrs.push(chunk)
  );
  assert.equal(symCode, 1);
  assert.match(symErrs.join(''), /Symbol\(boom\)/);

  const nullProtoErrs = [];
  const nullProtoCode = await mod.runCli(
    ['status'],
    async () => {
      throw Object.create(null);
    },
    (chunk) => nullProtoErrs.push(chunk)
  );
  assert.equal(nullProtoCode, 1);
  assert.match(nullProtoErrs.join(''), /Unexpected error/);

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const revokedErrs = [];
  const revokedCode = await mod.runCli(
    ['status'],
    async () => {
      throw revoked.proxy;
    },
    (chunk) => revokedErrs.push(chunk)
  );
  assert.equal(revokedCode, 1);
  assert.match(revokedErrs.join(''), /Unexpected error/);

  const throwingMsg = new Error('hidden');
  Object.defineProperty(throwingMsg, 'message', {
    get() {
      throw new TypeError('message-trap');
    },
  });
  const trapErrs = [];
  const trapCode = await mod.runCli(
    ['status'],
    async () => {
      throw throwingMsg;
    },
    (chunk) => trapErrs.push(chunk)
  );
  assert.equal(trapCode, 1);
  assert.match(trapErrs.join(''), /Unexpected error/);

  const okCode = await mod.runCli(
    ['--help'],
    async () => 0,
    () => {}
  );
  assert.equal(okCode, 0);

  const negZeroCode = await mod.runCli(
    ['--help'],
    async () => -0,
    () => {}
  );
  assert.equal(negZeroCode, 1);

  const help = spawnSync(process.execPath, [binPath, '--help'], {
    encoding: 'utf8',
  });
  assert.equal(help.status, 0);
  assert.match(help.stderr, /knolo-code <command>/);
});
