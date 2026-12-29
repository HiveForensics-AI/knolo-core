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

test('watchBox rejects -0 and null debounceMs/intervalMs and revoked Proxy config/options', async () => {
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
  await assert.rejects(
    () => watchBox(cfg, { debounceMs: null, signal: controller.signal }),
    /BOX_CONFIG|--debounce/
  );
  await assert.rejects(
    () => watchBox(cfg, { intervalMs: null, signal: controller.signal }),
    /BOX_CONFIG|--interval/
  );

  const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable({}, {});
  revokeOpts();
  await assert.rejects(
    () => watchBox(cfg, revokedOpts),
    (err) => err?.code === 'BOX_CONFIG'
  );

  const { proxy: revokedCfg, revoke: revokeCfg } = Proxy.revocable(cfg, {});
  revokeCfg();
  await assert.rejects(
    () => watchBox(revokedCfg, {}),
    (err) => err?.code === 'BOX_CONFIG'
  );
});

test('watchRoots validates config, rejects sparse/NUL roots, revoked Proxies, and stripped exotics', async () => {
  assert.throws(() => watchRoots(null), /Box config must be an object/);
  assert.throws(() => watchRoots(makeConfig(['bad\0root'])), /NUL-free path/);

  const sparse = ['a', , 'b'];
  assert.throws(() => watchRoots(makeConfig(sparse)), /must not be sparse/);

  const hugeSparse = [];
  hugeSparse[5_000_000] = 'x';
  assert.throws(() => watchRoots(makeConfig(hugeSparse)), /must not be sparse/);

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

  // Exotic built-ins, prototype-stripped Error/WeakRef/FinalizationRegistry/Promise/Map, and custom prototypes fail closed.
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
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
    const strippedPromise = Object.assign(
      Object.setPrototypeOf(Promise.resolve(1), null),
      makeConfig([])
    );
    const strippedRejected = Object.assign(
      Object.setPrototypeOf(Promise.reject(new Error('silent')), null),
      makeConfig([])
    );
    Promise.prototype.then.call(
      strippedRejected,
      () => {},
      () => {}
    );
    const strippedMap = Object.assign(
      Object.setPrototypeOf(new Map(), null),
      makeConfig([])
    );
    const strippedTypedArray = Object.assign(
      Object.setPrototypeOf(new Uint8Array(4), null),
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
      strippedPromise,
      strippedRejected,
      strippedMap,
      strippedTypedArray,
      customProto,
    ]) {
      assert.throws(
        () => watchRoots(bad),
        (err) => err?.code === 'BOX_CONFIG'
      );
    }
    await new Promise((r) => setImmediate(r));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }

  // Single-read getter on scopeRoots[0] (no double-read TOCTOU)
  let root0Reads = 0;
  const getterRoots = [];
  Object.defineProperty(getterRoots, 0, {
    enumerable: true,
    configurable: true,
    get() {
      root0Reads += 1;
      return root0Reads === 1 ? path.resolve('single-read-root') : 'bad\0root';
    },
  });
  getterRoots.length = 1;
  const gotRoots = watchRoots(makeConfig(getterRoots));
  assert.deepEqual(gotRoots, [path.resolve('single-read-root')]);
  assert.equal(root0Reads, 1);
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

test('watchBox validates options.signal and watchRoots rejects stripped iterators/web exotics', async () => {
  const cfg = makeConfig([]);

  const { proxy: revokedSignal, revoke: revokeSignal } = Proxy.revocable(
    {},
    {}
  );
  revokeSignal();
  for (const badSignal of [
    null,
    'bad',
    revokedSignal,
    {
      get aborted() {
        throw new TypeError('aborted-trap');
      },
    },
    { aborted: false },
    { aborted: 'no', addEventListener() {}, removeEventListener() {} },
    {
      aborted: false,
      addEventListener() {
        throw new TypeError('add-trap');
      },
      removeEventListener() {},
    },
  ]) {
    await assert.rejects(
      () => watchBox(cfg, { signal: badSignal }),
      (err) => err?.code === 'BOX_CONFIG'
    );
  }

  const strippedExotics = [
    new Map().entries(),
    new Set().values(),
    [1].values(),
    'a'[Symbol.iterator](),
    'a'.matchAll(/a/g),
    new URL('https://example.test'),
    new URLSearchParams('a=1'),
    new DOMException('boom'),
    new AbortController().signal,
    new Blob(['a']),
    new TextEncoder(),
    new TextDecoder(),
  ].map((obj) =>
    Object.assign(Object.setPrototypeOf(obj, null), makeConfig([]))
  );
  for (const bad of strippedExotics) {
    assert.throws(
      () => watchRoots(bad),
      (err) => err?.code === 'BOX_CONFIG'
    );
  }
});
