import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../dist/canonicalize.js';
import { evaluate } from '../dist/evaluate.js';

test('evaluate fails closed deterministically on circular, BigInt, and throwing-getter inputs', () => {
  const circular = {};
  circular.self = circular;

  const resCircularPlan = evaluate(null, null, 'q', circular);
  assert.equal(resCircularPlan.status, 'PLAN_INVALID');
  assert.match(resCircularPlan.roots.karRoot, /^sha256-[0-9a-f]{64}$/);

  const resBigInt = evaluate({ version: 1n }, { version: 1n }, 'q', { version: 1n });
  assert.equal(resBigInt.status, 'PLAN_INVALID');

  const trap = {};
  Object.defineProperty(trap, 'version', {
    enumerable: true,
    get() {
      throw new Error('getter explosion');
    },
  });
  const resTrap = evaluate(trap, trap, 'q', trap);
  assert.equal(resTrap.status, 'PLAN_INVALID');
  assert.equal(resTrap.roots.karRoot, evaluate(trap, trap, 'q', trap).roots.karRoot);
});

test('evaluate commits planRoot to the validated plan snapshot rather than re-reading hostile getters', () => {
  let depthReads = 0;
  const plan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [] },
    frontierMap: {},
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
  };
  Object.defineProperty(plan, 'depth', {
    enumerable: true,
    get() {
      depthReads += 1;
      return depthReads <= 3 ? 1 : 999;
    },
  });

  const res = evaluate(null, null, 'q', plan);
  assert.equal(res.status, 'GRAPH_INVALID');
  const expectedSnapshot = { ...plan, depth: 1 };
  assert.equal(res.roots.planRoot, digest(expectedSnapshot));
});
