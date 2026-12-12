import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import { floorMicros } from '../dist/experimental/kar/cover.js';
import { prepareGraph } from '../dist/experimental/kar/graph.js';
import {
  createKarCoverage,
  createKarDossier,
  createKarProjectionSession,
  createKarSession,
  evaluateKar,
  evaluateKarProjection,
  renderKarCoverage,
  renderKarDossier,
  validateKarResult,
  validateKarSidecar,
  verifyKar,
  verifyKarCoverage,
  verifyKarDossier,
  verifyKarProjection,
} from '../dist/experimental/kar/index.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function buildFixture(
  relationType = 'supports',
  frontierMap = { supports: 'F_S' }
) {
  const image = createKnowledgeImageV5({
    actor: 'kar-integrity-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'The policy permits cancellation before arrival.'
        ),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const evidence = image.objects.map((object) => ({
    id: object.id,
    text: decoder.decode(object.bytes),
  }));
  evidence.sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0
  );
  const projection = { version: 1, evidence };
  const knowledgeRoot = digest(projection);
  const evidenceId = image.objects[0].id;
  const graph = {
    version: 1,
    knowledgeRoot,
    provenance: { producer: 'test', note: 'integrity' },
    nodes: [{ id: 'lodging' }, { id: 'policy' }],
    relations: [
      { id: 'r1', from: 'lodging', relation: relationType, to: 'policy' },
    ],
    bindings: [
      {
        id: 'b1',
        nodeId: 'policy',
        evidenceId,
        requirements: ['cancel-allowed'],
      },
    ],
  };
  const sidecar = {
    version: 1,
    stateRoot: image.stateRoot,
    objectRoot: image.commit.objectRoot,
    commitDigest: image.commitDigest,
    knowledgeRoot,
    graph,
  };
  const plan = {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: 'lodging', queryTerm: 'cancel' }],
    },
    frontierMap,
    depth: 1,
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
    asOf: '2026-10-10',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 16,
      maxClosureEdges: 16,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 1000,
    },
    lexical: null,
  };
  return {
    image,
    projection,
    sidecar,
    graph,
    plan,
    evidenceId,
    proposition: 'Can the guest cancel?',
  };
}

test('verifyKar fails closed on forged evaluation envelopes, nested wrappers, and cycles', () => {
  const fx = buildFixture();
  const session = createKarSession({
    image: fx.image.bytes,
    graph: fx.sidecar,
  });
  const evaluation = evaluateKar(session, {
    proposition: fx.proposition,
    plan: fx.plan,
  });

  // Baseline raw certificate, minimal wrapper, and full evaluation still verify.
  assert.equal(
    verifyKar({
      image: fx.image.bytes,
      graph: fx.sidecar,
      proposition: fx.proposition,
      plan: fx.plan,
      result: evaluation,
    }).ok,
    true
  );
  assert.equal(
    verifyKar({
      image: fx.image.bytes,
      graph: fx.sidecar,
      proposition: fx.proposition,
      plan: fx.plan,
      result: evaluation.certificate,
    }).ok,
    true
  );
  assert.equal(
    verifyKar({
      image: fx.image.bytes,
      graph: fx.sidecar,
      proposition: fx.proposition,
      plan: fx.plan,
      result: { certificate: evaluation.certificate },
    }).ok,
    true
  );

  // Non-string proposition on envelope must fail closed.
  for (const badProp of [null, 123, false, [], { text: fx.proposition }]) {
    const forged = { ...structuredClone(evaluation), proposition: badProp };
    const verdict = verifyKar({
      image: fx.image.bytes,
      graph: fx.sidecar,
      proposition: fx.proposition,
      plan: fx.plan,
      result: forged,
    });
    assert.equal(
      verdict.ok,
      false,
      `expected non-string proposition ${JSON.stringify(badProp)} to fail`
    );
    assert.equal(verdict.code, 'KAR_RESULT_MISMATCH');
  }

  // Forged api, outer version, and injected extra envelope keys must fail closed.
  const badApi = { ...structuredClone(evaluation), api: 'production' };
  assert.equal(
    verifyKar({
      image: fx.image.bytes,
      graph: fx.sidecar,
      proposition: fx.proposition,
      plan: fx.plan,
      result: badApi,
    }).ok,
    false
  );

  const badVersion = {
    ...structuredClone(evaluation),
    version: 'kar-2-proven',
  };
  assert.equal(
    verifyKar({
      image: fx.image.bytes,
      graph: fx.sidecar,
      proposition: fx.proposition,
      plan: fx.plan,
      result: badVersion,
    }).ok,
    false
  );

  const injectedClaim = { ...structuredClone(evaluation), claimProven: true };
  assert.equal(
    verifyKar({
      image: fx.image.bytes,
      graph: fx.sidecar,
      proposition: fx.proposition,
      plan: fx.plan,
      result: injectedClaim,
    }).ok,
    false
  );

  // Nested certificate wrappers must be rejected instead of recursively unwrapped.
  const nested = {
    certificate: {
      certificate: evaluation.certificate,
      status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
      proposition: 'Forged inner proposition',
    },
  };
  const nestedVerdict = verifyKar({
    image: fx.image.bytes,
    graph: fx.sidecar,
    proposition: fx.proposition,
    plan: fx.plan,
    result: nested,
  });
  assert.equal(nestedVerdict.ok, false);
  assert.equal(nestedVerdict.code, 'KAR_RESULT_INVALID');

  // Deeply nested and self-referential certificate objects must fail closed without RangeError.
  let deep = evaluation.certificate;
  for (let i = 0; i < 2000; i += 1) deep = { certificate: deep };
  const deepVerdict = verifyKar({
    image: fx.image.bytes,
    graph: fx.sidecar,
    proposition: fx.proposition,
    plan: fx.plan,
    result: deep,
  });
  assert.equal(deepVerdict.ok, false);
  assert.equal(deepVerdict.code, 'KAR_RESULT_INVALID');

  const cyclic = {};
  cyclic.certificate = cyclic;
  const cyclicVerdict = verifyKar({
    image: fx.image.bytes,
    graph: fx.sidecar,
    proposition: fx.proposition,
    plan: fx.plan,
    result: cyclic,
  });
  assert.equal(cyclicVerdict.ok, false);
  assert.equal(cyclicVerdict.code, 'KAR_RESULT_INVALID');
});

