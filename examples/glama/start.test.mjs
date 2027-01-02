import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildGlamaConfig, defaultAuditDir } from './start.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'start.mjs');

test('defaultAuditDir uses os.tmpdir() instead of hardcoded /tmp', () => {
  assert.equal(defaultAuditDir(), path.join(os.tmpdir(), 'knolo-audit'));
});

test('buildGlamaConfig validates pins.sha256 and pins.stateRoot', () => {
  for (const badPins of [
    null,
    [],
    {},
    { sha256: 'abc', stateRoot: '' },
    { sha256: '   ', stateRoot: 'sha256-123' },
    Object.create({ sha256: 'deadbeef', stateRoot: 'sha256-cafebabe' }),
  ]) {
    assert.throws(
      () =>
        buildGlamaConfig({
          here: HERE,
          auditDir: defaultAuditDir(),
          pins: badPins,
        }),
      /pins\.json/i
    );
  }
  const cfg = buildGlamaConfig({
    here: HERE,
    auditDir: defaultAuditDir(),
    pins: { sha256: 'deadbeef', stateRoot: 'sha256-cafebabe' },
  });
  assert.equal(cfg.auditDir, path.join(os.tmpdir(), 'knolo-audit'));
  assert.equal(cfg.mounts[0].sha256, 'deadbeef');
  assert.equal(cfg.mounts[0].stateRoot, 'sha256-cafebabe');
});

test('buildGlamaConfig fails closed on revoked Proxy and throwing getters', () => {
  const { proxy: revokedPins, revoke: revokePins } = Proxy.revocable({}, {});
  revokePins();
  assert.throws(
    () =>
      buildGlamaConfig({
        here: HERE,
        auditDir: defaultAuditDir(),
        pins: revokedPins,
      }),
    /pins\.json/i
  );

  const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable({}, {});
  revokeOpts();
  assert.throws(() => buildGlamaConfig(revokedOpts), /pins\.json/i);
  assert.throws(() => buildGlamaConfig(new Date()), /pins\.json/i);
  assert.throws(
    () =>
      buildGlamaConfig({
        here: HERE,
        auditDir: defaultAuditDir(),
        pins: new Date(),
      }),
    /pins\.json/i
  );

  const throwingPins = {
    get sha256() {
      throw new Error('boom');
    },
    stateRoot: 'sha256-cafebabe',
  };
  assert.throws(
    () =>
      buildGlamaConfig({
        here: HERE,
        auditDir: defaultAuditDir(),
        pins: throwingPins,
      }),
    /pins\.json/i
  );
});

test('start.mjs CLI handles --help and rejects unexpected arguments without spawning server', () => {
  const helpRes = spawnSync(process.execPath, [SCRIPT, '--help'], {
    encoding: 'utf8',
  });
  assert.equal(helpRes.status, 0, helpRes.stderr);
  assert.match(helpRes.stdout, /Usage:/);

  const badRes = spawnSync(process.execPath, [SCRIPT, '--unknown'], {
    encoding: 'utf8',
  });
  assert.notEqual(badRes.status, 0);
  assert.match(badRes.stderr, /Usage:/);
});
