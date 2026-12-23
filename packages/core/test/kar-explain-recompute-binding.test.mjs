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
  explainKarCertificate,
  explainKarResult,
} from '../dist/kar/index.js';

test('explainKarResult verifies full certificate recomputation, supports valid empty-proposition recompute, and guards malformed evaluation.plan', () => {
  const image = createKnowledgeImageV5({
    actor: 'kar-explain-test',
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
      witness: [
        {
          nodeId: compiled.sidecar.graph.relations[0].from,
          queryTerm: 'cancel',
        },
      ],
    },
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

  const evaluated = evaluateKar(session, {
    proposition: 'Can the customer cancel?',
    plan,
  });
  assert.equal(evaluated.status, 'SATISFIED');

  // Tampered certificate roots or evidenceIds must not receive recomputed applicability/requirements.
  const tampered = structuredClone(evaluated);
  tampered.certificate.roots.karRoot = 'sha256-' + '0'.repeat(64);
  tampered.certificate.evidenceIds = [];
  const explainedTampered = explainKarResult(session, tampered);
  assert.equal(explainedTampered.evidence[0].applicable, null);
  assert.deepEqual(explainedTampered.evidence[0].requirements, []);

  // Valid empty-proposition recompute evaluation using plan.lexical must still recompute applicability/necessity.
  const recomputePlan = {
    ...plan,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    coverageMode: 'nonempty',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    lexical: { frontier: 'F_S', evidenceIds: [image.objects[0].id] },
  };
  const emptyEval = evaluateKar(session, {
    proposition: '',
    plan: recomputePlan,
  });
  assert.equal(emptyEval.status, 'SATISFIED');
  const explainedEmpty = explainKarResult(session, emptyEval);
  assert.equal(explainedEmpty.evidence[0].applicable, true);
  assert.equal(explainedEmpty.evidence[0].necessaryForSelectedSet, true);

  // Malformed evaluation.plan must not crash explainKarCertificate with TypeError.
  const malformed = { ...structuredClone(evaluated), plan: {} };
  const explainedMalformed = explainKarCertificate(malformed);
  assert.equal(explainedMalformed.anchor.mode, null);
  assert.equal(explainedMalformed.grounding, null);
});