test('verifyKarProjection, validateKarResult, and validateKarSidecar reject forged envelopes and extra keys', () => {
  const fx = buildFixture();
  const projSession = createKarProjectionSession({
    image: fx.projection,
    graph: fx.graph,
  });
  const projEval = evaluateKar(projSession, {
    proposition: fx.proposition,
    plan: fx.plan,
  });
  const rawCert = evaluateKarProjection(
    fx.projection,
    fx.graph,
    fx.proposition,
    fx.plan
  );

  assert.equal(
    verifyKarProjection(
      fx.projection,
      fx.graph,
      fx.proposition,
      fx.plan,
      rawCert
    ).ok,
    true
  );
  assert.equal(
    verifyKarProjection(
      fx.projection,
      fx.graph,
      fx.proposition,
      fx.plan,
      projEval
    ).ok,
    true
  );

  // Forged outer envelope around a valid certificate must fail verifyKarProjection.
  const forgedProjEnvelope = {
    certificate: rawCert,
    status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
    proposition: 'Completely different claim',
    api: 'production',
    claimProven: true,
  };
  const projVerdict = verifyKarProjection(
    fx.projection,
    fx.graph,
    fx.proposition,
    fx.plan,
    forgedProjEnvelope
  );
  assert.equal(projVerdict.ok, false);
  assert.equal(projVerdict.code, 'KAR_RESULT_MISMATCH');

  // Nested certificate wrapper fails validateKarResult and verifyKarProjection.
  assert.equal(
    validateKarResult({ certificate: { certificate: rawCert } }).ok,
    false
  );
  assert.equal(validateKarResult({ ...rawCert, extraKey: true }).ok, false);
  assert.equal(
    validateKarResult({
      ...rawCert,
      roots: { ...rawCert.roots, forged: rawCert.roots.karRoot },
    }).ok,
    false
  );

  // Extra top-level sidecar keys violate kar-sidecar-v1.schema.json additionalProperties: false.
  const extraSidecar = { ...fx.sidecar, signature: 'unverified-forged' };
  const sidecarCheck = validateKarSidecar(extraSidecar);
  assert.equal(sidecarCheck.ok, false);
  assert.equal(sidecarCheck.errors[0].code, 'KAR_SIDECAR_INVALID');
});

