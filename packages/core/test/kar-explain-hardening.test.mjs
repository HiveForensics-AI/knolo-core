import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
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

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-explain-hardening-test',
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
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const session = createKarSession({
    image: image.bytes,
    graph: compiled.sidecar,
  });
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
    requirements: {
      F_S: ['cancel-allowed'],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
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
  const evaluation = evaluateKar(session, {
    proposition: 'Can the customer cancel?',
    plan,
  });
  assert.equal(evaluation.status, 'SATISFIED');
  return { session, plan, evaluation };
}

test('explainKarResult rejects double-wrapped, inherited, sparse, extra-key, and malformed certificates', () => {
  const { session, evaluation } = makeFixture();

  // Double-wrapped certificate envelope must be rejected.
  assert.throws(
    () =>
      explainKarCertificate({
        certificate: { certificate: evaluation.certificate },
      }),
    /requires a KAR evaluation or certificate/
  );

  // Inherited certificate or inherited certificate fields must be rejected.
  const inheritedEnvelope = Object.create({
    certificate: evaluation.certificate,
  });
  assert.throws(
    () => explainKarCertificate(inheritedEnvelope),
    /requires a KAR evaluation or certificate/
  );
  const certWithInheritedStatus = Object.create({
    status: evaluation.certificate.status,
  });
  Object.assign(certWithInheritedStatus, evaluation.certificate);
  delete certWithInheritedStatus.status;
  assert.throws(
    () => explainKarCertificate(certWithInheritedStatus),
    /requires a KAR evaluation or certificate/
  );

  // Extra unexpected own key on certificate must be rejected (cannot be stripped to match recompute).
  const certWithExtraKey = {
    ...structuredClone(evaluation.certificate),
    forged: true,
  };
  assert.throws(
    () =>
      explainKarResult(session, {
        ...structuredClone(evaluation),
        certificate: certWithExtraKey,
      }),
    /requires a KAR evaluation or certificate/
  );

  // Sparse arrays in evidenceIds, frontiers, choices, or witnesses must be rejected.
  const sparseEvidenceIds = new Array(1);
  assert.throws(
    () =>
      explainKarCertificate({
        ...structuredClone(evaluation.certificate),
        evidenceIds: sparseEvidenceIds,
      }),
    /requires a KAR evaluation or certificate/
  );

  const sparseWitnesses = new Array(1);
  assert.throws(
    () =>
      explainKarCertificate({
        ...structuredClone(evaluation.certificate),
        witnesses: sparseWitnesses,
      }),
    /requires a KAR evaluation or certificate/
  );

  // Malformed witness element or malformed decision.coverage must fail with a clean Error (not TypeError).
  const badWitness = structuredClone(evaluation.certificate);
  badWitness.witnesses = [
    { evidenceId: 'e1', frontier: 'F_S', anchorId: null, path: null },
  ];
  assert.throws(
    () => explainKarCertificate(badWitness),
    /requires a KAR evaluation or certificate/
  );

  const badCoverage = structuredClone(evaluation.certificate);
  badCoverage.status = 'UNSATISFIED_EVIDENCE_REQUIREMENTS';
  badCoverage.decision.status = 'UNSATISFIED_EVIDENCE_REQUIREMENTS';
  badCoverage.decision.coverage = {};
  assert.throws(
    () => explainKarCertificate(badCoverage),
    /requires a KAR evaluation or certificate/
  );

  // Negative zero in decision.cardinality or coverage must be rejected.
  const negZeroCardinality = structuredClone(evaluation.certificate);
  negZeroCardinality.decision.cardinality = -0;
  assert.throws(
    () => explainKarCertificate(negZeroCardinality),
    /requires a KAR evaluation or certificate/
  );

  // Malformed own selectedEvidence must be rejected.
  const sparseSelected = new Array(1);
  assert.throws(
    () =>
      explainKarCertificate({
        ...structuredClone(evaluation),
        selectedEvidence: sparseSelected,
      }),
    /requires valid selectedEvidence/
  );
});

test('explainKarResult reads envelope and certificate properties once and isolates returned structures', () => {
  const { session, evaluation } = makeFixture();
  const base = structuredClone(evaluation);

  let certReads = 0;
  let planReads = 0;
  let propReads = 0;
  let selectedReads = 0;
  let statusReads = 0;

  const cert = structuredClone(base.certificate);
  const realStatus = cert.status;
  Object.defineProperty(cert, 'status', {
    enumerable: true,
    configurable: true,
    get() {
      statusReads += 1;
      return statusReads === 1 ? realStatus : 'PLAN_INVALID';
    },
  });

  const envelope = {};
  Object.defineProperty(envelope, 'certificate', {
    enumerable: true,
    get() {
      certReads += 1;
      return certReads === 1 ? cert : null;
    },
  });
  Object.defineProperty(envelope, 'plan', {
    enumerable: true,
    get() {
      planReads += 1;
      return planReads === 1 ? base.plan : {};
    },
  });
  Object.defineProperty(envelope, 'proposition', {
    enumerable: true,
    get() {
      propReads += 1;
      return propReads === 1 ? base.proposition : 'tampered';
    },
  });
  Object.defineProperty(envelope, 'selectedEvidence', {
    enumerable: true,
    get() {
      selectedReads += 1;
      return selectedReads === 1 ? base.selectedEvidence : [];
    },
  });

  const explained = explainKarResult(session, envelope);
  assert.equal(certReads, 1);
  assert.equal(planReads, 1);
  assert.equal(propReads, 1);
  assert.equal(selectedReads, 1);
  assert.equal(statusReads, 1);
  assert.equal(explained.status, 'SATISFIED');
  assert.equal(explained.evidence[0].applicable, true);
  assert.equal(explained.evidence[0].necessaryForSelectedSet, true);

  // Mutating the returned explanation must not mutate the caller's certificate or plan.
  explained.frontiers.F_S.push('mutated');
  assert.notEqual(base.certificate.frontiers.F_S.at(-1), 'mutated');
  explained.anchor.witness[0].nodeId = 'mutated';
  assert.notEqual(base.plan.anchor.witness[0].nodeId, 'mutated');
});

test('explainKarResult rejects a malformed session with a clean TypeError', () => {
  const { evaluation } = makeFixture();
  // origin/main (#1558) requires explainKarResult to throw TypeError on an invalid session.
  assert.throws(() => explainKarResult({}, evaluation), TypeError);
  assert.throws(
    () => explainKarResult({}, evaluation),
    /requires a valid KAR session/
  );
});

