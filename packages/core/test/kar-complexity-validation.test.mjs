import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  validateCegSource,
} from '../dist/kar/authoring/index.js';
import {
  createKarSession,
  inspectKarComplexity,
} from '../dist/kar/index.js';

test('inspectKarComplexity rejects unbound lexical evidenceIds and non-string propositions', () => {
  const image = createKnowledgeImageV5({
    actor: 'kar-complexity-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The customer may cancel.'),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const source = `format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: permits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: policy
    requirements:
      - cancel-allowed
requirements:
  - cancel-allowed
`;
  const parsed = validateCegSource(source);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({ source: parsed.source, image: image.bytes });
  assert.equal(compiled.ok, true);
  const session = createKarSession({ image: image.bytes, graph: compiled.sidecar });

  const basePlan = {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { permits: 'F_S' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: ['cancel-allowed'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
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

  // Sanity check: valid plan works cleanly.
  const ok = inspectKarComplexity(session, basePlan, 'customer');
  assert.equal(ok.code, null);

  // Unbound lexical evidenceId must fail closed with KAR_GRAPH_NOT_BOUND instead of fabricating candidates.
  const unbound = inspectKarComplexity(
    session,
    {
      ...basePlan,
      lexical: { frontier: 'F_S', evidenceIds: ['sha256-' + 'f'.repeat(64)] },
    },
    'customer'
  );
  assert.equal(unbound.risk, 'unknown');
  assert.equal(unbound.code, 'KAR_GRAPH_NOT_BOUND');
  assert.equal(unbound.candidates, null);

  // Non-string proposition must return KAR_PLAN_INVALID instead of throwing TypeError.
  const nonString = inspectKarComplexity(session, basePlan, null);
  assert.equal(nonString.risk, 'unknown');
  assert.equal(nonString.code, 'KAR_PLAN_INVALID');
});
