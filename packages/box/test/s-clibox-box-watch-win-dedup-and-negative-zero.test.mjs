import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { watchBox, watchRoots } from '../dist/watch.js';

function makeConfig(roots) {
  return {
    output: path.resolve('out'),
    grokHome: path.resolve('grok'),
    agents: ['box'],
    scopes: {
      files: { roots },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
}

test('watchBox rejects -0 debounceMs and intervalMs', async () => {
  const cfg = makeConfig([]);
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    () => watchBox(cfg, { debounceMs: -0, signal: controller.signal }),
    /BOX_CONFIG|--debounce/
  );
  await assert.rejects(
    () => watchBox(cfg, { intervalMs: -0, signal: controller.signal }),
    /BOX_CONFIG|--interval/
  );
});

test('watchRoots validates config, rejects sparse/NUL roots, and deduplicates case-insensitively on Windows', () => {
  assert.throws(() => watchRoots(null), /Box config must be an object/);
  assert.throws(() => watchRoots(makeConfig(['bad\0root'])), /NUL-free path/);

  const sparse = ['a', , 'b'];
  assert.throws(() => watchRoots(makeConfig(sparse)), /must not be sparse/);

  if (process.platform === 'win32') {
    const base = path.resolve('KnoloWatchCaseDir');
    const deduped = watchRoots(
      makeConfig([base, base.toLowerCase(), base.toUpperCase()])
    );
    assert.equal(deduped.length, 1);
  }

  // Revoked Proxy at config, scopes, scope, or roots fails closed with BOX_CONFIG.
  const { proxy: revokedConfig, revoke: revokeConfig } = Proxy.revocable(
    makeConfig([]),
    {}
  );
  revokeConfig();
  assert.throws(
    () => watchRoots(revokedConfig),
    (err) => err?.code === 'BOX_CONFIG'
  );

  const { proxy: revokedScopes, revoke: revokeScopes } = Proxy.revocable(
    makeConfig([]).scopes,
    {}
  );
  revokeScopes();
  assert.throws(
    () => watchRoots({ ...makeConfig([]), scopes: revokedScopes }),
    (err) => err?.code === 'BOX_CONFIG'
  );

  const { proxy: revokedScope, revoke: revokeScope } = Proxy.revocable(
    { roots: [] },
    {}
  );
  revokeScope();
  assert.throws(
    () =>
      watchRoots({
        ...makeConfig([]),
        scopes: { ...makeConfig([]).scopes, files: revokedScope },
      }),
    (err) => err?.code === 'BOX_CONFIG'
  );

  const { proxy: revokedRoots, revoke: revokeRoots } = Proxy.revocable([], {});
  revokeRoots();
  assert.throws(
    () => watchRoots(makeConfig(revokedRoots)),
    (err) => err?.code === 'BOX_CONFIG'
  );

  // Exotic built-ins, prototype-stripped Error/WeakRef/FinalizationRegistry, and custom prototypes fail closed.
  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    makeConfig([])
  );
  const spoofedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    makeConfig([]),
    { [Symbol.toStringTag]: 'Object' }
  );
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    makeConfig([])
  );
  const strippedFinReg = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    makeConfig([])
  );
  const customProto = Object.assign(
    Object.create(Object.create(null)),
    makeConfig([])
  );
  for (const bad of [
    strippedErr,
    spoofedErr,
    strippedWeakRef,
    strippedFinReg,
    customProto,
  ]) {
    assert.throws(
      () => watchRoots(bad),
      (err) => err?.code === 'BOX_CONFIG'
    );
  }
});

test('watchBox isolates throwing onLog callback during shutdown', async () => {
  const cfg = makeConfig([]);
  const controller = new AbortController();
  const promise = watchBox(cfg, {
    debounceMs: 5,
    intervalMs: 0,
    signal: controller.signal,
    onLog() {
      controller.abort();
      throw new Error('logger boom');
    },
  });
  await promise;
});
