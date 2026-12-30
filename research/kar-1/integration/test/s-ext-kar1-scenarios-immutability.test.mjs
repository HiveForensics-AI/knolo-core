import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { BOUNDS, SCENARIOS, buildPlan } from '../scenarios.mjs';

test('BOUNDS and SCENARIOS are frozen and buildPlan returns isolated clones while rejecting exotics, sparse 10M, -0, and revoked Proxies', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    assert.equal(Object.isFrozen(BOUNDS), true);
    assert.equal(Object.isFrozen(SCENARIOS), true);
    assert.equal(Object.isFrozen(SCENARIOS[0].requirements.F_A), true);

    const planA = buildPlan(SCENARIOS[0]);
    const planB = buildPlan(SCENARIOS[0]);
    planA.bounds.maxCoverVisits = 1;
    planA.requirements.F_A.push('mutated');
    planA.frontierMap.extra = 'F_A';
    planA.floors.F_A = '1';

    assert.equal(BOUNDS.maxCoverVisits, 10000);
    assert.equal(planB.bounds.maxCoverVisits, 10000);
    assert.deepEqual(planB.requirements.F_A, []);
    assert.equal('extra' in planB.frontierMap, false);
    assert.equal(planB.floors.F_A, '0');

    assert.throws(() => buildPlan(null), TypeError);
    assert.throws(() => buildPlan(SCENARIOS[0], null), TypeError);
    assert.throws(() => buildPlan(SCENARIOS[0], []), TypeError);

    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const xrRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );
    const strippedExotics = [
      Object.setPrototypeOf(new Error('x'), null),
      Object.setPrototypeOf(new Date(), null),
      Object.setPrototypeOf(new Map(), null),
      Object.setPrototypeOf(new Set(), null),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(Promise.resolve(), null),
      Object.setPrototypeOf(rejected, null),
      vm.runInNewContext('Object.setPrototypeOf(new Error("xr"), null)'),
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
      ),
      xrRejected,
      Object.setPrototypeOf(new URL('https://example.test'), null),
      Object.setPrototypeOf(new URL('https://example.test'), Object.prototype),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
      Object.setPrototypeOf(new DOMException('d'), null),
      Object.create(SCENARIOS[0]),
    ];
    for (const exotic of strippedExotics) {
      assert.throws(
        () => buildPlan(exotic),
        /buildPlan requires a plain scenario spec object/
      );
      assert.throws(
        () => buildPlan(SCENARIOS[0], exotic),
        /buildPlan patch must be a plain object/
      );
    }

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    assert.throws(
      () => buildPlan(revoked.proxy),
      /buildPlan requires a plain scenario spec object/
    );
    assert.throws(
      () => buildPlan(SCENARIOS[0], revoked.proxy),
      /buildPlan patch must be a plain object/
    );

    const sparse10m = new Array(10_000_000);
    const sparseTail = [];
    sparseTail[10_000_000] = 'r1';
    const negZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    const t0 = Date.now();
    assert.throws(
      () => buildPlan({ requirements: { F_S: sparse10m } }),
      TypeError
    );
    assert.throws(
      () => buildPlan({ requirements: { F_S: sparseTail } }),
      TypeError
    );
    assert.throws(
      () => buildPlan({ requirements: { F_S: negZeroLen } }),
      TypeError
    );
    assert.ok(Date.now() - t0 < 500, 'sparse 10M rejection must be O(1)');

    assert.throws(() => buildPlan(SCENARIOS[0], { depth: -0 }), TypeError);
    assert.throws(
      () => buildPlan(SCENARIOS[0], { cardinalityBound: -0 }),
      TypeError
    );
    assert.throws(
      () =>
        buildPlan(SCENARIOS[0], { bounds: { ...BOUNDS, maxCoverVisits: -0 } }),
      TypeError
    );

    let fmReads = 0;
    const toctouSpec = {};
    Object.defineProperty(toctouSpec, 'frontierMap', {
      enumerable: true,
      get() {
        fmReads += 1;
        return fmReads === 1 ? { permits: 'F_S' } : revoked.proxy;
      },
    });
    const built = buildPlan(toctouSpec);
    assert.equal(fmReads, 1);
    assert.deepEqual(built.frontierMap, { permits: 'F_S' });

    const throwingSpec = {};
    Object.defineProperty(throwingSpec, 'floors', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(() => buildPlan(throwingSpec), TypeError);

    const protoPatch = JSON.parse('{"__proto__":{"polluted":true}}');
    const safeBuilt = buildPlan(SCENARIOS[0], protoPatch);
    assert.equal(Object.getPrototypeOf(safeBuilt), Object.prototype);
    assert.equal({}.polluted, undefined);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
