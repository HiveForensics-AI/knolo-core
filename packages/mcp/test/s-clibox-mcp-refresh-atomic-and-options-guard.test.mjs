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
  const rejected = Promise.reject(new Error('silent'));
  rejected.catch(() => {});
  const strippedRejected = Object.setPrototypeOf(rejected, null);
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

test('createImageRefresh rejects stripped URL/URLSearchParams/DOMException, sparse 10M arrays, 0->-0 length mutation, revoked service/graphs, and throwing getters', async () => {
  const base = {
    configPath: 'cfg.json',
    agentId: 'agent-1',
    loadConfig: async () => ({}),
    service: { mountedFiles: () => [], reload: async () => {} },
    graphs: new Map(),
    pluginConfig: { mounts: [], auditDir: tmpdir() },
    graphPaths: [],
  };
  const exotics = [
    Object.setPrototypeOf(new URL('https://example.com'), null),
    Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    Object.setPrototypeOf(new DOMException('boom'), null),
    Object.setPrototypeOf(new DOMException('boom'), Object.prototype),
  ];
  for (const exotic of exotics) {
    await assert.rejects(
      () => createImageRefresh(exotic),
      (err) => err?.code === 'IMAGE_INVALID' && /plain object/.test(err.message)
    );
    await assert.rejects(
      () => createImageRefresh({ ...base, pluginConfig: exotic }),
      (err) => err?.code === 'IMAGE_INVALID' && /plain object/.test(err.message)
    );
  }

  const sparse10M = new Array(10_000_000);
  const t0 = performance.now();
  await assert.rejects(
    () => createImageRefresh({ ...base, graphPaths: sparse10M }),
    (err) =>
      err?.code === 'IMAGE_INVALID' && /must not be sparse/.test(err.message)
  );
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
  await assert.rejects(
    () => createImageRefresh({ ...base, graphPaths: mutLen }),
    (err) => err?.code === 'IMAGE_INVALID' && /length changed/.test(err.message)
  );

  const revSvc = Proxy.revocable({}, {});
  revSvc.revoke();
  await assert.rejects(
    () => createImageRefresh({ ...base, service: revSvc.proxy }),
    (err) =>
      err?.code === 'IMAGE_INVALID' &&
      /mountedFiles and reload/.test(err.message)
  );

  const fakeMap = Object.create(Map.prototype);
  await assert.rejects(
    () => createImageRefresh({ ...base, graphs: fakeMap }),
    (err) =>
      err?.code === 'IMAGE_INVALID' && /graphs must be a Map/.test(err.message)
  );

  const throwingOpts = {
    ...base,
    get configPath() {
      throw new Error('boom');
    },
  };
  await assert.rejects(
    () => createImageRefresh(throwingOpts),
    (err) => err?.code === 'IMAGE_INVALID'
  );
});
