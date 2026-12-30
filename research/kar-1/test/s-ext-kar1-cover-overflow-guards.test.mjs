import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { asciiTokens, floorMicros, selectCover } from '../dist/cover.js';

function validPlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [] },
    frontierMap: {},
    depth: 1,
    cardinalityBound: 2,
    coverageMode: 'nonempty',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 4,
      maxClosureEdges: 4,
      maxFrontierEvidence: 4,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 4,
      maxCoverVisits: 16,
    },
    lexical: null,
    ...overrides,
  };
}

test('floorMicros rejects non-strings and scaled safe-integer overflow while preserving exact decimals', () => {
  assert.equal(floorMicros('0'), 0);
  assert.equal(Object.is(floorMicros('0'), -0), false);
  assert.equal(floorMicros('1'), 1_000_000);
  assert.equal(floorMicros('0.5'), 500_000);
  assert.equal(floorMicros('9007199254.740991'), Number.MAX_SAFE_INTEGER);
  assert.equal(floorMicros('9007199254.740992'), null);
  assert.equal(floorMicros('9007199255'), null);
  assert.equal(floorMicros(1), null);
  assert.equal(floorMicros(null), null);
  assert.equal(floorMicros('-0'), null);
  assert.equal(floorMicros('-1'), null);
  assert.equal(floorMicros('1.'), null);
});

test('selectCover fails closed on invalid/inherited floors, -0 bounds, exotic records, sparse 10M arrays, and revoked Proxies', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    assert.deepEqual(asciiTokens(null), []);
    assert.deepEqual(asciiTokens('Hello-World_123'), ['hello', 'world', '123']);

    const basePlan = validPlan({
      floors: { F_S: 'not-a-floor', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    });
    assert.equal(selectCover(basePlan, [], new Map()).status, 'PLAN_INVALID');

    const inheritedFloors = Object.create({
      F_S: '0',
      F_O: '0',
      F_Q: '0',
      F_T: '0',
      F_A: '0',
    });
    assert.equal(
      selectCover(validPlan({ floors: inheritedFloors }), [], new Map()).status,
      'PLAN_INVALID'
    );

    assert.equal(
      selectCover(
        validPlan({ bounds: { ...validPlan().bounds, maxCoverVisits: -1 } }),
        [],
        new Map()
      ).status,
      'PLAN_INVALID'
    );

    assert.equal(
      selectCover(validPlan({ cardinalityBound: -0 }), [], new Map()).status,
      'PLAN_INVALID'
    );
    assert.equal(
      selectCover(
        validPlan({ bounds: { ...validPlan().bounds, maxCoverVisits: -0 } }),
        [],
        new Map()
      ).status,
      'PLAN_INVALID'
    );

    assert.notEqual(
      selectCover(validPlan({ cardinalityBound: 0 }), [], new Map()).status,
      'PLAN_INVALID'
    );
    assert.equal(
      selectCover(
        validPlan({ bounds: { ...validPlan().bounds, maxCoverVisits: 0 } }),
        [],
        new Map()
      ).status,
      'SEARCH_BOUND_EXCEEDED'
    );

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    assert.equal(selectCover(null, [], new Map()).status, 'PLAN_INVALID');
    assert.equal(
      selectCover(revoked.proxy, [], new Map()).status,
      'PLAN_INVALID'
    );
    assert.equal(
      selectCover(validPlan({ floors: revoked.proxy }), [], new Map()).status,
      'PLAN_INVALID'
    );
    assert.equal(
      selectCover(validPlan({ bounds: revoked.proxy }), [], new Map()).status,
      'PLAN_INVALID'
    );
    assert.equal(
      selectCover(validPlan({ requirements: revoked.proxy }), [], new Map())
        .status,
      'PLAN_INVALID'
    );
    assert.equal(
      selectCover(validPlan(), revoked.proxy, new Map()).status,
      'PLAN_INVALID'
    );
    assert.equal(
      selectCover(validPlan(), [], revoked.proxy).status,
      'PLAN_INVALID'
    );

    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const crossRealmRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );
    const makeStripped = (fields) => [
      Object.assign(Object.setPrototypeOf(new Error('e'), null), fields),
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), fields),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        fields
      ),
      Object.assign(Object.setPrototypeOf(Promise.resolve(), null), fields),
      Object.assign(Object.setPrototypeOf(rejected, null), fields),
      Object.assign(
        vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
        fields
      ),
      Object.assign(
        vm.runInNewContext(
          'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
        ),
        fields
      ),
      Object.assign(crossRealmRejected, fields),
      Object.assign(Object.setPrototypeOf(new Date(), null), fields),
      Object.assign(Object.setPrototypeOf(new Map(), null), fields),
      Object.assign(Object.setPrototypeOf(new DOMException('d'), null), fields),
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.test'), null),
        fields
      ),
      Object.assign(
        Object.setPrototypeOf(
          new URL('https://example.test'),
          Object.prototype
        ),
        fields
      ),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), null),
        fields
      ),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
        fields
      ),
    ];

    for (const exoticPlan of makeStripped(validPlan())) {
      assert.equal(
        selectCover(exoticPlan, [], new Map()).status,
        'PLAN_INVALID'
      );
    }
    for (const exoticFloors of makeStripped(validPlan().floors)) {
      assert.equal(
        selectCover(validPlan({ floors: exoticFloors }), [], new Map()).status,
        'PLAN_INVALID'
      );
    }
    for (const exoticBounds of makeStripped(validPlan().bounds)) {
      assert.equal(
        selectCover(validPlan({ bounds: exoticBounds }), [], new Map()).status,
        'PLAN_INVALID'
      );
    }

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
      selectCover(validPlan(), sparse10m, new Map()).status,
      'PLAN_INVALID'
    );
    assert.equal(
      selectCover(validPlan(), negZeroLen, new Map()).status,
      'PLAN_INVALID'
    );
    assert.equal(
      selectCover(
        validPlan({
          requirements: {
            F_S: sparseTail,
            F_O: [],
            F_Q: [],
            F_T: [],
            F_A: [],
          },
        }),
        [],
        new Map()
      ).status,
      'PLAN_INVALID'
    );
    assert.equal(
      selectCover(
        validPlan(),
        [
          {
            evidenceId: 'e1',
            frontier: 'F_S',
            applicable: true,
            requirements: sparse10m,
          },
        ],
        new Map()
      ).status,
      'PLAN_INVALID'
    );
    assert.ok(Date.now() - t0 < 500, 'sparse 10M rejection must be O(1)');

    let floorReads = 0;
    const toctouPlan = validPlan();
    Object.defineProperty(toctouPlan, 'floors', {
      enumerable: true,
      get() {
        floorReads += 1;
        return floorReads === 1
          ? { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' }
          : revoked.proxy;
      },
    });
    assert.notEqual(
      selectCover(toctouPlan, [], new Map()).status,
      'PLAN_INVALID'
    );
    assert.equal(floorReads, 1);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