test('renderKarExplanation and renderKarEvaluation enforce own properties, single-read, and dense arrays', () => {
  const { session, evaluation } = makeFixture();
  const explained = explainKarResult(session, evaluation);

  // Valid round-trip still works.
  assert.equal(renderKarExplanation(explained), explained.lines.join('\n'));
  const evalText = renderKarEvaluation(evaluation);
  assert.match(evalText, /STATUS\nSATISFIED/);
  assert.match(evalText, /KAR ROOT/);

  // Non-plain / inherited explanation and evaluation objects must be rejected.
  const inheritedExplanation = Object.create(explained);
  assert.throws(
    () => renderKarExplanation(inheritedExplanation),
    /requires a (KAR explanation object|valid own status)/
  );
  const missingStatusExplanation = { ...explained };
  delete missingStatusExplanation.status;
  assert.throws(
    () => renderKarExplanation(missingStatusExplanation),
    /requires a valid own status/
  );

  const inheritedEvaluation = Object.create(evaluation);
  assert.throws(
    () => renderKarEvaluation(inheritedEvaluation),
    /requires a (KAR evaluation object|valid own status)/
  );
  const missingStatusEvaluation = { ...evaluation };
  delete missingStatusEvaluation.status;
  assert.throws(
    () => renderKarEvaluation(missingStatusEvaluation),
    /requires a valid own status/
  );

  // Sparse frontiers or evidence arrays must be rejected.
  const sparseFrontiers = structuredClone(explained);
  sparseFrontiers.frontiers.F_S = new Array(1);
  assert.throws(
    () => renderKarExplanation(sparseFrontiers),
    /dense string array/
  );

  const sparseEvalFrontiers = structuredClone(evaluation);
  sparseEvalFrontiers.frontiers.F_S = new Array(1);
  assert.throws(
    () => renderKarEvaluation(sparseEvalFrontiers),
    /valid own frontiers record/
  );

  // Single-read check on certificate.roots.karRoot in renderKarEvaluation.
  const getterEval = structuredClone(evaluation);
  let karRootReads = 0;
  const realKarRoot = getterEval.certificate.roots.karRoot;
  Object.defineProperty(getterEval.certificate.roots, 'karRoot', {
    enumerable: true,
    get() {
      karRootReads += 1;
      return karRootReads === 1 ? realKarRoot : 'sha256-tampered';
    },
  });
  const rendered = renderKarEvaluation(getterEval);
  assert.equal(karRootReads, 1);
  assert.ok(rendered.includes(realKarRoot));
});

function sessionWithMatchingRoots(session, evaluation, overrides = {}) {
  return {
    image: { knowledgeRoot: evaluation.certificate.roots.knowledgeRoot },
    roots: { semanticRoot: evaluation.certificate.roots.semanticRoot },
    objects: session.objects,
    texts: session.texts,
    nodeById: session.nodeById,
    graph: session.graph,
    projection: session.projection,
    indexes: session.indexes,
    ...overrides,
  };
}

test('explainKarCertificate rejects cyclic envelopes and cyclic certificates', () => {
  const { evaluation } = makeFixture();
  const cyclicEnvelope = {};
  cyclicEnvelope.certificate = cyclicEnvelope;
  assert.throws(
    () => explainKarCertificate(cyclicEnvelope),
    /requires a KAR evaluation or certificate/
  );

  const cyclicCertificate = structuredClone(evaluation.certificate);
  cyclicCertificate.decision = cyclicCertificate;
  assert.throws(
    () => explainKarCertificate(cyclicCertificate),
    /requires a KAR evaluation or certificate/
  );

  const cyclicInner = { certificate: structuredClone(evaluation.certificate) };
  cyclicInner.certificate.roots = cyclicInner;
  assert.throws(
    () => explainKarCertificate(cyclicInner),
    /requires a KAR evaluation or certificate/
  );
});

test('explainKarCertificate rejects negative zero in decision.coverage and decision.redundancy', () => {
  const { evaluation } = makeFixture();
  for (const field of ['covered', 'required']) {
    const cert = structuredClone(evaluation.certificate);
    cert.decision.coverage.F_S[field] = -0;
    assert.throws(
      () => explainKarCertificate(cert),
      /requires a KAR evaluation or certificate/,
      field
    );
  }
  const withRedundancy = structuredClone(evaluation.certificate);
  withRedundancy.decision.redundancy = { numerator: 0, denominator: 1 };
  // Sanity: a valid redundancy is accepted before tampering.
  explainKarCertificate(withRedundancy);
  for (const field of ['numerator', 'denominator']) {
    const cert = structuredClone(withRedundancy);
    cert.decision.redundancy[field] = -0;
    assert.throws(
      () => explainKarCertificate(cert),
      /requires a KAR evaluation or certificate/,
      field
    );
  }
});

test('explainKarResult rejects fake Map sessions and malformed matching-root sessions without raw TypeError', () => {
  const { session, plan, evaluation } = makeFixture();
  const bare = structuredClone(evaluation.certificate);

  // Fake Map (no internal [[MapData]] slot) with matching roots and graph {}.
  const fakeSession = sessionWithMatchingRoots(session, evaluation, {
    objects: Object.create(Map.prototype),
    graph: {},
  });
  assert.throws(
    () => explainKarResult(fakeSession, bare),
    (error) =>
      error instanceof TypeError &&
      /requires a valid KAR session/.test(error.message)
  );
  assert.throws(
    () =>
      explainKarResult(fakeSession, {
        ...structuredClone(evaluation),
        plan,
        proposition: evaluation.proposition,
      }),
    /requires a valid KAR session/
  );
  const fakeTexts = sessionWithMatchingRoots(session, evaluation, {
    texts: Object.create(Map.prototype),
  });
  assert.throws(
    () => explainKarResult(fakeTexts, evaluation),
    /requires a valid KAR session/
  );

  // Real Map with an own overridden get/keys must not change lookups; pass bare so session.objects is actually queried.
  const overridden = new Map(session.objects);
  overridden.get = () => {
    throw new Error('overridden get must not be used');
  };
  const explainedOverride = explainKarResult(
    sessionWithMatchingRoots(session, evaluation, { objects: overridden }),
    bare
  );
  assert.equal(explainedOverride.status, 'SATISFIED');
  assert.deepEqual(
    explainedOverride.selectedEvidence,
    explainKarResult(session, bare).selectedEvidence
  );

  // Overridden texts.get and nodeById.keys must not throw during admissions/coversPlan recomputation.
  const normalExplained = explainKarResult(session, {
    ...structuredClone(evaluation),
    plan,
    proposition: evaluation.proposition,
  });
  assert.equal(normalExplained.status, 'SATISFIED');
  assert.ok(normalExplained.evidence.length > 0);
  assert.equal(normalExplained.evidence[0].applicable, true);
  assert.equal(normalExplained.evidence[0].necessaryForSelectedSet, true);

  let textsGetCalls = 0;
  const overriddenTexts = new Map(session.texts);
  overriddenTexts.get = () => {
    textsGetCalls += 1;
    throw new Error('overridden texts.get must not be used');
  };
  let nodeByIdKeysCalls = 0;
  const overriddenNodeById = new Map(session.nodeById);
  overriddenNodeById.keys = () => {
    nodeByIdKeysCalls += 1;
    throw new Error('overridden nodeById.keys must not be used');
  };
  const explainedOverrideMaps = explainKarResult(
    sessionWithMatchingRoots(session, evaluation, {
      texts: overriddenTexts,
      nodeById: overriddenNodeById,
    }),
    {
      ...structuredClone(evaluation),
      plan,
      proposition: evaluation.proposition,
    }
  );
  assert.equal(explainedOverrideMaps.status, 'SATISFIED');
  assert.equal(textsGetCalls, 0);
  assert.equal(nodeByIdKeysCalls, 0);
  assert.deepStrictEqual(
    explainedOverrideMaps.evidence,
    normalExplained.evidence
  );
  assert.equal(explainedOverrideMaps.evidence[0].applicable, true);
  assert.equal(explainedOverrideMaps.evidence[0].necessaryForSelectedSet, true);

  // Matching roots but malformed indexes: admissions recomputation fails closed (no raw internal TypeError).
  const badIndexes = sessionWithMatchingRoots(session, evaluation, {
    indexes: {},
  });
  const explainedBadIndexes = explainKarResult(badIndexes, {
    ...structuredClone(evaluation),
    plan,
  });
  assert.equal(explainedBadIndexes.status, 'SATISFIED');
  assert.equal(explainedBadIndexes.evidence[0].applicable, null);
});

