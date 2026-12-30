import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { validatePlan } from '../dist/plan.js';

function basePlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'n1' }] },
    frontierMap: { supports: 'F_S' },
    depth: 1,
    cardinalityBound: 2,
    coverageMode: 'requirements',
    requirements: { F_S: ['r1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 8,
      maxClosureEdges: 8,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 64,
    },
    lexical: null,
    ...overrides,
  };
}

test('validatePlan rejects impossible calendar asOf dates, -0 integers, inherited keys, sparse 10M arrays, exotic objects, and throwing getters', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    assert.notEqual(validatePlan(basePlan({ asOf: '2024-02-29' })), null);
    assert.notEqual(
      validatePlan(Object.assign(Object.create(null), basePlan())),
      null
    );

    for (const badDate of [
      '2026-02-30',
      '2025-02-29',
      '2026-13-01',
      '2026-00-01',
    ]) {
      assert.equal(validatePlan(basePlan({ asOf: badDate })), null, badDate);
    }

    assert.equal(validatePlan(basePlan({ depth: -0 })), null);
    assert.equal(validatePlan(basePlan({ cardinalityBound: -0 })), null);
    assert.equal(validatePlan(basePlan({ minAuthority: -0 })), null);
    assert.equal(
      validatePlan(
        basePlan({ bounds: { ...basePlan().bounds, maxCoverVisits: -0 } })
      ),
      null
    );

    const inheritedFloors = Object.create({ F_A: '0' });
    Object.assign(inheritedFloors, {
      F_S: '1',
      F_O: '0',
      F_Q: '0',
      F_T: '0',
    });
    assert.equal(validatePlan(basePlan({ floors: inheritedFloors })), null);

    const sparseProto = Object.create(Array.prototype);
    sparseProto[0] = 'r1';
    const sparseReq = Object.setPrototypeOf([,], sparseProto);
    assert.equal(
      validatePlan(
        basePlan({
          requirements: { F_S: sparseReq, F_O: [], F_Q: [], F_T: [], F_A: [] },
        })
      ),
      null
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
    assert.equal(
      validatePlan(
        basePlan({
          requirements: { F_S: sparse10m, F_O: [], F_Q: [], F_T: [], F_A: [] },
        })
      ),
      null
    );
    assert.equal(
      validatePlan(
        basePlan({
          requirements: { F_S: sparseTail, F_O: [], F_Q: [], F_T: [], F_A: [] },
        })
      ),
      null
    );
    assert.equal(
      validatePlan(
        basePlan({
          requirements: { F_S: negZeroLen, F_O: [], F_Q: [], F_T: [], F_A: [] },
        })
      ),
      null
    );
    assert.equal(
      validatePlan(
        basePlan({ anchor: { mode: 'supplied', witness: sparse10m } })
      ),
      null
    );
    assert.equal(
      validatePlan(
        basePlan({ lexical: { frontier: 'F_S', evidenceIds: sparse10m } })
      ),
      null
    );
    assert.ok(Date.now() - t0 < 500, 'sparse 10M rejection must be O(1)');

    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const xrRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );
    const strippedExotics = [
      Object.assign(Object.setPrototypeOf(new Error('x'), null), basePlan()),
      Object.assign(new Date(), basePlan()),
      Object.assign(Object.setPrototypeOf(new Date(), null), basePlan()),
      Object.assign(Object.setPrototypeOf(new Map(), null), basePlan()),
      Object.assign(Object.setPrototypeOf(new Set(), null), basePlan()),
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), basePlan()),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        basePlan()
      ),
      Object.assign(Object.setPrototypeOf(Promise.resolve(), null), basePlan()),
      Object.assign(Object.setPrototypeOf(rejected, null), basePlan()),
      Object.assign(
        vm.runInNewContext('Object.setPrototypeOf(new Error("xr"), null)'),
        basePlan()
      ),
      Object.assign(
        vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
        basePlan()
      ),
      Object.assign(
        vm.runInNewContext(
          'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
        ),
        basePlan()
      ),
      Object.assign(xrRejected, basePlan()),
      Object.assign(
        Object.setPrototypeOf(new DOMException('d'), null),
        basePlan()
      ),
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.test'), null),
        basePlan()
      ),
      Object.assign(
        Object.setPrototypeOf(
          new URL('https://example.test'),
          Object.prototype
        ),
        basePlan()
      ),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), null),
        basePlan()
      ),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
        basePlan()
      ),
      Object.create(basePlan()),
    ];
    for (const exotic of strippedExotics) {
      assert.equal(validatePlan(exotic), null);
    }

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    assert.equal(validatePlan(revoked.proxy), null);
    assert.equal(
      validatePlan(
        basePlan({
          requirements: {
            F_S: revoked.proxy,
            F_O: [],
            F_Q: [],
            F_T: [],
            F_A: [],
          },
        })
      ),
      null
    );

    const throwingPlan = basePlan();
    Object.defineProperty(throwingPlan, 'asOf', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.equal(validatePlan(throwingPlan), null);

    const protoMap = JSON.parse('{"__proto__":"F_S"}');
    const validatedProto = validatePlan(basePlan({ frontierMap: protoMap }));
    assert.notEqual(validatedProto, null);
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        validatedProto.frontierMap,
        '__proto__'
      ),
      true
    );
    assert.equal(
      Object.getPrototypeOf(validatedProto.frontierMap),
      Object.prototype
    );

    const withSym = basePlan();
    withSym[Symbol('extra')] = 1;
    assert.equal(validatePlan(withSym), null);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
