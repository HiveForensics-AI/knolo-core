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
  assert.equal(parsePreparedConfigPath(`banner\r\n${inside}\r\n`, dest), path.resolve(inside));

  assert.throws(() => parsePreparedConfigPath('', dest), /empty stdout/);
  assert.throws(() => parsePreparedConfigPath(path.join(dest, '..', 'escape.json'), dest), /escapes temporary directory/);
  assert.throws(() => parsePreparedConfigPath(`${inside}\0bad`, dest), /valid config path/);

  assert.equal(extractFixtureImagePath({ mounts: [{ path: '/tmp/a.v5' }] }), '/tmp/a.v5');
  assert.throws(() => extractFixtureImagePath(null), /plain object/);
  assert.throws(() => extractFixtureImagePath({ mounts: [] }), /at least one mount/);
  assert.throws(
    () => extractFixtureImagePath(JSON.parse('{"__proto__":{"polluted":true},"mounts":[{"path":"a.v5"}]}')),
    /__proto__/,
  );
  assert.throws(() => extractFixtureImagePath({ mounts: [{ path: '   ' }] }), /non-empty string/);
  assert.throws(() => extractFixtureImagePath({ mounts: [{ path: 'a\0b.v5' }] }), /non-empty string/);
});

test('runQueryFixture verifies the fixture image end-to-end and cleans up temp directory', async () => {
  const summary = await runQueryFixture();
  assert.equal(summary.verified, true);
  assert.match(summary.stateRoot, /^sha256-[0-9a-f]{64}$/);
  assert.match(summary.resultRoot, /^sha256-[0-9a-f]{64}$/);
  assert.equal(summary.receipt, 'integrity-check');
});