test('explainKarResult omits malformed session object fields instead of polluting selectedEvidence', () => {
  const { session, evaluation } = makeFixture();
  const bare = structuredClone(evaluation.certificate);
  const [id] = bare.evidenceIds;
  const objects = new Map([
    [id, { id, text: 123, source: {}, metadata: 'abc' }],
  ]);
  const explained = explainKarResult(
    sessionWithMatchingRoots(session, evaluation, { objects }),
    bare
  );
  assert.equal(explained.selectedEvidence.length, 1);
  assert.equal('text' in explained.selectedEvidence[0], false);
  assert.equal('source' in explained.selectedEvidence[0], false);
  assert.equal('metadata' in explained.selectedEvidence[0], false);

  // Single-read getters on session objects.
  let textReads = 0;
  const getterObject = { id };
  Object.defineProperty(getterObject, 'text', {
    enumerable: true,
    get() {
      textReads += 1;
      return textReads === 1 ? 'first' : 42;
    },
  });
  const explainedGetter = explainKarResult(
    sessionWithMatchingRoots(session, evaluation, {
      objects: new Map([[id, getterObject]]),
    }),
    bare
  );
  assert.equal(textReads, 1);
  assert.equal(explainedGetter.selectedEvidence[0].text, 'first');
});

test('explainKarResult and explainKarCertificate reject non-enumerable, symbol, and extra keys', () => {
  const { session, evaluation } = makeFixture();
  const rejected = /requires a KAR evaluation or certificate/;

  // Blocking bypass: one root made non-enumerable plus an enumerable forged key keeps Object.keys length.
  const rootsBypass = structuredClone(evaluation.certificate);
  const realKarRoot = rootsBypass.roots.karRoot;
  Object.defineProperty(rootsBypass.roots, 'karRoot', {
    value: realKarRoot,
    enumerable: false,
    configurable: true,
  });
  rootsBypass.roots.forged = 'x';
  assert.equal(Object.keys(rootsBypass.roots).length, 10);
  assert.throws(() => explainKarCertificate(rootsBypass), rejected);
  assert.throws(
    () =>
      explainKarResult(session, {
        ...structuredClone(evaluation),
        certificate: rootsBypass,
      }),
    rejected
  );

  // Non-enumerable required certificate field is not promoted.
  const hiddenStatus = structuredClone(evaluation.certificate);
  Object.defineProperty(hiddenStatus, 'status', {
    value: hiddenStatus.status,
    enumerable: false,
  });
  assert.throws(() => explainKarCertificate(hiddenStatus), rejected);

  // Non-enumerable extra key and symbol keys are rejected.
  const hiddenExtra = structuredClone(evaluation.certificate);
  Object.defineProperty(hiddenExtra, 'hidden', { value: 1, enumerable: false });
  assert.throws(() => explainKarCertificate(hiddenExtra), rejected);
  const symbolCert = structuredClone(evaluation.certificate);
  symbolCert[Symbol('forged')] = true;
  assert.throws(() => explainKarCertificate(symbolCert), rejected);
  const symbolRoots = structuredClone(evaluation.certificate);
  symbolRoots.roots[Symbol('forged')] = true;
  assert.throws(() => explainKarCertificate(symbolRoots), rejected);

  // Non-enumerable certificate on an envelope.
  const hiddenEnvelope = { ...structuredClone(evaluation) };
  Object.defineProperty(hiddenEnvelope, 'certificate', {
    value: hiddenEnvelope.certificate,
    enumerable: false,
  });
  assert.throws(() => explainKarCertificate(hiddenEnvelope), rejected);

  // Extra keys (enumerable or not) on decision, choices, witnesses, path, coverage.
  const extraDecision = structuredClone(evaluation.certificate);
  extraDecision.decision.forged = true;
  assert.throws(() => explainKarCertificate(extraDecision), rejected);

  const extraChoice = structuredClone(evaluation.certificate);
  assert.ok(extraChoice.choices.length > 0);
  extraChoice.choices[0].forged = true;
  assert.throws(() => explainKarCertificate(extraChoice), rejected);

  const extraWitness = structuredClone(evaluation.certificate);
  assert.ok(extraWitness.witnesses.length > 0);
  extraWitness.witnesses[0].forged = true;
  assert.throws(() => explainKarCertificate(extraWitness), rejected);

  const extraPath = structuredClone(evaluation.certificate);
  assert.ok(extraPath.witnesses[0].path.length > 0);
  Object.defineProperty(extraPath.witnesses[0].path[0], 'hidden', {
    value: 1,
    enumerable: false,
  });
  assert.throws(() => explainKarCertificate(extraPath), rejected);

  const extraCoverage = structuredClone(evaluation.certificate);
  extraCoverage.decision.coverage.F_S.forged = 1;
  assert.throws(() => explainKarCertificate(extraCoverage), rejected);

  // Extra enumerable key on the evaluation envelope.
  const extraEnvelope = { ...structuredClone(evaluation), forged: true };
  assert.throws(() => explainKarCertificate(extraEnvelope), rejected);

  // Extra own property on an array.
  const extraArrayProp = structuredClone(evaluation.certificate);
  extraArrayProp.evidenceIds.forged = true;
  assert.throws(() => explainKarCertificate(extraArrayProp), rejected);
});

test('explainKarCertificate rejects giant sparse arrays promptly without pre-allocation', () => {
  const { evaluation } = makeFixture();
  const giant = structuredClone(evaluation.certificate);
  giant.evidenceIds = new Array(50_000_000);
  const started = process.hrtime.bigint();
  assert.throws(
    () => explainKarCertificate(giant),
    /requires a KAR evaluation or certificate/
  );
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  assert.ok(
    elapsedMs < 2000,
    'giant sparse array rejection took ' + elapsedMs + 'ms'
  );

  const giantWitnessPath = structuredClone(evaluation.certificate);
  giantWitnessPath.witnesses[0].path = new Array(50_000_000);
  assert.throws(
    () => explainKarCertificate(giantWitnessPath),
    /requires a KAR evaluation or certificate/
  );

  const giantSelected = new Array(50_000_000);
  assert.throws(
    () =>
      explainKarCertificate({
        ...structuredClone(evaluation),
        selectedEvidence: giantSelected,
      }),
    /requires valid selectedEvidence/
  );
});

test('renderKarExplanation reads evidence fields once and rejects giant sparse evidence arrays', () => {
  const { session, evaluation } = makeFixture();
  const explained = explainKarResult(session, evaluation);
  assert.ok(explained.evidence.length > 0);

  const getterExplanation = structuredClone(explained);
  let reasonReads = 0;
  const realReason = getterExplanation.evidence[0].reason;
  Object.defineProperty(getterExplanation.evidence[0], 'reason', {
    enumerable: true,
    get() {
      reasonReads += 1;
      return reasonReads === 1 ? realReason : 42;
    },
  });
  let statusReads = 0;
  Object.defineProperty(getterExplanation, 'status', {
    enumerable: true,
    get() {
      statusReads += 1;
      return statusReads === 1 ? 'SATISFIED' : 'bogus';
    },
  });
  const rendered = renderKarExplanation(getterExplanation);
  assert.equal(reasonReads, 1);
  assert.equal(statusReads, 1);
  assert.ok(rendered.includes(realReason));

  const sparseEvidence = structuredClone(explained);
  sparseEvidence.evidence = new Array(50_000_000);
  assert.throws(
    () => renderKarExplanation(sparseEvidence),
    /dense evidence array/
  );

  const hiddenReason = structuredClone(explained);
  Object.defineProperty(hiddenReason.evidence[0], 'reason', {
    value: hiddenReason.evidence[0].reason,
    enumerable: false,
  });
  assert.throws(
    () => renderKarExplanation(hiddenReason),
    /malformed evidence entry/
  );
});

