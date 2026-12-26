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
  renderKarEvaluation,
  renderKarExplanation,
} from '../dist/kar/index.js';

function buildEvaluation() {
  const image = createKnowledgeImageV5({
    actor: 'kar-explain-isolation-test',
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
  const evaluated = evaluateKar(session, { proposition: 'Can the customer cancel?', plan });
  return { session, evaluated };
}

test('explainKarResult validates session shape and isolates returned frontiers and selectedEvidence', () => {
  const { session, evaluated } = buildEvaluation();

  for (const badSession of [null, undefined, {}, { image: {} }, []]) {
    assert.throws(() => explainKarResult(badSession, evaluated), TypeError);
  }

  const explained = explainKarResult(session, evaluated);
  explained.frontiers.F_S.push('mutated');
  explained.selectedEvidence.push({ id: 'mutated', frontiers: [] });
  assert.equal(evaluated.certificate.frontiers.F_S.includes('mutated'), false);
  assert.equal(evaluated.selectedEvidence.some((row) => row.id === 'mutated'), false);

  // Inherited evaluation fields must not be treated as own evaluation metadata.
  const certWithProto = Object.assign(
    Object.create({ selectedEvidence: [{ id: 'ghost', frontiers: ['F_S'] }], plan: evaluated.plan }),
    structuredClone(evaluated.certificate)
  );
  const explainedCert = explainKarCertificate(certWithProto);
  assert.equal(explainedCert.anchor.mode, null);
  assert.equal(explainedCert.selectedEvidence.some((row) => row.id === 'ghost'), false);
});

test('the reasons of a decision without a set do not speak of a selected set', () => {
  const { session, evaluated } = buildEvaluation();
  const reasons = (result) => [
    ...new Set(
      [
        explainKarResult(session, result),
        explainKarCertificate(result.certificate),
      ].flatMap((explained) => explained.evidence.map((row) => row.reason))
    ),
  ];

  // Two distinct records are required, and the graph has one.
  const unsatisfied = evaluateKar(session, {
    proposition: 'Can the customer cancel?',
    plan: {
      ...evaluated.plan,
      floors: { ...evaluated.plan.floors, F_S: '2' },
    },
  });
  assert.equal(unsatisfied.status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS');
  assert.equal(unsatisfied.certificate.frontiers.F_S.length, 1);
  assert.deepEqual(reasons(unsatisfied), [
    'listed on a frontier while the decision did not select a set',
  ]);

  // A satisfied decision still names what it left out.
  const optional = evaluateKar(session, {
    proposition: 'Can the customer cancel?',
    plan: {
      ...evaluated.plan,
      requirements: { ...evaluated.plan.requirements, F_S: [] },
      coverageMode: 'nonempty',
      floors: { ...evaluated.plan.floors, F_S: '0' },
    },
  });
  assert.equal(optional.status, 'SATISFIED');
  assert.deepEqual(optional.certificate.evidenceIds, []);
  assert.deepEqual(reasons(optional), ['left out of the selected set']);
});

test('renderKarExplanation and renderKarEvaluation validate input objects', () => {
  for (const bad of [null, undefined, {}, [], 'bad']) {
    assert.throws(() => renderKarExplanation(bad), TypeError);
    assert.throws(() => renderKarEvaluation(bad), TypeError);
  }
});
