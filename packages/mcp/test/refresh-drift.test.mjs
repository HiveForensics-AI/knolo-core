import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createImageRefresh } from '../dist/refresh.js';

const stamp = { size: 7n, mtimeNs: 11n };
const metadata = { ...stamp, isFile: () => true };
const images = Array.from({ length: 25 }, (_, i) => `image-${i}`);

const paths = [...images, 'policy', 'graph'];

async function fixture(
  t,
  check,
  { onReload, config = metadata, mounts = images } = {}
) {
  // Keep the production queue and drift checks. Stub only the stat boundary
  // in this test file's process, with no timing thresholds.
  const original = fs.stat;
  t.after(() => {
    fs.stat = original;
    syncBuiltinESMExports();
  });
  let loaded = false;
  fs.stat = async (file, options) => {
    assert.equal(options.bigint, true);
    if (!loaded) return metadata;
    if (file === 'config') return config;
    return check(file);
  };
  syncBuiltinESMExports();
  const refresh = await createImageRefresh({
    configPath: 'config',
    agentId: 'test',
    pluginConfig: { mounts: mounts.map(() => ({ policyPath: 'policy' })) },
    service: { mountedFiles: () => mounts.map((path) => ({ path, ...stamp })) },
    graphs: new Map(),
    graphPaths: mounts.length > 1 ? ['graph'] : [],
    loadConfig: async () => {
      onReload?.();
      throw new Error('reload requested');
    },
  });
  loaded = true;
  return refresh;
}

test('unchanged mounts overlap stat calls without unbounded fan-out', async (t) => {
  let active = 0;
  let peak = 0;
  const checked = [];
  const refresh = await fixture(t, async (file) => {
    checked.push(file);
    peak = Math.max(peak, ++active);
    await setImmediate();
    active--;
    return metadata;
  });

  await refresh();
  assert.deepEqual(checked, paths);
  assert.ok(peak > 1 && peak <= 8, `peak concurrent stats: ${peak}`);
  assert.equal(active, 0);
});

test('a failed stat drains its batch and a queued refresh can recover', async (t) => {
  let active = 0;
  let failed = false;
  const checked = [];
  const refresh = await fixture(
    t,
    async (file) => {
      checked.push(file);
      if (file === paths[0] && !failed) {
        failed = true;
        throw new Error('missing');
      }
      active++;
      await setImmediate();
      active--;
      return metadata;
    },
    {
      onReload: () =>
        assert.equal(active, 0, 'reload must wait for outstanding stats'),
    }
  );

  const first = refresh();
  const next = refresh();
  await assert.rejects(first, /reload requested/);
  await next;
  const n = checked.length - paths.length;
  assert.ok(n > 1 && n <= 8);
  assert.deepEqual(checked, [...paths.slice(0, n), ...paths]);
  assert.equal(active, 0);
});

test('a changed last file in a partial batch still requests reload', async (t) => {
  const refresh = await fixture(t, async (file) =>
    file === paths.at(-1) ? { ...metadata, mtimeNs: 12n } : metadata
  );
  await assert.rejects(refresh(), /reload requested/);
});

test('config drift skips every old dependency', async (t) => {
  const checked = [];
  const refresh = await fixture(
    t,
    async (file) => {
      checked.push(file);
      return metadata;
    },
    { config: { ...metadata, size: 10n } }
  );
  await assert.rejects(refresh(), /reload requested/);
  assert.deepEqual(checked, []);
});

test('a single image still checks its policy and detects a directory', async (t) => {
  const checked = [];
  const refresh = await fixture(
    t,
    async (file) => {
      checked.push(file);
      return file === 'policy'
        ? { ...metadata, isFile: () => false }
        : metadata;
    },
    { mounts: ['single'] }
  );
  await assert.rejects(refresh(), /reload requested/);
  assert.deepEqual(checked, ['single', 'policy']);
});