test('explanation isolates nested metadata and returned coverage, roots, and paths from caller mutation', () => {
  const { session, evaluation } = makeFixture();

  // Provided selectedEvidence metadata is deep-cloned.
  const withMetadata = structuredClone(evaluation);
  withMetadata.selectedEvidence[0].metadata = {
    nested: { list: [{ deep: 'original' }] },
  };
  const explainedProvided = explainKarResult(session, withMetadata);
  explainedProvided.selectedEvidence[0].metadata.nested.list[0].deep =
    'mutated';
  assert.equal(
    withMetadata.selectedEvidence[0].metadata.nested.list[0].deep,
    'original'
  );
  explainedProvided.selectedEvidence[0].metadata.nested.added = true;
  assert.equal(
    'added' in withMetadata.selectedEvidence[0].metadata.nested,
    false
  );

  // Session object metadata is deep-cloned when selectedEvidence is derived.
  const bare = structuredClone(evaluation.certificate);
  const [id] = bare.evidenceIds;
  const sessionMetadata = { nested: { value: 'original' } };
  const derived = explainKarResult(
    sessionWithMatchingRoots(session, evaluation, {
      objects: new Map([[id, { id, text: 'text', metadata: sessionMetadata }]]),
    }),
    bare
  );
  assert.deepEqual(derived.selectedEvidence[0].metadata, {
    nested: { value: 'original' },
  });
  derived.selectedEvidence[0].metadata.nested.value = 'mutated';
  assert.equal(sessionMetadata.nested.value, 'original');

  // Cyclic metadata is rejected for provided selectedEvidence and omitted for session objects.
  const cyclicMetadata = {};
  cyclicMetadata.self = cyclicMetadata;
  const cyclicSelected = structuredClone(evaluation);
  cyclicSelected.selectedEvidence[0].metadata = cyclicMetadata;
  assert.throws(
    () => explainKarResult(session, cyclicSelected),
    /requires valid selectedEvidence/
  );
  const derivedCyclic = explainKarResult(
    sessionWithMatchingRoots(session, evaluation, {
      objects: new Map([[id, { id, metadata: cyclicMetadata }]]),
    }),
    bare
  );
  assert.equal('metadata' in derivedCyclic.selectedEvidence[0], false);

  // coverage, roots, evidence[0].path isolation.
  const explained = explainKarResult(session, evaluation);
  explained.coverage.F_S.covered = 999;
  assert.notEqual(evaluation.certificate.decision.coverage.F_S.covered, 999);
  explained.roots.karRoot = 'mutated';
  assert.notEqual(evaluation.certificate.roots.karRoot, 'mutated');
  explained.evidence[0].path.push({ node: 'mutated' });
  assert.equal(
    evaluation.certificate.witnesses.some((w) =>
      w.path.some((step) => step.node === 'mutated')
    ),
    false
  );
});

test('cloneMetadata rejects non-plain built-in objects, array accessors, and exponential DAGs', () => {
  const { session, evaluation } = makeFixture();
  const bare = structuredClone(evaluation.certificate);
  const [id] = bare.evidenceIds;

  const nonPlainSamples = [
    { when: new Date() },
    { map: new Map([['a', 1]]) },
    { set: new Set([1]) },
    { re: /abc/ },
    { err: new Error('x') },
    { bytes: new Uint8Array([65, 66]) },
  ];
  for (const sample of nonPlainSamples) {
    const provided = structuredClone(evaluation);
    provided.selectedEvidence[0].metadata = sample;
    assert.throws(
      () => explainKarResult(session, provided),
      /requires valid selectedEvidence/
    );

    const derived = explainKarResult(
      sessionWithMatchingRoots(session, evaluation, {
        objects: new Map([[id, { id, metadata: sample }]]),
      }),
      bare
    );
    assert.equal('metadata' in derived.selectedEvidence[0], false);
  }

  // Accessor inside an array in metadata must be rejected / omitted.
  const arrayWithAccessor = [];
  Object.defineProperty(arrayWithAccessor, '0', {
    enumerable: true,
    get() {
      return 'sneaky';
    },
  });
  const providedArrGetter = structuredClone(evaluation);
  providedArrGetter.selectedEvidence[0].metadata = { list: arrayWithAccessor };
  assert.throws(
    () => explainKarResult(session, providedArrGetter),
    /requires valid selectedEvidence/
  );

  const derivedArrGetter = explainKarResult(
    sessionWithMatchingRoots(session, evaluation, {
      objects: new Map([[id, { id, metadata: { list: arrayWithAccessor } }]]),
    }),
    bare
  );
  assert.equal('metadata' in derivedArrGetter.selectedEvidence[0], false);

  // 40-level acyclic DAG (2^40 visits if unbounded) must fail promptly.
  let dag = { leaf: 1 };
  for (let i = 0; i < 40; i += 1) dag = { a: dag, b: dag };
  const started = process.hrtime.bigint();
  const providedDag = structuredClone(evaluation);
  providedDag.selectedEvidence[0].metadata = dag;
  assert.throws(
    () => explainKarResult(session, providedDag),
    /requires valid selectedEvidence/
  );
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  assert.ok(
    elapsedMs < 2000,
    'DAG metadata rejection took ' + elapsedMs + 'ms'
  );

  const derivedDag = explainKarResult(
    sessionWithMatchingRoots(session, evaluation, {
      objects: new Map([[id, { id, metadata: dag }]]),
    }),
    bare
  );
  assert.equal('metadata' in derivedDag.selectedEvidence[0], false);
});

test('explainKarCertificate resists mutating getters, pre-key-check envelope getters, and Proxy trap divergence', () => {
  const { evaluation } = makeFixture();

  // Envelope getter on certificate must not execute before extra forged keys are rejected.
  let certGetterCalled = false;
  const forgedEnvelope = { ...structuredClone(evaluation), forged: true };
  Object.defineProperty(forgedEnvelope, 'certificate', {
    enumerable: true,
    get() {
      certGetterCalled = true;
      delete this.forged;
      return evaluation.certificate;
    },
  });
  assert.throws(
    () => explainKarCertificate(forgedEnvelope),
    /requires a KAR evaluation or certificate/
  );
  assert.equal(certGetterCalled, false);

  // Mutating getter on version deleting status and injecting a forged status on prototype
  // must never observe the inherited prototype status (uses the descriptor captured upfront).
  const mutatingCert = structuredClone(evaluation.certificate);
  const originalStatus = mutatingCert.status;
  Object.defineProperty(mutatingCert, 'version', {
    enumerable: true,
    get() {
      delete this.status;
      Object.setPrototypeOf(this, { status: 'ANCHOR_REJECTED' });
      return evaluation.certificate.version;
    },
  });
  const explained = explainKarCertificate(mutatingCert);
  assert.equal(explained.status, originalStatus);

  // Proxy with diverging getOwnPropertyDescriptor vs get trap: get trap must never be invoked.
  let proxyGetCalls = 0;
  const proxyCert = new Proxy(structuredClone(evaluation.certificate), {
    get(target, prop, receiver) {
      proxyGetCalls += 1;
      return Reflect.get(target, prop, receiver);
    },
  });
  const explainedProxy = explainKarCertificate(proxyCert);
  assert.equal(explainedProxy.status, originalStatus);
  assert.equal(proxyGetCalls, 0);
});

