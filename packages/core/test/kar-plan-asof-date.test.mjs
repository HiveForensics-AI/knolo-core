import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePlan } from '../dist/experimental/kar/plan.js';

function makePlan(asOf) {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { permits: 'F_S' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf,
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 8,
      maxClosureEdges: 8,
      maxFrontierEvidence: 4,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 4,
      maxCoverVisits: 100,
    },
    lexical: null,
  };
}

test('validatePlan rejects impossible calendar dates in asOf', () => {
  assert.equal(validatePlan(makePlan('2026-02-30')), null);
  assert.equal(validatePlan(makePlan('2025-02-29')), null);
  assert.equal(validatePlan(makePlan('2026-04-31')), null);
  assert.equal(validatePlan(makePlan('2026-13-01')), null);
  assert.ok(validatePlan(makePlan('2024-02-29')));
  assert.ok(validatePlan(makePlan('2026-06-01')));
});

test('validatePlan accepts real dates in years below 100', () => {
  // Date.UTC maps 0-99 to 1900-1999, which made these look impossible.
  assert.ok(validatePlan(makePlan('0050-01-31')));
  assert.ok(validatePlan(makePlan('0099-12-31')));
  assert.equal(validatePlan(makePlan('0050-02-30')), null);
});
