import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  validateCegSource,
} from '../dist/kar/authoring/index.js';
import {
  createKarSession,
  evaluateKar,
  explainKarResult,
  renderKarExplanation,
} from '../dist/kar/index.js';

function buildFixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-explain-exotic-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The customer may cancel with notice.'),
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
  const plan = {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: compiled.sidecar.graph.relations[0].from, queryTerm: 'cancel' }],
    },
    frontierMap: { permits: 'F_S', prohibits: 'F_O' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: ['cancel-allowed'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 8,
      maxClosureNodes: 32,
      maxClosureEdges: 32,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 256,
    },
    lexical: null,
  };
  const evaluation = evaluateKar(session, plan);
  return { session, plan, evaluation };
}

test('explainKarResult and renderKarExplanation reject exotic built-in objects', () => {
  const { session, evaluation } = buildFixture();
  const explained = explainKarResult(session, evaluation);
  assert.ok(renderKarExplanation(explained).length > 0);

  const exoticSession = Object.assign(new Date(), session);
  assert.throws(() => explainKarResult(exoticSession, evaluation));

  const reparentedSession = Object.assign(new Map(), session);
  Object.setPrototypeOf(reparentedSession, Object.prototype);
  assert.throws(() => explainKarResult(reparentedSession, evaluation));

  const exoticExplained = Object.assign(new RegExp('a'), explained);
  assert.throws(() => renderKarExplanation(exoticExplained));
});