test('revoked Proxies and non-enumerable renderKarExplanation fields fail with expected error contracts', () => {
  const { session, evaluation } = makeFixture();
  const explained = explainKarResult(session, evaluation);

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(
    () => explainKarCertificate(revoked),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /requires a KAR evaluation or certificate/.test(err.message)
  );
  assert.throws(
    () => explainKarResult(revoked, evaluation),
    (err) =>
      err instanceof TypeError &&
      /requires a valid KAR session/.test(err.message)
  );
  assert.throws(
    () => renderKarExplanation(revoked),
    (err) =>
      err instanceof TypeError &&
      /requires a KAR explanation object/.test(err.message)
  );
  assert.throws(
    () => renderKarEvaluation(revoked),
    (err) =>
      err instanceof TypeError &&
      /requires a KAR evaluation object/.test(err.message)
  );

  // Non-enumerable own keys in renderKarExplanation must throw TypeError instead of being silently ignored.
  const hiddenFrontier = structuredClone(explained);
  Object.defineProperty(hiddenFrontier.frontiers, 'F_S', {
    value: hiddenFrontier.frontiers.F_S,
    enumerable: false,
  });
  assert.throws(() => renderKarExplanation(hiddenFrontier), TypeError);

  const hiddenGrounding = structuredClone(explained);
  Object.defineProperty(hiddenGrounding, 'grounding', {
    value: 'grounding',
    enumerable: false,
  });
  assert.throws(() => renderKarExplanation(hiddenGrounding), TypeError);

  const hiddenAbstention = structuredClone(explained);
  Object.defineProperty(hiddenAbstention, 'abstention', {
    value: null,
    enumerable: false,
  });
  assert.throws(() => renderKarExplanation(hiddenAbstention), TypeError);

  const hiddenRoots = structuredClone(explained);
  Object.defineProperty(hiddenRoots, 'roots', {
    value: hiddenRoots.roots,
    enumerable: false,
  });
  assert.throws(() => renderKarExplanation(hiddenRoots), TypeError);
});

test('throwing getters across session, certificate, envelope, and renderers honor error contracts', () => {
  const { session, evaluation } = makeFixture();
  const bare = structuredClone(evaluation.certificate);
  const firstId = bare.evidenceIds[0];

  // Session display object throwing getter on text/source/metadata must be omitted, not thrown.
  const badObj = { id: firstId };
  Object.defineProperty(badObj, 'text', {
    enumerable: true,
    get() {
      throw new Error('boom-text');
    },
  });
  Object.defineProperty(badObj, 'source', {
    enumerable: true,
    get() {
      throw 'evil-source';
    },
  });
  Object.defineProperty(badObj, 'metadata', {
    enumerable: true,
    get() {
      throw new RangeError('boom-meta');
    },
  });
  const explainedWithBadObj = explainKarResult(
    sessionWithMatchingRoots(session, evaluation, {
      objects: new Map([[firstId, badObj]]),
    }),
    bare
  );
  const row = explainedWithBadObj.selectedEvidence.find(
    (r) => r.id === firstId
  );
  assert.ok(row);
  assert.equal(row.text, undefined);
  assert.equal(row.source, undefined);
  assert.equal(row.metadata, undefined);

  // Invalid session whose getter throws RangeError must still throw TypeError.
  const badSession = {};
  Object.defineProperty(badSession, 'image', {
    enumerable: true,
    get() {
      throw new RangeError('boom');
    },
  });
  assert.throws(
    () => explainKarResult(badSession, evaluation),
    (err) =>
      err instanceof TypeError &&
      /requires a valid KAR session/.test(err.message)
  );

  // Certificate field getter throwing primitive / TypeError / RangeError must normalize to Error (not raw leak).
  for (const thrown of [
    new RangeError('boom'),
    new TypeError('raw-type'),
    'evil',
  ]) {
    const badCert = structuredClone(bare);
    Object.defineProperty(badCert, 'status', {
      enumerable: true,
      get() {
        throw thrown;
      },
    });
    assert.throws(
      () => explainKarCertificate(badCert),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /requires a KAR evaluation or certificate/.test(err.message)
    );

    const badEnv = structuredClone(evaluation);
    Object.defineProperty(badEnv, 'certificate', {
      enumerable: true,
      get() {
        throw thrown;
      },
    });
    assert.throws(
      () => explainKarCertificate(badEnv),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /requires a KAR evaluation or certificate/.test(err.message)
    );
  }

  // renderKarExplanation and renderKarEvaluation normalize throwing getters to TypeError.
  const explained = explainKarResult(session, evaluation);
  const badExplain = structuredClone(explained);
  Object.defineProperty(badExplain, 'status', {
    enumerable: true,
    get() {
      throw new RangeError('boom');
    },
  });
  assert.throws(() => renderKarExplanation(badExplain), TypeError);

  const badEval = structuredClone(evaluation);
  Object.defineProperty(badEval, 'status', {
    enumerable: true,
    get() {
      throw 'evil';
    },
  });
  assert.throws(() => renderKarEvaluation(badEval), TypeError);
});

test('rawPlan is snapshotted once before validatePlan, preventing witness TOCTOU and inherited plans', () => {
  const { evaluation } = makeFixture();
  const basePlan = structuredClone(evaluation.plan);

  // Mutating getter on plan.anchor.witness[0].nodeId: would pass validatePlan (reads 1-2) and crash groundingLine (read 3) without snapshot.
  const toctouPlan = structuredClone(basePlan);
  let nodeIdReads = 0;
  const witnessItem = {};
  Object.defineProperty(witnessItem, 'nodeId', {
    enumerable: true,
    get() {
      nodeIdReads += 1;
      if (nodeIdReads <= 2) return 'node-1';
      return {
        toString() {
          throw new Error('pwned');
        },
      };
    },
  });
  toctouPlan.anchor = { mode: 'supplied', witness: [witnessItem] };
  const explainedToctou = explainKarCertificate({
    ...structuredClone(evaluation),
    plan: toctouPlan,
  });
  assert.equal(nodeIdReads, 1);
  assert.equal(explainedToctou.grounding, 'grounding supplied node-1');

  // Inherited plan via Object.create(plan) must be rejected (plan treated as null).
  const inheritedPlan = Object.create(structuredClone(basePlan));
  const explainedInherited = explainKarCertificate({
    ...structuredClone(evaluation),
    plan: inheritedPlan,
  });
  assert.equal(explainedInherited.grounding, null);
  assert.equal(explainedInherited.anchor.mode, null);

  // Throwing getter inside rawPlan must not crash explainKarCertificate.
  const throwingPlan = structuredClone(basePlan);
  Object.defineProperty(throwingPlan, 'depth', {
    enumerable: true,
    get() {
      throw new Error('boom-plan');
    },
  });
  const explainedThrowing = explainKarCertificate({
    ...structuredClone(evaluation),
    plan: throwingPlan,
  });
  assert.equal(explainedThrowing.grounding, null);

  // Negative zero inside rawPlan must be rejected by strict plan snapshot.
  const negZeroPlan = structuredClone(basePlan);
  negZeroPlan.depth = -0;
  const explainedNegZero = explainKarCertificate({
    ...structuredClone(evaluation),
    plan: negZeroPlan,
  });
  assert.equal(explainedNegZero.grounding, null);
});

