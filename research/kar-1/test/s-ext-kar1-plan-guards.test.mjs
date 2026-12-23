import assert from 'node:assert/strict';
import test from 'node:test';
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

test('validatePlan rejects impossible calendar asOf dates, -0 integers, inherited frontier keys, sparse arrays, and exotic objects', () => {
  assert.notEqual(validatePlan(basePlan({ asOf: '2024-02-29' })), null);

  for (const badDate of ['2026-02-30', '2025-02-29', '2026-13-01', '2026-00-01']) {
    assert.equal(validatePlan(basePlan({ asOf: badDate })), null, badDate);
  }

  assert.equal(validatePlan(basePlan({ depth: -0 })), null);
  assert.equal(validatePlan(basePlan({ cardinalityBound: -0 })), null);
  assert.equal(validatePlan(basePlan({ minAuthority: -0 })), null);

  const inheritedFloors = Object.create({ F_A: '0' });
  Object.assign(inheritedFloors, { F_S: '1', F_O: '0', F_Q: '0', F_T: '0' });
  assert.equal(validatePlan(basePlan({ floors: inheritedFloors })), null);

  const sparseProto = Object.create(Array.prototype);
  sparseProto[0] = 'r1';
  const sparseReq = Object.setPrototypeOf([, ], sparseProto);
  assert.equal(
    validatePlan(
      basePlan({
        requirements: { F_S: sparseReq, F_O: [], F_Q: [], F_T: [], F_A: [] },
      })
    ),
    null
  );

  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    basePlan()
  );
  assert.equal(validatePlan(strippedErr), null);
  assert.equal(validatePlan(Object.assign(new Date(), basePlan())), null);

  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const strippedExotics = [
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), basePlan()),
    Object.assign(Object.setPrototypeOf(new FinalizationRegistry(() => {}), null), basePlan()),
    Object.assign(Object.setPrototypeOf(Promise.resolve(), null), basePlan()),
    Object.assign(Object.setPrototypeOf(rejected, null), basePlan()),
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
        requirements: { F_S: revoked.proxy, F_O: [], F_Q: [], F_T: [], F_A: [] },
      })
    ),
    null
  );
});