test('KAR verifiers reject non-JSON canonicalization collisions (NaN/Infinity/undefined/exotic/BigInt/cycles)', () => {
  const fx = buildFixture();
  // Add a lexical hit so certificate.witnesses contains anchorId: null.
  const lexicalPlan = {
    ...structuredClone(fx.plan),
    lexical: { frontier: 'F_Q', evidenceIds: [fx.evidenceId] },
  };
  const session = createKarSession({
    image: fx.image.bytes,
    graph: fx.sidecar,
  });
  const evaluation = evaluateKar(session, {
    proposition: fx.proposition,
    plan: lexicalPlan,
  });
  const lexicalWitnessIdx = evaluation.certificate.witnesses.findIndex(
    (w) => w.anchorId === null
  );
  assert.notEqual(lexicalWitnessIdx, -1);

  for (const nonJson of [Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
    const forgedCert = structuredClone(evaluation.certificate);
    forgedCert.witnesses[lexicalWitnessIdx].anchorId = nonJson;
    const verdict = verifyKar({
      image: fx.image.bytes,
      graph: fx.sidecar,
      proposition: fx.proposition,
      plan: lexicalPlan,
      result: forgedCert,
    });
    assert.equal(
      verdict.ok,
      false,
      `expected verifyKar to reject witness anchorId=${String(nonJson)}`
    );
    assert.equal(verdict.code, 'KAR_RESULT_INVALID');

    const projVerdict = verifyKarProjection(
      fx.projection,
      fx.graph,
      fx.proposition,
      lexicalPlan,
      forgedCert
    );
    assert.equal(
      projVerdict.ok,
      false,
      `expected verifyKarProjection to reject anchorId=${String(nonJson)}`
    );
    assert.equal(projVerdict.code, 'KAR_RESULT_INVALID');
  }

  // BigInt and circular objects must fail closed instead of throwing uncaught TypeError/RangeError.
  const bigintResult = { ...structuredClone(evaluation), extra: 1n };
  const bigintVerdict = verifyKar({
    image: fx.image.bytes,
    graph: fx.sidecar,
    proposition: fx.proposition,
    plan: lexicalPlan,
    result: bigintResult,
  });
  assert.equal(bigintVerdict.ok, false);
  assert.equal(bigintVerdict.code, 'KAR_RESULT_INVALID');

  // Dossier verifier must reject non-JSON values (NaN/undefined/BigInt/cycles) fail-closed.
  const dossier = createKarDossier({
    image: fx.image.bytes,
    graph: fx.sidecar,
    plan: lexicalPlan,
    proposition: fx.proposition,
  });
  assert.equal(
    verifyKarDossier({
      image: fx.image.bytes,
      graph: fx.sidecar,
      plan: lexicalPlan,
      proposition: fx.proposition,
      manifest: dossier.manifest,
      certificate: dossier.certificate,
      evaluation: dossier.evaluation,
      evidenceMarkdown: renderKarDossier(dossier),
    }).ok,
    true
  );

  const badDossierEval = structuredClone(dossier.evaluation);
  badDossierEval.certificate.witnesses[lexicalWitnessIdx].anchorId = Number.NaN;
  const dossierNan = verifyKarDossier({
    image: fx.image.bytes,
    graph: fx.sidecar,
    plan: lexicalPlan,
    proposition: fx.proposition,
    manifest: dossier.manifest,
    certificate: dossier.certificate,
    evaluation: badDossierEval,
  });
  assert.equal(dossierNan.ok, false);
  assert.equal(dossierNan.code, 'KAR_RESULT_INVALID');

  const cyclicManifest = { ...structuredClone(dossier.manifest) };
  cyclicManifest.self = cyclicManifest;
  const dossierCyclic = verifyKarDossier({
    image: fx.image.bytes,
    graph: fx.sidecar,
    plan: lexicalPlan,
    proposition: fx.proposition,
    manifest: cyclicManifest,
    certificate: dossier.certificate,
  });
  assert.equal(dossierCyclic.ok, false);
  assert.equal(dossierCyclic.code, 'KAR_RESULT_INVALID');

  // Coverage verifier must reject domainPack: NaN/undefined/Infinity (colliding with null) and BigInt/cycles.
  const cases = [{ id: 'case-1', proposition: fx.proposition, plan: fx.plan }];
  const coverage = createKarCoverage({
    image: fx.image.bytes,
    graph: fx.sidecar,
    cases,
  });
  assert.equal(
    verifyKarCoverage({
      image: fx.image.bytes,
      graph: fx.sidecar,
      cases,
      manifest: coverage.manifest,
      report: coverage,
      rendering: renderKarCoverage(coverage),
    }).ok,
    true
  );

  for (const nonJson of [Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
    const forgedManifest = {
      ...structuredClone(coverage.manifest),
      domainPack: nonJson,
    };
    const covVerdict = verifyKarCoverage({
      image: fx.image.bytes,
      graph: fx.sidecar,
      cases,
      manifest: forgedManifest,
      report: coverage,
    });
    assert.equal(
      covVerdict.ok,
      false,
      `expected verifyKarCoverage to reject domainPack=${String(nonJson)}`
    );
    assert.equal(covVerdict.code, 'KAR_RESULT_INVALID');
  }

  const exoticReport = { ...structuredClone(coverage), domainPack: new Date() };
  assert.equal(
    verifyKarCoverage({
      image: fx.image.bytes,
      graph: fx.sidecar,
      cases,
      manifest: coverage.manifest,
      report: exoticReport,
    }).ok,
    false
  );

  const bigintManifest = { ...structuredClone(coverage.manifest), extra: 42n };
  const covBigint = verifyKarCoverage({
    image: fx.image.bytes,
    graph: fx.sidecar,
    cases,
    manifest: bigintManifest,
    report: coverage,
  });
  assert.equal(covBigint.ok, false);
  assert.equal(covBigint.code, 'KAR_RESULT_INVALID');
});

test('frontierMap ignores Object.prototype keys and preserves JSON __proto__ keys without crashing', () => {
  // Relation named "toString" or "constructor" must NOT crash closeFrontiers via prototype lookup.
  for (const protoRelation of [
    'toString',
    'constructor',
    'valueOf',
    'hasOwnProperty',
  ]) {
    const fx = buildFixture(protoRelation, { supports: 'F_S' });
    const session = createKarSession({
      image: fx.image.bytes,
      graph: fx.sidecar,
    });
    const evaluation = evaluateKar(session, {
      proposition: fx.proposition,
      plan: fx.plan,
    });
    assert.equal(evaluation.status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS');
    const verdict = verifyKar({
      image: fx.image.bytes,
      graph: fx.sidecar,
      proposition: fx.proposition,
      plan: fx.plan,
      result: evaluation,
    });
    assert.equal(verdict.ok, true, verdict.reason);
  }

  // JSON-parsed frontierMap with own "__proto__" key must preserve mapping instead of dropping it.
  const protoFrontierMap = JSON.parse('{"__proto__":"F_S"}');
  const fxProto = buildFixture('__proto__', protoFrontierMap);
  const sessionProto = createKarSession({
    image: fxProto.image.bytes,
    graph: fxProto.sidecar,
  });
  const evalProto = evaluateKar(sessionProto, {
    proposition: fxProto.proposition,
    plan: fxProto.plan,
  });
  assert.equal(evalProto.status, 'SATISFIED');
  assert.equal(evalProto.selectedEvidence.length, 1);
});

test('openKarImage rejects forged mounted KnowledgeImageV5 identities; floorMicros and binding.authority reject unsafe integers', () => {
  const fx = buildFixture();

  // Mounted KnowledgeImageV5 object with tampered identity fields must fail closed.
  const forgedImage = {
    ...fx.image,
    stateRoot: `sha256-${'00'.repeat(32)}`,
  };
  assert.throws(
    () => createKarSession({ image: forgedImage, graph: fx.sidecar }),
    (error) => error?.code === 'KAR_IMAGE_REJECTED'
  );
  const forgedVerdict = verifyKar({
    image: forgedImage,
    graph: fx.sidecar,
    proposition: fx.proposition,
    plan: fx.plan,
    result: {},
  });
  assert.equal(forgedVerdict.ok, false);
  assert.equal(forgedVerdict.code, 'KAR_IMAGE_REJECTED');

  // floorMicros must reject values whose micro-unit product overflows Number.MAX_SAFE_INTEGER.
  assert.equal(floorMicros('9007199254740991'), null);
  assert.equal(floorMicros('9007199254740991.5'), null);
  assert.equal(floorMicros('1.5'), 1_500_000);

  // prepareGraph must reject non-safe-integer binding.authority values.
  const unsafeGraph = structuredClone(fx.graph);
  unsafeGraph.bindings[0].authority = 9007199254740992;
  assert.equal(prepareGraph(unsafeGraph), null);
});