test('metadata enforces node budget on huge dense arrays/objects, rejects -0, and buildExplanation invokes ownKeys once', () => {
  const { session, evaluation } = makeFixture();

  // Giant dense array in metadata must be rejected immediately via remaining node budget (no 2M element clone).
  const bigArrEval = structuredClone(evaluation);
  bigArrEval.selectedEvidence[0].metadata = {
    big: new Array(2_000_000).fill(1),
  };
  const t0 = performance.now();
  assert.throws(
    () => explainKarCertificate(bigArrEval),
    /requires valid selectedEvidence entries/
  );
  assert.ok(
    performance.now() - t0 < 2000,
    'giant dense array rejection should be prompt'
  );

  // Huge flat object exceeding MAX_METADATA_NODES must also be rejected promptly.
  const bigObj = {};
  for (let i = 0; i < 10_050; i += 1) bigObj['k' + i] = 1;
  const bigObjEval = structuredClone(evaluation);
  bigObjEval.selectedEvidence[0].metadata = bigObj;
  assert.throws(
    () => explainKarCertificate(bigObjEval),
    /requires valid selectedEvidence entries/
  );

  // Negative zero in metadata must be rejected.
  const negZeroMetaEval = structuredClone(evaluation);
  negZeroMetaEval.selectedEvidence[0].metadata = { score: -0 };
  assert.throws(
    () => explainKarCertificate(negZeroMetaEval),
    /requires valid selectedEvidence entries/
  );

  // Single Reflect.ownKeys call on resultRecord for both bare certificate and evaluation envelope.
  let bareOwnKeysCalls = 0;
  const bareProxy = new Proxy(structuredClone(evaluation.certificate), {
    ownKeys(target) {
      bareOwnKeysCalls += 1;
      return Reflect.ownKeys(target);
    },
  });
  explainKarCertificate(bareProxy);
  assert.equal(bareOwnKeysCalls, 1);

  let evalOwnKeysCalls = 0;
  const evalProxy = new Proxy(structuredClone(evaluation), {
    ownKeys(target) {
      evalOwnKeysCalls += 1;
      return Reflect.ownKeys(target);
    },
  });
  explainKarCertificate(evalProxy);
  assert.equal(evalOwnKeysCalls, 1);

  // Built-in objects (Date, Map) must be rejected for anchor, frontiers, abstention, and roots in renderKarExplanation.
  const explained = explainKarResult(session, evaluation);
  for (const field of ['anchor', 'frontiers', 'abstention', 'roots']) {
    for (const builtin of [new Date(), new Map()]) {
      const bad = structuredClone(explained);
      bad[field] = builtin;
      assert.throws(
        () => renderKarExplanation(bad),
        TypeError,
        field + ' must reject ' + builtin.constructor.name
      );
    }
  }
});

function hijackCall(fn) {
  Object.defineProperty(fn, 'call', {
    configurable: true,
    value() {
      throw new Error('hijacked Function.prototype.call on getter');
    },
  });
  return fn;
}

test('getters with a hijacked own call property are invoked via Reflect.apply', () => {
  const { session, evaluation } = makeFixture();
  const baseline = explainKarCertificate(structuredClone(evaluation));

  // Envelope certificate getter with hijacked .call.
  const env = structuredClone(evaluation);
  const cert = env.certificate;
  delete env.certificate;
  let certReads = 0;
  Object.defineProperty(env, 'certificate', {
    enumerable: true,
    configurable: true,
    get: hijackCall(function () {
      certReads += 1;
      return cert;
    }),
  });
  const viaEnvelope = explainKarCertificate(env);
  assert.equal(certReads, 1);
  assert.deepEqual(viaEnvelope, baseline);

  // Bare certificate field getter with hijacked .call.
  const bare = structuredClone(evaluation.certificate);
  const status = bare.status;
  delete bare.status;
  let statusReads = 0;
  Object.defineProperty(bare, 'status', {
    enumerable: true,
    configurable: true,
    get: hijackCall(function () {
      statusReads += 1;
      return status;
    }),
  });
  assert.deepEqual(
    explainKarCertificate(bare),
    explainKarCertificate(structuredClone(evaluation.certificate))
  );
  assert.equal(statusReads, 1);

  // Array element accessor with hijacked .call.
  const arrCert = structuredClone(evaluation.certificate);
  const ids = arrCert.evidenceIds;
  const first = ids[0];
  Object.defineProperty(ids, '0', {
    enumerable: true,
    configurable: true,
    get: hijackCall(function () {
      return first;
    }),
  });
  assert.deepEqual(
    explainKarCertificate(arrCert),
    explainKarCertificate(structuredClone(evaluation.certificate))
  );

  // Plan getter with hijacked .call still yields the validated plan.
  const planEnv = structuredClone(evaluation);
  const plan = planEnv.plan;
  delete planEnv.plan;
  Object.defineProperty(planEnv, 'plan', {
    enumerable: true,
    configurable: true,
    get: hijackCall(function () {
      return plan;
    }),
  });
  assert.deepEqual(explainKarCertificate(planEnv), baseline);

  // Renderers: hijacked getter on explanation.status.
  const explained = explainKarResult(session, evaluation);
  const rendered = renderKarExplanation(explained);
  const hijackedExplanation = structuredClone(explained);
  const explainedStatus = hijackedExplanation.status;
  delete hijackedExplanation.status;
  Object.defineProperty(hijackedExplanation, 'status', {
    enumerable: true,
    configurable: true,
    get: hijackCall(function () {
      return explainedStatus;
    }),
  });
  assert.equal(renderKarExplanation(hijackedExplanation), rendered);

  // Session field getter with hijacked .call.
  const hijackedSession = Object.create(Object.getPrototypeOf(session));
  for (const key of Reflect.ownKeys(session)) {
    if (key === 'image') continue;
    Object.defineProperty(
      hijackedSession,
      key,
      Object.getOwnPropertyDescriptor(session, key)
    );
  }
  const image = session.image;
  Object.defineProperty(hijackedSession, 'image', {
    enumerable: true,
    configurable: true,
    get: hijackCall(function () {
      return image;
    }),
  });
  assert.deepEqual(
    explainKarResult(hijackedSession, evaluation),
    explainKarResult(session, evaluation)
  );
});

