import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { runMountCli } from '../bin/mount.mjs';

const NOOP = () => {};

test('runMountCli rejects non-array, sparse 10M, -0 length, mutating, NUL-byte, duplicate, blank, short-flag, and revoked-Proxy argv', async () => {
  await assert.rejects(() => runMountCli(null), /array of strings/);

  const sparse = ['list', '--config', 'a.json'];
  delete sparse[1];
  await assert.rejects(() => runMountCli(sparse), /must be strings/);

  const sparseHuge = [];
  sparseHuge.length = 10_000_000;
  await assert.rejects(() => runMountCli(sparseHuge), /must be strings/);

  const negZeroLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(() => runMountCli(negZeroLen), /array of strings/);

  const mutating = new Proxy(['list', '--config', 'a.json'], {
    get(target, prop, receiver) {
      if (prop === '0') target.push('extra');
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(() => runMountCli(mutating), /must not mutate/);

  await assert.rejects(
    () => runMountCli(['list', '--config', 'a\0b.json']),
    /NUL bytes/
  );
  await assert.rejects(
    () => runMountCli(['list', '--config', '   ']),
    /--config requires a value/
  );
  await assert.rejects(
    () => runMountCli(['list', '--config', 'a.json', '--config', 'b.json']),
    /Duplicate option --config/
  );
  await assert.rejects(
    () => runMountCli(['list', '-x', '--config', 'a.json']),
    /Unknown option -x/
  );

  const { proxy: revokedArgs, revoke } = Proxy.revocable(['list'], {});
  revoke();
  await assert.rejects(
    () => runMountCli(revokedArgs),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      /array of strings/.test(error.message)
  );
});

test('runMountCli rejects exotic, prototype-stripped, revoked-Proxy, and throwing-getter options', async () => {
  const { proxy: revokedOpts, revoke } = Proxy.revocable({}, {});
  revoke();
  const strippedRejected = Object.setPrototypeOf(
    Promise.reject(new Error('silent')),
    null
  );
  Promise.prototype.then.call(strippedRejected, NOOP, NOOP);
  const crossRealmWeakRef = Object.setPrototypeOf(
    vm.runInNewContext('new WeakRef({})'),
    null
  );
  const crossRealmRejected = Object.setPrototypeOf(
    vm.runInNewContext('Promise.reject(new Error("xr"))'),
    null
  );
  Promise.prototype.then.call(crossRealmRejected, NOOP, NOOP);
  const throwingOpts = {
    get cwd() {
      throw new Error('boom');
    },
  };

  for (const badOpts of [
    null,
    [],
    revokedOpts,
    throwingOpts,
    Object.setPrototypeOf(new Error('x'), null),
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(NOOP), null),
    Object.setPrototypeOf(new URL('https://example.com'), null),
    Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
    Object.setPrototypeOf(Promise.resolve(1), null),
    strippedRejected,
    crossRealmWeakRef,
    crossRealmRejected,
    Object.defineProperty({}, Symbol.toStringTag, { value: 'Object' }),
  ]) {
    await assert.rejects(
      () => runMountCli(['list', '--config', 'a.json'], badOpts),
      /Mount options must be a plain object/
    );
  }
});

test('runMountCli rejects config JSON containing own __proto__ keys and avoids Error.isError', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-mount-proto-'));
  try {
    const cfg = path.join(dir, 'knolo-mcp.json');
    writeFileSync(cfg, '{"__proto__":{"polluted":true},"mounts":[]}', 'utf8');
    await assert.rejects(
      () => runMountCli(['list', '--config', cfg], { cwd: dir }),
      /invalid JSON/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const src = readFileSync(
    new URL('../bin/mount.mjs', import.meta.url),
    'utf8'
  );
  assert.equal(src.includes('Error.isError'), false);
});
