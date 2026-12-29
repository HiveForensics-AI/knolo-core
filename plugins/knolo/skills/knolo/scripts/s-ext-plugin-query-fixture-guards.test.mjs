import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  extractFixtureImagePath,
  npmSpawnSpec,
  parsePreparedConfigPath,
  runQueryFixture,
} from './query-fixture.mjs';

test('npmSpawnSpec selects npm.cmd with shell on win32 and npm without shell elsewhere', () => {
  assert.deepEqual(npmSpawnSpec('win32'), { command: 'npm.cmd', shell: true });
  assert.deepEqual(npmSpawnSpec('linux'), { command: 'npm', shell: false });
  assert.deepEqual(npmSpawnSpec('darwin'), { command: 'npm', shell: false });
});

test('parsePreparedConfigPath and extractFixtureImagePath reject traversal, NUL, empty, and __proto__ inputs', () => {
  const dest = path.join(os.tmpdir(), 'knolo-fixture-test-root');
  const inside = path.join(dest, 'config.json');
  assert.equal(
    parsePreparedConfigPath(`banner\r\n${inside}\r\n`, dest),
    path.resolve(inside)
  );

  assert.throws(() => parsePreparedConfigPath('', dest), /empty stdout/);
  assert.throws(
    () => parsePreparedConfigPath(path.join(dest, '..', 'escape.json'), dest),
    /escapes temporary directory/
  );
  assert.throws(
    () => parsePreparedConfigPath(`${inside}\0bad`, dest),
    /valid config path/
  );

  assert.equal(
    extractFixtureImagePath({ mounts: [{ path: '/tmp/a.v5' }] }),
    '/tmp/a.v5'
  );
  assert.throws(() => extractFixtureImagePath(null), /plain object/);
  assert.throws(
    () => extractFixtureImagePath({ mounts: [] }),
    /at least one mount/
  );
  assert.throws(
    () =>
      extractFixtureImagePath(
        JSON.parse('{"__proto__":{"polluted":true},"mounts":[{"path":"a.v5"}]}')
      ),
    /__proto__/
  );
  assert.throws(
    () => extractFixtureImagePath({ mounts: [{ path: '   ' }] }),
    /non-empty string/
  );
  assert.throws(
    () => extractFixtureImagePath({ mounts: [{ path: 'a\0b.v5' }] }),
    /non-empty string/
  );

  const validCfg = { mounts: [{ path: '/tmp/a.v5' }] };
  const validMount = { path: '/tmp/a.v5' };
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  for (const exotic of [
    Object.assign(Object.setPrototypeOf(new Error('x'), null), validCfg),
    Object.assign(Object.setPrototypeOf(new Date(), null), validCfg),
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), validCfg),
    Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      validCfg
    ),
    Object.assign(Object.setPrototypeOf(Promise.resolve(), null), validCfg),
    Object.assign(Object.setPrototypeOf(rejected, null), validCfg),
    revoked.proxy,
  ]) {
    assert.throws(
      () => extractFixtureImagePath(exotic),
      /fixture config must be a plain object/
    );
  }
  assert.throws(
    () => extractFixtureImagePath({ mounts: revoked.proxy }),
    /fixture config must contain at least one mount/
  );
  for (const exoticMount of [
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), validMount),
    Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      validMount
    ),
    Object.assign(Object.setPrototypeOf(Promise.resolve(), null), validMount),
    revoked.proxy,
  ]) {
    assert.throws(
      () => extractFixtureImagePath({ mounts: [exoticMount] }),
      /fixture config mount\[0\] must be a plain object/
    );
  }
});

test('runQueryFixture verifies the fixture image end-to-end and cleans up temp directory', async () => {
  const summary = await runQueryFixture();
  assert.equal(summary.verified, true);
  assert.match(summary.stateRoot, /^sha256-[0-9a-f]{64}$/);
  assert.match(summary.resultRoot, /^sha256-[0-9a-f]{64}$/);
  assert.equal(summary.receipt, 'integrity-check');
});

test('extractFixtureImagePath guards hostile array proxies and sparse arrays without hanging', () => {
  const throwingArrayProxy = new Proxy([{ path: '/tmp/a.v5' }], {
    getOwnPropertyDescriptor() {
      throw new Error('hostile descriptor');
    },
  });
  assert.throws(
    () => extractFixtureImagePath({ mounts: throwingArrayProxy }),
    /fixture config must contain at least one mount/
  );

  const sparse = [];
  sparse[10_000_000] = { path: '/tmp/a.v5' };
  const started = Date.now();
  assert.throws(
    () => extractFixtureImagePath({ mounts: sparse }),
    /fixture config must contain at least one mount/
  );
  assert.ok(
    Date.now() - started < 2_000,
    'sparse array check must stay bounded'
  );

  const throwingMountsCfg = {};
  Object.defineProperty(throwingMountsCfg, 'mounts', {
    enumerable: true,
    get() {
      throw new Error('hostile mounts getter');
    },
  });
  assert.throws(
    () => extractFixtureImagePath(throwingMountsCfg),
    /fixture config must contain at least one mount/
  );
});