test('polluted Object.prototype setters do not alter snapshots and proxy -0 array length is rejected', () => {
  const { evaluation } = makeFixture();
  const bare = structuredClone(evaluation.certificate);
  const baseline = explainKarCertificate(structuredClone(bare));
  const pollutedKeys = [
    'F_S',
    'F_O',
    'status',
    'profile',
    'redundancy',
    'relation',
    'text',
    'source',
    'metadata',
    'knowledgeRoot',
    'karRoot',
  ];
  const polluted = [];
  try {
    for (const key of pollutedKeys) {
      Object.defineProperty(Object.prototype, key, {
        configurable: true,
        set() {
          polluted.push(key);
        },
        get() {
          return undefined;
        },
      });
    }
    const explained = explainKarCertificate(structuredClone(bare));
    assert.equal(
      polluted.length,
      0,
      'inherited setters invoked: ' + polluted.join(',')
    );
    for (const frontier of ['F_S', 'F_O', 'F_Q', 'F_T', 'F_A']) {
      assert.equal(Object.hasOwn(explained.frontiers, frontier), true);
      assert.deepEqual(
        explained.frontiers[frontier],
        baseline.frontiers[frontier]
      );
    }
  } finally {
    for (const key of pollutedKeys) delete Object.prototype[key];
  }

  // A Proxy array reporting length -0 must be rejected rather than treated as an empty array.
  const negZeroLength = new Proxy([], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length')
        return {
          value: -0,
          writable: true,
          enumerable: false,
          configurable: false,
        };
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  const { session } = makeFixture();
  const explained = explainKarResult(session, evaluation);
  const bad = structuredClone(explained);
  bad.frontiers.F_S = negZeroLength;
  assert.throws(() => renderKarExplanation(bad), TypeError);
});

test('isRealMap rejects revoked Proxies and throwing getPrototypeOf traps with the session TypeError', () => {
  const { session, evaluation } = makeFixture();
  const isSessionTypeError = (err) =>
    err instanceof TypeError &&
    /requires a valid KAR session/.test(err.message);

  for (const field of ['objects', 'texts', 'nodeById']) {
    const throwing = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw 'evil';
        },
      }
    );
    assert.throws(
      () => explainKarResult({ ...session, [field]: throwing }, evaluation),
      isSessionTypeError,
      field + ' proxy with throwing getPrototypeOf'
    );

    const { proxy, revoke } = Proxy.revocable(new Map(), {});
    revoke();
    assert.throws(
      () => explainKarResult({ ...session, [field]: proxy }, evaluation),
      isSessionTypeError,
      field + ' revoked proxy'
    );
  }
});

test('polluted Object.prototype get/set/value descriptor keys and setters on session-derived rows do not change explanations', () => {
  const { session, evaluation } = makeFixture();
  const bare = structuredClone(evaluation.certificate);
  const firstId = bare.evidenceIds[0];
  const displayObject = {
    id: firstId,
    text: 'display text',
    source: 'policy.txt',
    metadata: { page: 3, tags: ['a', 'b'] },
  };
  const matching = sessionWithMatchingRoots(session, evaluation, {
    objects: new Map([[firstId, displayObject]]),
  });

  const baselineCert = explainKarCertificate(structuredClone(evaluation));
  const baselineBare = explainKarCertificate(structuredClone(bare));
  const baselineSession = explainKarResult(matching, structuredClone(bare));
  const row = baselineSession.selectedEvidence.find((r) => r.id === firstId);
  assert.equal(row.text, 'display text');
  assert.equal(row.source, 'policy.txt');
  assert.deepEqual(row.metadata, { page: 3, tags: ['a', 'b'] });
  const baselineRender = renderKarExplanation(baselineSession);

  // Descriptor inspection keys polluted on Object.prototype.
  for (const key of ['get', 'set', 'value']) {
    Object.defineProperty(Object.prototype, key, {
      configurable: true,
      writable: true,
      value:
        key === 'get'
          ? function () {
              return 'polluted';
            }
          : function () {},
    });
    try {
      assert.deepEqual(
        explainKarCertificate(structuredClone(evaluation)),
        baselineCert,
        key + ' pollution (envelope)'
      );
      assert.deepEqual(
        explainKarCertificate(structuredClone(bare)),
        baselineBare,
        key + ' pollution (certificate)'
      );
      assert.deepEqual(
        explainKarResult(matching, structuredClone(bare)),
        baselineSession,
        key + ' pollution (session rows)'
      );
      assert.equal(
        renderKarExplanation(structuredClone(baselineSession)),
        baselineRender,
        key + ' pollution (render)'
      );
    } finally {
      delete Object.prototype[key];
    }
  }

  // Inherited setters on display fields of session-derived selectedEvidence rows.
  const setterKeys = ['text', 'source', 'metadata'];
  const invoked = [];
  try {
    for (const key of setterKeys) {
      Object.defineProperty(Object.prototype, key, {
        configurable: true,
        set() {
          invoked.push(key);
        },
        get() {
          return undefined;
        },
      });
    }
    const explained = explainKarResult(matching, structuredClone(bare));
    assert.equal(
      invoked.length,
      0,
      'inherited setters invoked: ' + invoked.join(',')
    );
    const outRow = explained.selectedEvidence.find((r) => r.id === firstId);
    for (const key of setterKeys)
      assert.equal(
        Object.hasOwn(outRow, key),
        true,
        key + ' must be an own property'
      );
  } finally {
    for (const key of setterKeys) delete Object.prototype[key];
  }

  // Inherited setter on queryTerm and inherited data properties for omitted plan keys.
  Object.defineProperty(Object.prototype, 'queryTerm', {
    configurable: true,
    set() {
      invoked.push('queryTerm');
    },
    get() {
      return undefined;
    },
  });
  try {
    const explained = explainKarCertificate(structuredClone(evaluation));
    assert.equal(invoked.includes('queryTerm'), false);
    assert.deepEqual(explained, baselineCert);
    if (baselineCert.anchor.witness) {
      for (const w of explained.anchor.witness ?? []) {
        if (
          baselineCert.anchor.witness.some(
            (b) => b.nodeId === w.nodeId && b.queryTerm !== undefined
          )
        ) {
          assert.equal(Object.hasOwn(w, 'queryTerm'), true);
        }
      }
    }
  } finally {
    delete Object.prototype.queryTerm;
  }

  // Data property polluted for an omitted optional plan key must not be observed through the snapshot.
  const planWithoutLexical = structuredClone(evaluation);
  delete planWithoutLexical.plan.lexical;
  const withoutLexical = explainKarCertificate(
    structuredClone(planWithoutLexical)
  );
  Object.defineProperty(Object.prototype, 'lexical', {
    configurable: true,
    writable: true,
    value: { frontier: 'F_S', evidenceIds: ['polluted'] },
  });
  try {
    assert.deepEqual(
      explainKarCertificate(structuredClone(planWithoutLexical)),
      withoutLexical
    );
  } finally {
    delete Object.prototype.lexical;
  }
});

