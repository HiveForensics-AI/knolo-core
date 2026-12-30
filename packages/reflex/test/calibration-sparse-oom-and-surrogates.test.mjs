import assert from 'node:assert/strict';
import test from 'node:test';
import { calibrateReflexCapabilityV1 } from '../dist/index.js';

const DIGEST = `sha256-${'a'.repeat(64)}`;

function makeObservations(count = 8) {
  return Array.from({ length: count }, (_, i) => ({
    schema: 'knolo.reflex.ablation-observation/v1',
    id: `obs-${i + 1}`,
    modelId: 'm1',
    modelRevision: 'r1',
    family: 'support',
    queryId: `q-${i + 1}`,
    datasetSplit: 'calibration',
    atomIds: i % 2 === 0 ? ['a1'] : ['a2'],
    success: i % 2 === 0,
  }));
}

function makeConfig(overrides = {}) {
  return {
    modelId: 'm1',
    modelRevision: 'r1',
    family: 'support',
    candidateAtomIds: ['a1', 'a2'],
    datasetSplitDigest: DIGEST,
    ...overrides,
  };
}

test('calibrateReflexCapabilityV1 rejects huge sparse arrays in O(1), non-record class instances, revoked proxies, and UTF-16 lone-surrogate digest collisions', () => {
  const obs = makeObservations(8);
  const cfg = makeConfig();

  // 1e9 sparse array must fail fast without allocating multi-GB backing store.
  assert.throws(
    () => calibrateReflexCapabilityV1(new Array(1_000_000_000), cfg),
    /observations are required/
  );
  assert.throws(
    () =>
      calibrateReflexCapabilityV1(
        obs,
        makeConfig({ candidateAtomIds: new Array(1_000_000_000) })
      ),
    /candidateAtomIds are required/
  );

  // Built-in non-record instances impersonating config or observations must fail closed.
  for (const inst of [new Date(), new Map(), new Set(), new Uint8Array(4)]) {
    const fakeCfg = Object.assign(inst, cfg);
    assert.throws(
      () => calibrateReflexCapabilityV1(obs, fakeCfg),
      /Calibration config must be an object/
    );
  }

  // Revoked Proxy config or observations array fails closed with domain error.
  const { proxy: revokedCfg, revoke: revokeCfg } = Proxy.revocable({}, {});
  revokeCfg();
  assert.throws(
    () => calibrateReflexCapabilityV1(obs, revokedCfg),
    /Calibration config must be an object/
  );

  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();
  assert.throws(
    () => calibrateReflexCapabilityV1(revokedArr, cfg),
    /observations are required/
  );

  // Lone UTF-16 surrogates (which would otherwise silently collide to U+FFFD in CBOR digests) are rejected.
  assert.throws(
    () => calibrateReflexCapabilityV1(obs, makeConfig({ modelId: 'm1\uD800' })),
    /modelId is required/
  );
  const surrogateObs = makeObservations(8);
  surrogateObs[0].id = 'obs-\uD800';
  surrogateObs[2].id = 'obs-\uDFFF';
  assert.throws(
    () => calibrateReflexCapabilityV1(surrogateObs, cfg),
    /observation id is required/
  );
});

test('calibrateReflexCapabilityV1 rejects prototype-stripped Error with spoofed Symbol.toStringTag = Object', () => {
  const obs = makeObservations(8);
  const cfg = makeConfig();
  const spoofedErrCfg = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    {
      [Symbol.toStringTag]: 'Object',
      ...cfg,
    }
  );
  assert.throws(
    () => calibrateReflexCapabilityV1(obs, spoofedErrCfg),
    /Calibration config must be an object/
  );
  const badObs = makeObservations(8);
  badObs[0] = Object.assign(Object.setPrototypeOf(new Error('obs'), null), {
    [Symbol.toStringTag]: 'Object',
    ...badObs[0],
  });
  assert.throws(
    () => calibrateReflexCapabilityV1(badObs, cfg),
    /Invalid Reflex ablation observation schema/
  );

  // Plain prototype-stripped Error (no spoofed tag) and custom null-proto tag spoof fail closed.
  const plainStrippedErr = Object.assign(
    Object.setPrototypeOf(new Error('plain-err'), null),
    cfg
  );
  assert.throws(
    () => calibrateReflexCapabilityV1(obs, plainStrippedErr),
    /Calibration config must be an object/
  );
  const protoSpoofedErr = Object.assign(
    Object.setPrototypeOf(
      new Error('proto-spoofed'),
      Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
    ),
    cfg
  );
  assert.throws(
    () => calibrateReflexCapabilityV1(obs, protoSpoofedErr),
    /Calibration config must be an object/
  );

  // Brand checks must never invoke enumerable getters (no structuredClone fallback).
  let getterReads = 0;
  const getterCfg = makeConfig();
  Object.defineProperty(getterCfg, 'l2', {
    enumerable: true,
    get() {
      getterReads += 1;
      return 1;
    },
  });
  calibrateReflexCapabilityV1(obs, getterCfg);
  assert.equal(getterReads, 1);
});

test('calibrateReflexCapabilityV1 rejects stripped WeakRef/FinalizationRegistry/Promise/URL/URLSearchParams/DOMException and 0->-0 mutating length', () => {
  const obs = makeObservations(8);
  const cfg = makeConfig();
  const rejected = Promise.reject(new Error('silent'));
  rejected.catch(() => {});
  const exotics = [
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(1), null),
    Object.setPrototypeOf(rejected, null),
    Object.setPrototypeOf(new URL('https://example.com'), null),
    Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    Object.setPrototypeOf(new DOMException('boom'), null),
    Object.setPrototypeOf(new DOMException('boom'), Object.prototype),
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => calibrateReflexCapabilityV1(obs, exotic),
      /Calibration config must be an object/
    );
  }
  let reads = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        reads += 1;
        return reads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => calibrateReflexCapabilityV1(mutLen, cfg),
    /observations are required/
  );
});
