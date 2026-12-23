import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createImageRefresh } from '../dist/refresh.js';

test('createImageRefresh rejects prototype-stripped errors, sparse graphPaths, NUL configPath, and invalid service', async () => {
  const strippedErr = Object.setPrototypeOf(new Error('x'), null);
  await assert.rejects(() => createImageRefresh(strippedErr), /plain object/);

  const base = {
    configPath: 'cfg.json',
    agentId: 'agent-1',
    loadConfig: async () => ({}),
    service: { mountedFiles: () => [], reload: async () => {} },
    graphs: new Map(),
    pluginConfig: { mounts: [], auditDir: tmpdir() },
    graphPaths: [],
  };

  await assert.rejects(
    () => createImageRefresh({ ...base, configPath: 'cfg\0.json' }),
    /NUL-free path/
  );

  const sparse = ['a.json'];
  delete sparse[0];
  await assert.rejects(
    () => createImageRefresh({ ...base, graphPaths: sparse }),
    /must not be sparse/
  );

  await assert.rejects(
    () => createImageRefresh({ ...base, service: {} }),
    /mountedFiles and reload/
  );

  // Revoked Proxy and prototype-stripped WeakRef/FinalizationRegistry/Promise fail closed.
  const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable(base, {});
  revokeOpts();
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
  const strippedRejected = Object.setPrototypeOf(
    Promise.reject(new Error('silent')),
    null
  );
  Promise.prototype.then.call(
    strippedRejected,
    () => {},
    () => {}
  );
  for (const badOpts of [
    revokedOpts,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
    strippedRejected,
  ]) {
    await assert.rejects(
      () => createImageRefresh(badOpts),
      (err) => err?.code === 'IMAGE_INVALID' && /plain object/.test(err.message)
    );
  }

  const { proxy: revokedPaths, revoke: revokePaths } = Proxy.revocable([], {});
  revokePaths();
  await assert.rejects(
    () => createImageRefresh({ ...base, graphPaths: revokedPaths }),
    (err) =>
      err?.code === 'IMAGE_INVALID' && /must be an array/.test(err.message)
  );
});

test('createImageRefresh updates graphs map immediately after service.reload even if post-reload stat fails', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-mcp-refresh-sync-'));
  try {
    const cfgPath = path.join(dir, 'knolo-mcp.json');
    const policyPath = path.join(dir, 'policy.json');
    writeFileSync(cfgPath, '{}', 'utf8');
    writeFileSync(policyPath, '{}', 'utf8');

    const graphs = new Map([['old-mount', { mountId: 'old-mount' }]]);
    const service = {
      mountedFiles: () => [],
      reload: async () => {
        // Simulate config vanishing right during reload so post-reload fallback stat fails.
      },
    };
    const refresh = await createImageRefresh({
      configPath: cfgPath,
      agentId: 'mcp',
      loadConfig: async () => {
        return {
          agentId: 'mcp',
          auditDir: dir,
          maxHits: 5,
          mounts: [
            {
              id: 'm1',
              path: path.join(dir, 'missing.knolo'),
              sha256: 'a'.repeat(64),
              stateRoot: `sha256-${'b'.repeat(64)}`,
              policyPath: path.join(dir, 'vanished-policy.json'),
              agents: ['mcp'],
              principal: 'reader',
            },
          ],
        };
      },
      service,
      graphs,
      pluginConfig: { mounts: [{ policyPath }], auditDir: dir },
      graphPaths: [],
    });

    // Trigger drift by removing config file before refresh
    unlinkSync(cfgPath);
    await assert.rejects(() => refresh(), /Could not stat/);
    // Even though post-reload fallback stat failed, stale old graph was cleared in sync with service.reload!
    assert.equal(graphs.size, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
