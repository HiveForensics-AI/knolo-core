import assert from 'node:assert/strict';
import test from 'node:test';
import { instantiatePlanTemplate } from '../dist/experimental/kar/authoring/domain.js';

function makePlanTemplate(concept) {
  return {
    version: 1,
    anchor: { mode: 'supplied', concept },
    frontierMap: {},
    depth: 1,
    cardinalityBound: 1,
    coverageMode: 'requirements',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-01-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 10,
      maxCoverVisits: 10,
    },
    lexical: null,
  };
}

test('instantiatePlanTemplate returns diagnostic instead of throwing on empty supplied anchor concept', () => {
  const pack = {
    format: 'ceg-domain-1',
    id: 'test-pack',
    version: '1',
    conceptKinds: [],
    concepts: [{ name: 'contract' }],
    relations: [],
    rules: [],
    planTemplates: {
      emptyConcept: makePlanTemplate(''),
      validConcept: makePlanTemplate('contract'),
    },
  };

  const invalid = instantiatePlanTemplate(pack, 'emptyConcept');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.diagnostics.length, 1);
  assert.equal(invalid.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');
  assert.equal(invalid.diagnostics[0].path, 'planTemplates.emptyConcept');

  const valid = instantiatePlanTemplate(pack, 'validConcept');
  assert.equal(valid.ok, true);
  assert.equal(valid.plan.anchor.mode, 'supplied');
});
