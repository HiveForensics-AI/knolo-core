import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareImage } from '../dist/experimental/kar/graph.js';
import {
  createKarProjectionSession,
  evaluateKar,
} from '../dist/experimental/kar/session.js';

test('evaluateKar rejects reparented exotic built-ins inside plan input', () => {
  const prepared = prepareImage({
    version: 1,
    evidence: [{ id: 'ev-1', text: 'Close the valve.' }],
  });
  assert.ok(prepared);
  const graph = {
    version: 1,
    knowledgeRoot: prepared.knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'valve' }],
    relations: [],
    bindings: [
      { id: 'b1', nodeId: 'valve', evidenceId: 'ev-1', requirements: ['r1'] },
    ],
  };
  const session = createKarProjectionSession({ image: prepared.image, graph });
  const validPlan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'valve', queryTerm: 'valve' }] },
    frontierMap: {},
    depth: 1,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: ['r1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 8,
      maxClosureNodes: 16,
      maxClosureEdges: 16,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 64,
    },
    lexical: null,
  };

  const ok = evaluateKar(session, { proposition: 'valve', plan: validPlan });
  assert.notEqual(ok.status, 'PLAN_INVALID');

  const reparentedPlan = new Date();
  Object.setPrototypeOf(reparentedPlan, Object.prototype);
  Object.assign(reparentedPlan, validPlan);

  const bad = evaluateKar(session, { proposition: 'valve', plan: reparentedPlan });
  assert.equal(bad.status, 'PLAN_INVALID');
  assert.equal(bad.code, 'KAR_PLAN_INVALID');
});