test('polluted Object.prototype data properties for optional relation, queryTerm, source, and text are not injected', () => {
  const { session, evaluation } = makeFixture();
  const baseNoQueryTerm = structuredClone(evaluation);
  for (const w of baseNoQueryTerm.plan.anchor.witness) {
    delete w.queryTerm;
  }
  const baseSelectedMinimal = structuredClone(evaluation);
  baseSelectedMinimal.selectedEvidence =
    baseSelectedMinimal.selectedEvidence.map((row) => ({
      id: row.id,
      frontiers: [...row.frontiers],
    }));

  const baselineResult = explainKarResult(
    session,
    structuredClone(baseNoQueryTerm)
  );
  const baselineCert = explainKarCertificate(structuredClone(baseNoQueryTerm));
  const baselineRendered = renderKarEvaluation(
    structuredClone(baseSelectedMinimal)
  );

  // Verify the fixture actually exercises the omitted optional fields.
  assert.ok(
    baselineCert.evidence.some(
      (e) => e.path.length > 0 && !Object.hasOwn(e.path[0], 'relation')
    ),
    'fixture must include a path step without own relation'
  );
  assert.ok(
    baselineCert.anchor.witness &&
      baselineCert.anchor.witness.length > 0 &&
      !Object.hasOwn(baselineCert.anchor.witness[0], 'queryTerm'),
    'fixture must include a witness without own queryTerm'
  );
  assert.ok(
    baseSelectedMinimal.selectedEvidence.length > 0 &&
      !Object.hasOwn(baseSelectedMinimal.selectedEvidence[0], 'source') &&
      !Object.hasOwn(baseSelectedMinimal.selectedEvidence[0], 'text'),
    'fixture must include selectedEvidence without own source/text'
  );

  const polluted = {
    relation: 'forged-rel',
    queryTerm: 'forged-query',
    source: 'forged-source',
    text: 'forged-text',
  };
  for (const [key, value] of Object.entries(polluted)) {
    Object.defineProperty(Object.prototype, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
  try {
    const explainedResult = explainKarResult(
      session,
      structuredClone(baseNoQueryTerm)
    );
    const explainedCert = explainKarCertificate(
      structuredClone(baseNoQueryTerm)
    );
    const renderedEval = renderKarEvaluation(
      structuredClone(baseSelectedMinimal)
    );

    assert.deepEqual(explainedResult, baselineResult);
    assert.deepEqual(explainedCert, baselineCert);
    assert.equal(renderedEval, baselineRendered);

    for (const ev of explainedCert.evidence) {
      assert.equal(ev.relations.includes('forged-rel'), false);
    }
    for (const w of explainedCert.anchor.witness ?? []) {
      assert.equal(Object.hasOwn(w, 'queryTerm'), false);
    }
    assert.equal(
      explainedCert.grounding?.includes('forged-query') ?? false,
      false
    );
    assert.equal(explainedCert.lines.join('\n').includes('forged-rel'), false);
    assert.equal(
      explainedCert.lines.join('\n').includes('forged-query'),
      false
    );
    assert.equal(renderedEval.includes('forged-source'), false);
    assert.equal(renderedEval.includes('forged-text'), false);
  } finally {
    for (const key of Object.keys(polluted)) {
      delete Object.prototype[key];
    }
  }
});

test('cross-realm JSON records preserve grounding, evidence, and rendered output while rejecting foreign class instances', () => {
  const { session, evaluation, plan } = makeFixture();
  const localExplained = explainKarResult(session, structuredClone(evaluation));
  const localRendered = renderKarExplanation(localExplained);
  assert.equal(typeof localExplained.grounding, 'string');
  assert.ok(localExplained.grounding.length > 0);

  // 1. Foreign JSON plan inside a local evaluation preserves supplied grounding.
  const foreignPlan = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(plan),
  });
  const withForeignPlan = explainKarResult(session, {
    ...structuredClone(evaluation),
    plan: foreignPlan,
  });
  assert.equal(withForeignPlan.grounding, localExplained.grounding);
  assert.deepStrictEqual(withForeignPlan.evidence, localExplained.evidence);
  assert.deepStrictEqual(withForeignPlan.anchor, localExplained.anchor);

  // 2. Full foreign evaluation preserves grounding, selectedEvidence, evidence, and rendered output.
  const foreignEvaluation = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(evaluation),
  });
  const fromForeignEval = explainKarResult(session, foreignEvaluation);
  assert.equal(fromForeignEval.grounding, localExplained.grounding);
  assert.deepStrictEqual(fromForeignEval.evidence, localExplained.evidence);
  assert.deepStrictEqual(
    fromForeignEval.selectedEvidence,
    localExplained.selectedEvidence
  );
  assert.equal(renderKarExplanation(fromForeignEval), localRendered);

  // 3. Rendering an equivalent foreign explanation produces identical output.
  const foreignExplanation = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(localExplained),
  });
  assert.equal(renderKarExplanation(foreignExplanation), localRendered);

  // 4. Foreign custom class instances, built-ins, and inherited objects remain strictly rejected.
  const foreignClassPlan = vm.runInNewContext(
    'class P {}; Object.assign(new P(), JSON.parse(raw))',
    {
      raw: JSON.stringify(plan),
    }
  );
  const withForeignClassPlan = explainKarResult(session, {
    ...structuredClone(evaluation),
    plan: foreignClassPlan,
  });
  assert.equal(withForeignClassPlan.grounding, null);

  const foreignInheritedPlan = vm.runInNewContext(
    'Object.create(JSON.parse(raw))',
    {
      raw: JSON.stringify(plan),
    }
  );
  const withForeignInheritedPlan = explainKarResult(session, {
    ...structuredClone(evaluation),
    plan: foreignInheritedPlan,
  });
  assert.equal(withForeignInheritedPlan.grounding, null);

  const foreignDateAnchor = vm.runInNewContext('new Date()');
  assert.throws(
    () =>
      renderKarExplanation({
        ...structuredClone(localExplained),
        anchor: foreignDateAnchor,
      }),
    TypeError
  );
  const foreignClassAnchor = vm.runInNewContext(
    'class A { constructor() { this.anchorRoot = null; } }; new A()'
  );
  assert.throws(
    () =>
      renderKarExplanation({
        ...structuredClone(localExplained),
        anchor: foreignClassAnchor,
      }),
    TypeError
  );
});

test('supplied witness optional queryTerm: undefined normalizes to absence with parity while invalid fields still reject', () => {
  const { session, evaluation, plan } = makeFixture();
  const planOmitted = structuredClone(plan);
  for (const w of planOmitted.anchor.witness) {
    delete w.queryTerm;
  }
  const planUndefined = structuredClone(planOmitted);
  for (const w of planUndefined.anchor.witness) {
    w.queryTerm = undefined;
  }
  const planString = structuredClone(planOmitted);
  planString.anchor.witness[0].queryTerm = 'cancel';

  const explainedOmitted = explainKarResult(session, {
    ...structuredClone(evaluation),
    plan: planOmitted,
  });
  const explainedUndefined = explainKarResult(session, {
    ...structuredClone(evaluation),
    plan: planUndefined,
  });
  const explainedString = explainKarResult(session, {
    ...structuredClone(evaluation),
    plan: planString,
  });

  assert.equal(typeof explainedOmitted.grounding, 'string');
  assert.equal(explainedUndefined.grounding, explainedOmitted.grounding);
  assert.deepStrictEqual(explainedUndefined.anchor, explainedOmitted.anchor);
  assert.deepStrictEqual(
    explainedUndefined.evidence,
    explainedOmitted.evidence
  );
  assert.equal(typeof explainedString.grounding, 'string');
  assert.ok(explainedString.grounding.includes('cancel'));

  // Invalid queryTerm type or required fields explicitly set to undefined must still be rejected.
  const planBadQueryTerm = structuredClone(planOmitted);
  planBadQueryTerm.anchor.witness[0].queryTerm = 123;
  assert.equal(
    explainKarResult(session, {
      ...structuredClone(evaluation),
      plan: planBadQueryTerm,
    }).grounding,
    null
  );

  const planMissingNodeId = structuredClone(planOmitted);
  planMissingNodeId.anchor.witness[0].nodeId = undefined;
  assert.equal(
    explainKarResult(session, {
      ...structuredClone(evaluation),
      plan: planMissingNodeId,
    }).grounding,
    null
  );

  const planUndefinedAsOf = {
    ...structuredClone(planOmitted),
    asOf: undefined,
  };
  assert.equal(
    explainKarResult(session, {
      ...structuredClone(evaluation),
      plan: planUndefinedAsOf,
    }).grounding,
    null
  );
});

test('evaluateKar public witness objects retain ordinary Object.prototype shape matching JSON round-trip', () => {
  const { evaluation } = makeFixture();
  assert.ok(evaluation.plan && evaluation.plan.anchor.mode === 'supplied');
  for (const witness of evaluation.plan.anchor.witness) {
    assert.equal(Object.getPrototypeOf(witness), Object.prototype);
  }
  assert.deepStrictEqual(
    evaluation.plan,
    JSON.parse(JSON.stringify(evaluation.plan))
  );
});
