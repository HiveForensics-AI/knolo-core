import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePlan } from '../dist/plan.js';

function makePlan(requirements) {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: {},
    depth: 1,
    cardinalityBound: 1,
    coverageMode: 'requirements',
    requirements,
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-10-10',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 1,
      maxClosureNodes: 1,
      maxClosureEdges: 1,
      maxFrontierEvidence: 1,
      maxRequirementsPerFrontier: 1,
      maxEvidenceBindings: 1,
      maxCoverVisits: 1,
    },
    lexical: null,
  };
}

test('validatePlan rejects frontier records with inherited frontier keys', () => {
  const proto = { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] };
  const requirements = Object.create(proto);
  assert.equal(validatePlan(makePlan(requirements)), null);
});

test('validatePlan accepts own frontier keys', () => {
  const plan = makePlan({ F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] });
  const validated = validatePlan(plan);
  assert.ok(validated);
  assert.deepEqual(validated.requirements, {
    F_S: [],
    F_O: [],
    F_Q: [],
    F_T: [],
    F_A: [],
  });
});
