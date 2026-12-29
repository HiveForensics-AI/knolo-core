import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../dist/canonicalize.js';
import { evaluate } from '../dist/evaluate.js';

function makeValidPlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [] },
    frontierMap: {},
    depth: 1,
    cardinalityBound: 1,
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

test('evaluate fails closed deterministically on circular, BigInt, revoked Proxy, and throwing-getter inputs', () => {
  const circular = {};
  circular.self = circular;

  const resCircularPlan = evaluate(null, null, 'q', circular);
  assert.equal(resCircularPlan.status, 'PLAN_INVALID');
  assert.match(resCircularPlan.roots.karRoot, /^sha256-[0-9a-f]{64}$/);

  const resBigInt = evaluate({ version: 1n }, { version: 1n }, 'q', {
    version: 1n,
  });
  assert.equal(resBigInt.status, 'PLAN_INVALID');

  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const resRevoked = evaluate(rev.proxy, rev.proxy, 'q', rev.proxy);
  assert.equal(resRevoked.status, 'PLAN_INVALID');
  assert.equal(
    resRevoked.roots.planRoot,
    digest({ uncanonicalizable: 'plan' })
  );

  const trap = {};
  Object.defineProperty(trap, 'version', {
    enumerable: true,
    get() {
      throw new Error('getter explosion');
    },
  });
  const resTrap = evaluate(trap, trap, 'q', trap);
  assert.equal(resTrap.status, 'PLAN_INVALID');
  assert.equal(
    resTrap.roots.karRoot,
    evaluate(trap, trap, 'q', trap).roots.karRoot
  );
});

test('evaluate fails closed on stripped exotics, URL, WeakRef, FinalizationRegistry, rejected Promise, sparse 10M array, and -0', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rejected = Promise.reject(new Error('reject-probe'));
    rejected.catch(() => {});
    const strippedRej = Object.setPrototypeOf(rejected, null);
    const strippedErr = Object.setPrototypeOf(new Error('e'), null);
    const tagSpoofedErr = Object.defineProperty(
      Object.setPrototypeOf(new Error('e2'), null),
      Symbol.toStringTag,
      { value: 'Object', configurable: true }
    );
    const strippedDate = Object.setPrototypeOf(new Date(), null);
    const strippedMap = Object.setPrototypeOf(new Map(), null);
    const strippedSet = Object.setPrototypeOf(new Set(), null);
    const strippedWr = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedFr = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );
    const strippedUrlNull = Object.setPrototypeOf(
      new URL('https://example.com'),
      null
    );
    const strippedUrlObj = Object.setPrototypeOf(
      new URL('https://example.com'),
      Object.prototype
    );
    const strippedParams = Object.setPrototypeOf(
      new URLSearchParams('a=1'),
      null
    );
    const hugeSparse = new Array(10_000_000);

    for (const bad of [
      strippedErr,
      tagSpoofedErr,
      strippedDate,
      strippedMap,
      strippedSet,
      strippedWr,
      strippedFr,
      strippedRej,
      strippedUrlNull,
      strippedUrlObj,
      strippedParams,
      hugeSparse,
      Object.assign(new Date(), makeValidPlan()),
      Object.assign(
        Object.setPrototypeOf(new WeakRef({}), null),
        makeValidPlan()
      ),
    ]) {
      const res = evaluate(bad, bad, 'q', bad);
      assert.equal(res.status, 'PLAN_INVALID');
      assert.equal(res.roots.planRoot, digest({ uncanonicalizable: 'plan' }));
      assert.equal(
        res.roots.knowledgeRoot,
        digest({ uncanonicalizable: 'image' })
      );
      assert.equal(
        res.roots.semanticRoot,
        digest({ uncanonicalizable: 'graph' })
      );
    }

    const negZeroDepth = makeValidPlan({ depth: -0 });
    const resNegZero = evaluate(null, null, 'q', negZeroDepth);
    assert.equal(resNegZero.status, 'PLAN_INVALID');
    assert.equal(
      resNegZero.roots.planRoot,
      digest({ uncanonicalizable: 'plan' })
    );

    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('evaluate single-snapshots inputs once, preventing TOCTOU getter flips in both safeDigest and validatePlan', () => {
  let depthReads = 0;
  const plan = makeValidPlan();
  delete plan.depth;
  Object.defineProperty(plan, 'depth', {
    enumerable: true,
    get() {
      depthReads += 1;
      return depthReads === 1 ? 1 : -5;
    },
  });

  const res = evaluate(null, null, 'q', plan);
  assert.equal(depthReads, 1);
  assert.equal(res.status, 'GRAPH_INVALID');
  assert.equal(res.roots.planRoot, digest(makeValidPlan({ depth: 1 })));

  let xReads = 0;
  const flippingInvalid = {};
  Object.defineProperty(flippingInvalid, 'x', {
    enumerable: true,
    get() {
      xReads += 1;
      return xReads === 1 ? 1 : new Array(10_000_000);
    },
  });
  const resFlip = evaluate(null, null, 'q', flippingInvalid);
  assert.equal(xReads, 1);
  assert.equal(resFlip.status, 'PLAN_INVALID');
  assert.equal(resFlip.roots.planRoot, digest({ x: 1 }));
});
