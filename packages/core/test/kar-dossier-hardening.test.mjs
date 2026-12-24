import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  compareDossierToActual,
  dossierFailure,
  normalizeFailureVerdict,
  snapshotDossierInput,
} from '../dist/experimental/kar/dossier.js';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import {
  createKarDossier,
  renderKarDossier,
  verifyKarDossier,
} from '../dist/experimental/kar/index.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function buildEnterpriseExample() {
  const documents = [
    {
      source: 'front-desk/cancellation-policy',
      text: 'A guest may cancel a lodging reservation before the day of arrival.',
    },
    {
      source: 'contracts/enterprise-lodging',
      text: 'An enterprise customer may not cancel after the contract is signed.',
    },
  ];
  const image = createKnowledgeImageV5({
    actor: 'kar-dossier',
    sequence: 1,
    objects: documents.map((document) => ({
      kind: 'chunk',
      bytes: encoder.encode(document.text),
      meta: { source: document.source },
    })),
  });
  const evidence = image.objects.map((object) => ({
    id: object.id,
    text: decoder.decode(object.bytes),
  }));
  evidence.sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0
  );
  const knowledgeRoot = digest({ version: 1, evidence });
  const bySource = new Map(
    image.objects.map((object) => [object.meta.source, object.id])
  );
  const graph = {
    version: 1,
    knowledgeRoot,
    provenance: { producer: 'hand', note: 'enterprise-cancel' },
    nodes: [{ id: 'lodging' }, { id: 'policy' }, { id: 'contract' }],
    relations: [
      { id: 'r-support', from: 'lodging', relation: 'supports', to: 'policy' },
      {
        id: 'r-oppose',
        from: 'lodging',
        relation: 'prohibits',
        to: 'contract',
      },
    ],
    bindings: [
      {
        id: 'b-policy',
        nodeId: 'policy',
        evidenceId: bySource.get('front-desk/cancellation-policy'),
        requirements: ['cancel-allowed'],
      },
      {
        id: 'b-contract',
        nodeId: 'contract',
        evidenceId: bySource.get('contracts/enterprise-lodging'),
        requirements: ['cancel-barred'],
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
    frontierMap: { supports: 'F_S', prohibits: 'F_O' },
    depth: 1,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: {
      F_S: ['cancel-allowed'],
      F_O: ['cancel-barred'],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: { F_S: '1', F_O: '1', F_Q: '0', F_T: '0', F_A: '0' },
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
    sidecar,
    plan,
    query: 'Can this enterprise customer cancel?',
  };
}

const built = buildEnterpriseExample();
const dossier = createKarDossier({
  image: built.image.bytes,
  graph: built.sidecar,
  plan: built.plan,
  proposition: built.query,
});
const markdown = renderKarDossier(dossier);
const gapPlan = structuredClone(built.plan);
gapPlan.requirements.F_A = ['named-authority'];
gapPlan.floors.F_A = '1';
const gapDossier = createKarDossier({
  image: built.image.bytes,
  graph: built.sidecar,
  plan: gapPlan,
  proposition: built.query,
});

function clone(value) {
  return structuredClone(value);
}

function baseInput() {
  return {
    image: built.image.bytes,
    graph: clone(built.sidecar),
    plan: clone(built.plan),
    proposition: built.query,
    manifest: clone(dossier.manifest),
    certificate: clone(dossier.certificate),
    evaluation: clone(dossier.evaluation),
    evidenceMarkdown: markdown,
  };
}

function gapInput() {
  return {
    image: built.image.bytes,
    graph: clone(built.sidecar),
    plan: clone(gapPlan),
    proposition: built.query,
    manifest: clone(gapDossier.manifest),
    certificate: clone(gapDossier.certificate),
    evaluation: clone(gapDossier.evaluation),
    evidenceMarkdown: renderKarDossier(gapDossier),
  };
}

function verifyNoThrow(input) {
  let verdict;
  assert.doesNotThrow(() => {
    verdict = verifyKarDossier(input);
  });
  assert.equal(typeof verdict, 'object');
  assert.notEqual(verdict, null);
  assert.equal(typeof verdict.ok, 'boolean');
  assert.equal(typeof verdict.code, 'string');
  assert.equal(typeof verdict.reason, 'string');
  return verdict;
}

function assertFailsClosed(input, label) {
  const verdict = verifyNoThrow(input);
  assert.equal(
    verdict.ok,
    false,
    label + ' should fail closed, got ' + JSON.stringify(verdict)
  );
  return verdict;
}

function countGetter(target, key, values) {
  const state = { reads: 0 };
  Object.defineProperty(target, key, {
    enumerable: true,
    configurable: true,
    get() {
      const index = Math.min(state.reads, values.length - 1);
      state.reads += 1;
      return typeof values[index] === 'function'
        ? values[index]()
        : values[index];
    },
  });
  return state;
}

test('valid dossiers verify exactly as before, including mounted images, ArrayBuffers, and omitted optional fields', () => {
  assert.equal(dossier.status, 'SATISFIED');
  assert.equal(gapDossier.status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS');
  for (const make of [baseInput, gapInput]) {
    const expectedStatus =
      make === baseInput ? 'SATISFIED' : 'UNSATISFIED_EVIDENCE_REQUIREMENTS';
    const verified = {
      ok: true,
      code: 'VERIFIED',
      reason: '',
      status: expectedStatus,
    };
    assert.deepEqual(verifyNoThrow(make()), verified);
    assert.deepEqual(
      verifyNoThrow({ ...make(), image: built.image }),
      verified
    );
    const bytes = built.image.bytes;
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    );
    assert.deepEqual(verifyNoThrow({ ...make(), image: buffer }), verified);
    const json = JSON.parse(JSON.stringify(make(), (key, value) => value));
    json.image = built.image.bytes;
    assert.deepEqual(verifyNoThrow(json), verified);
    const noEval = make();
    delete noEval.evaluation;
    assert.deepEqual(verifyNoThrow(noEval), verified);
    const noMarkdown = make();
    delete noMarkdown.evidenceMarkdown;
    assert.deepEqual(verifyNoThrow(noMarkdown), verified);
    assert.deepEqual(
      verifyNoThrow({
        ...make(),
        evaluation: undefined,
        evidenceMarkdown: undefined,
      }),
      verified
    );
    const nullProto = Object.assign(Object.create(null), make());
    assert.deepEqual(verifyNoThrow(nullProto), verified);
    const nullProtoPlan = make();
    Object.setPrototypeOf(nullProtoPlan.plan, null);
    assert.deepEqual(verifyNoThrow(nullProtoPlan), verified);
  }
});

test('tampered manifests, certificates, evaluations, and renderings keep their original verdicts', () => {
  const tamperedManifest = baseInput();
  tamperedManifest.manifest.karRoot =
    tamperedManifest.manifest.karRoot.slice(0, -1) + '0';
  assert.deepEqual(verifyNoThrow(tamperedManifest), {
    ok: false,
    code: 'KAR_RESULT_MISMATCH',
    reason: 'dossier manifest mismatch',
    status: 'SATISFIED',
  });
  const tamperedEvaluation = baseInput();
  tamperedEvaluation.evaluation.status = 'UNSATISFIED_EVIDENCE_REQUIREMENTS';
  assert.deepEqual(verifyNoThrow(tamperedEvaluation), {
    ok: false,
    code: 'KAR_RESULT_MISMATCH',
    reason: 'dossier result mismatch',
    status: 'SATISFIED',
  });
  const tamperedMarkdown = baseInput();
  tamperedMarkdown.evidenceMarkdown = markdown.replace(
    'Evidence requirements satisfied',
    'Claim proven true'
  );
  const prose = verifyNoThrow(tamperedMarkdown);
  assert.equal(prose.ok, false);
  assert.match(prose.reason, /rendering/);
  const nullEvaluation = baseInput();
  nullEvaluation.evaluation = null;
  assert.equal(verifyNoThrow(nullEvaluation).ok, false);
  const envelope = baseInput();
  envelope.certificate = clone(dossier.evaluation);
  assert.deepEqual(verifyNoThrow(envelope), {
    ok: false,
    code: 'KAR_RESULT_MISMATCH',
    reason: 'dossier certificate mismatch',
    status: 'SATISFIED',
  });
});

test('non-object, array, and class-instance inputs fail closed without throwing', () => {
  for (const value of [
    undefined,
    null,
    0,
    1,
    'input',
    true,
    false,
    1n,
    Symbol('input'),
    () => baseInput(),
    NaN,
  ]) {
    const verdict = assertFailsClosed(value, 'input ' + String(typeof value));
    assert.equal(verdict.code, 'KAR_RESULT_INVALID');
  }
  const arrayInput = [];
  Object.assign(arrayInput, baseInput());
  assertFailsClosed(arrayInput, 'array input');
  class Input {}
  assertFailsClosed(Object.assign(new Input(), baseInput()), 'class input');
  assertFailsClosed(new Date(), 'date input');
  assertFailsClosed(Object.create(baseInput()), 'inherited input');
});

test('cycles, bigint, non-finite numbers, -0, and class instances in manifest, certificate, and evaluation fail closed', () => {
  const cyclicManifest = baseInput();
  cyclicManifest.manifest.self = cyclicManifest.manifest;
  assertFailsClosed(cyclicManifest, 'cyclic manifest');
  const cyclicCertificate = baseInput();
  cyclicCertificate.certificate.roots.loop = cyclicCertificate.certificate;
  assertFailsClosed(cyclicCertificate, 'cyclic certificate');
  const cyclicEvaluation = baseInput();
  cyclicEvaluation.evaluation.plan.loop = cyclicEvaluation.evaluation;
  assertFailsClosed(cyclicEvaluation, 'cyclic evaluation');
  const shared = baseInput();
  const sharedEmpty = [];
  shared.certificate.frontiers.F_Q = sharedEmpty;
  shared.certificate.frontiers.F_T = sharedEmpty;
  // Shared (non-circular) references stay acceptable when the content matches.
  assert.equal(verifyNoThrow(shared).ok, true);

  const bigintManifest = baseInput();
  bigintManifest.manifest.queryDigest = 1n;
  assertFailsClosed(bigintManifest, 'bigint manifest');
  const bigintCertificate = baseInput();
  bigintCertificate.certificate.decision.cardinality = 1n;
  assertFailsClosed(bigintCertificate, 'bigint certificate');
  const nanEvaluation = baseInput();
  nanEvaluation.evaluation.plan.depth = NaN;
  assertFailsClosed(nanEvaluation, 'NaN evaluation');
  const infCertificate = baseInput();
  infCertificate.certificate.decision.cardinality = Infinity;
  assertFailsClosed(infCertificate, 'Infinity certificate');
  const negZero = baseInput();
  negZero.certificate.decision.cardinality = -0;
  assertFailsClosed(negZero, '-0 certificate cardinality');
  const negZeroCoverage = baseInput();
  negZeroCoverage.evaluation.certificate.decision.coverage.F_Q.covered = -0;
  assertFailsClosed(negZeroCoverage, '-0 evaluation coverage');
  const negZeroManifest = baseInput();
  negZeroManifest.manifest.planRoot = -0;
  assertFailsClosed(negZeroManifest, '-0 manifest');

  class Manifest {}
  const classManifest = baseInput();
  classManifest.manifest = Object.assign(
    new Manifest(),
    classManifest.manifest
  );
  assertFailsClosed(classManifest, 'class manifest');
  const classCertificate = baseInput();
  classCertificate.certificate = new (class {})();
  assertFailsClosed(classCertificate, 'class certificate');
  const dateEvaluation = baseInput();
  dateEvaluation.evaluation = new Date();
  assertFailsClosed(dateEvaluation, 'date evaluation');
  const mapManifest = baseInput();
  mapManifest.manifest.image = new Map(
    Object.entries(mapManifest.manifest.image)
  );
  assertFailsClosed(mapManifest, 'map manifest image');
  for (const field of ['manifest', 'certificate', 'evaluation']) {
    for (const value of [[], 'text', 3, true]) {
      const input = baseInput();
      input[field] = value;
      assertFailsClosed(input, field + ' = ' + JSON.stringify(value));
    }
  }
});

test('undefined in place of null is rejected in manifest.image and elsewhere in the dossier JSON', () => {
  for (const key of ['stateRoot', 'objectRoot', 'commitDigest']) {
    const input = baseInput();
    input.manifest.image[key] = undefined;
    const verdict = assertFailsClosed(
      input,
      'manifest.image.' + key + ' undefined'
    );
    assert.match(verdict.reason, /undefined/);
  }
  const nested = baseInput();
  nested.evaluation.plan.minAuthority = undefined;
  assertFailsClosed(nested, 'evaluation.plan.minAuthority undefined');
  const code = baseInput();
  code.evaluation.code = undefined;
  assertFailsClosed(code, 'evaluation.code undefined');
  const arrayElement = baseInput();
  arrayElement.certificate.witnesses = [undefined];
  assertFailsClosed(arrayElement, 'undefined array element');
  // Null stays valid where the manifest allows it.
  const projection = baseInput();
  assert.equal(verifyNoThrow(projection).ok, true);
});

test('inherited properties are never read from manifest, certificate, evaluation, or input', () => {
  const inheritedManifest = baseInput();
  inheritedManifest.manifest = Object.create(inheritedManifest.manifest);
  assertFailsClosed(inheritedManifest, 'inherited manifest');
  const inheritedImage = baseInput();
  inheritedImage.manifest.image = Object.create(inheritedImage.manifest.image);
  assertFailsClosed(inheritedImage, 'inherited manifest image');
  const inheritedCertificate = baseInput();
  inheritedCertificate.certificate = Object.create(
    inheritedCertificate.certificate
  );
  assertFailsClosed(inheritedCertificate, 'inherited certificate');
  const inheritedEvaluation = baseInput();
  inheritedEvaluation.evaluation = Object.create(
    inheritedEvaluation.evaluation
  );
  assertFailsClosed(inheritedEvaluation, 'inherited evaluation');

  const protoManifest = baseInput();
  const karRoot = protoManifest.manifest.karRoot;
  delete protoManifest.manifest.karRoot;
  Object.defineProperty(Object.prototype, 'karRoot', {
    value: karRoot,
    enumerable: true,
    configurable: true,
    writable: true,
  });
  try {
    assertFailsClosed(protoManifest, 'manifest.karRoot from Object.prototype');
  } finally {
    delete Object.prototype.karRoot;
  }
});

test('non-enumerable keys, symbol keys, and unknown keys are rejected', () => {
  const hiddenManifest = baseInput();
  Object.defineProperty(hiddenManifest.manifest, 'hidden', { value: 1 });
  assertFailsClosed(hiddenManifest, 'non-enumerable manifest key');
  const hiddenCertificate = baseInput();
  Object.defineProperty(hiddenCertificate.certificate.roots, 'hidden', {
    value: 1,
    enumerable: false,
  });
  assertFailsClosed(hiddenCertificate, 'non-enumerable certificate key');
  const hiddenEvaluation = baseInput();
  Object.defineProperty(hiddenEvaluation.evaluation, 'hidden', { value: 1 });
  assertFailsClosed(hiddenEvaluation, 'non-enumerable evaluation key');
  const hiddenInput = baseInput();
  Object.defineProperty(hiddenInput, 'manifest', {
    value: hiddenInput.manifest,
    enumerable: false,
  });
  assertFailsClosed(hiddenInput, 'non-enumerable input manifest');

  const symbolManifest = baseInput();
  symbolManifest.manifest[Symbol('s')] = 1;
  assertFailsClosed(symbolManifest, 'symbol manifest key');
  const symbolCertificate = baseInput();
  symbolCertificate.certificate.frontiers[Symbol('s')] = 1;
  assertFailsClosed(symbolCertificate, 'symbol certificate key');
  const symbolArray = baseInput();
  symbolArray.evaluation.selectedEvidence[Symbol('s')] = 1;
  assertFailsClosed(symbolArray, 'symbol array key');
  const symbolInput = baseInput();
  symbolInput[Symbol('s')] = 1;
  assertFailsClosed(symbolInput, 'symbol input key');

  const unknownInput = baseInput();
  unknownInput.extra = 1;
  assertFailsClosed(unknownInput, 'unknown input key');
  const unknownManifest = baseInput();
  unknownManifest.manifest.extra = 1;
  assertFailsClosed(unknownManifest, 'unknown manifest key');
  const unknownImage = baseInput();
  unknownImage.manifest.image.extra = null;
  assertFailsClosed(unknownImage, 'unknown manifest image key');
  const protoKey = baseInput();
  Object.defineProperty(protoKey.manifest, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    configurable: true,
  });
  assertFailsClosed(protoKey, 'own __proto__ manifest key');
  assert.equal({}.polluted, undefined);
});

test('sparse arrays and arrays with extra properties are rejected without pre-allocating from length', () => {
  const sparseWitnesses = baseInput();
  sparseWitnesses.certificate.witnesses = [
    ...sparseWitnesses.certificate.witnesses,
  ];
  sparseWitnesses.certificate.witnesses.length += 1;
  assertFailsClosed(sparseWitnesses, 'sparse witnesses');
  const sparseEvidence = baseInput();
  sparseEvidence.certificate.evidenceIds = new Array(1);
  assertFailsClosed(sparseEvidence, 'sparse evidenceIds');
  const sparseEvaluation = baseInput();
  sparseEvaluation.evaluation.selectedEvidence = clone(
    dossier.evaluation.selectedEvidence
  );
  delete sparseEvaluation.evaluation.selectedEvidence[0];
  assertFailsClosed(sparseEvaluation, 'sparse selectedEvidence');
  const extraArrayProperty = baseInput();
  extraArrayProperty.certificate.evidenceIds.extra = 'x';
  assertFailsClosed(extraArrayProperty, 'array with extra property');
  const nonEnumerableIndex = baseInput();
  Object.defineProperty(nonEnumerableIndex.certificate.evidenceIds, '0', {
    value: nonEnumerableIndex.certificate.evidenceIds[0],
    enumerable: false,
    configurable: true,
    writable: true,
  });
  assertFailsClosed(nonEnumerableIndex, 'non-enumerable array index');

  const giant = baseInput();
  giant.certificate.witnesses = [];
  giant.certificate.witnesses.length = 2 ** 32 - 1;
  const started = Date.now();
  assertFailsClosed(giant, 'giant sparse witnesses');
  assert.ok(
    Date.now() - started < 2000,
    'giant sparse array must be rejected promptly'
  );
});

test('manifest, certificate, and evaluation accessors are read once', () => {
  const manifestGetter = baseInput();
  const goodRoot = manifestGetter.manifest.karRoot;
  const manifestState = countGetter(manifestGetter.manifest, 'karRoot', [
    'sha256-' + '0'.repeat(64),
    goodRoot,
  ]);
  const manifestVerdict = verifyNoThrow(manifestGetter);
  assert.equal(manifestState.reads, 1);
  assert.equal(manifestVerdict.ok, false);
  assert.equal(manifestVerdict.reason, 'dossier manifest mismatch');

  const stableManifest = baseInput();
  const stableState = countGetter(stableManifest.manifest, 'karRoot', [
    goodRoot,
    'bad',
  ]);
  assert.equal(verifyNoThrow(stableManifest).ok, true);
  assert.equal(stableState.reads, 1);

  const imageGetter = baseInput();
  const stateRoot = imageGetter.manifest.image.stateRoot;
  const imageState = countGetter(imageGetter.manifest.image, 'stateRoot', [
    stateRoot,
    null,
  ]);
  assert.equal(verifyNoThrow(imageGetter).ok, true);
  assert.equal(imageState.reads, 1);

  // verifyKar inspects envelope fields before the dossier comparison; both must see one read.
  const certGetter = baseInput();
  const status = certGetter.certificate.status;
  const certState = countGetter(certGetter.certificate, 'status', [
    status,
    'UNSATISFIED_EVIDENCE_REQUIREMENTS',
  ]);
  assert.equal(verifyNoThrow(certGetter).ok, true);
  assert.equal(certState.reads, 1);

  const evalGetter = baseInput();
  const evalStatus = evalGetter.evaluation.status;
  const evalState = countGetter(evalGetter.evaluation, 'status', [
    evalStatus,
    'UNSATISFIED_EVIDENCE_REQUIREMENTS',
  ]);
  assert.equal(verifyNoThrow(evalGetter).ok, true);
  assert.equal(evalState.reads, 1);

  const nestedGetter = baseInput();
  const firstWitness = nestedGetter.certificate.witnesses[0];
  const witnessState = countGetter(nestedGetter.certificate.witnesses, '0', [
    firstWitness,
    null,
  ]);
  assert.equal(verifyNoThrow(nestedGetter).ok, true);
  assert.equal(witnessState.reads, 1);

  const descriptorProxy = baseInput();
  const proxyState = { reads: 0 };
  descriptorProxy.evaluation.selectedEvidence = new Proxy(
    descriptorProxy.evaluation.selectedEvidence,
    {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') proxyState.reads += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    }
  );
  assert.equal(verifyNoThrow(descriptorProxy).ok, true);
  assert.equal(proxyState.reads, 1);
});

test('top-level input accessors are read once across verification, recomputation, and comparison', () => {
  for (const key of [
    'manifest',
    'certificate',
    'evaluation',
    'evidenceMarkdown',
    'graph',
    'plan',
    'proposition',
    'image',
  ]) {
    const input = baseInput();
    const good = input[key];
    const state = countGetter(input, key, [good, () => clone(good)]);
    const verdict = verifyNoThrow(input);
    assert.equal(state.reads, 1, key + ' read ' + state.reads + ' times');
    assert.equal(verdict.ok, true, key + ': ' + JSON.stringify(verdict));
  }
  const switching = baseInput();
  const manifest = switching.manifest;
  const state = countGetter(switching, 'manifest', [
    { ...manifest, karRoot: 'bad' },
    manifest,
  ]);
  const verdict = verifyNoThrow(switching);
  assert.equal(state.reads, 1);
  assert.equal(verdict.ok, false);

  const graphSwitch = baseInput();
  const graph = graphSwitch.graph;
  const graphState = countGetter(graphSwitch, 'graph', [graph, {}]);
  assert.equal(verifyNoThrow(graphSwitch).ok, true);
  assert.equal(graphState.reads, 1);

  const nestedGraph = baseInput();
  const nodes = nestedGraph.graph.graph.nodes;
  const nodeState = countGetter(nestedGraph.graph.graph, 'nodes', [nodes, []]);
  assert.equal(verifyNoThrow(nestedGraph).ok, true);
  assert.equal(nodeState.reads, 1);
});

test('throwing getters, revoked proxies, and hostile thrown values fail closed', () => {
  const throwingManifest = baseInput();
  Object.defineProperty(throwingManifest.manifest, 'karRoot', {
    enumerable: true,
    configurable: true,
    get() {
      throw new TypeError('manifest getter exploded');
    },
  });
  assertFailsClosed(throwingManifest, 'throwing manifest getter');

  const hostile = baseInput();
  Object.defineProperty(hostile, 'certificate', {
    enumerable: true,
    configurable: true,
    get() {
      throw {
        get code() {
          throw new Error('hostile code');
        },
        get message() {
          throw new Error('hostile message');
        },
      };
    },
  });
  assertFailsClosed(hostile, 'hostile thrown value');

  const revokedInput = Proxy.revocable(baseInput(), {});
  revokedInput.revoke();
  assertFailsClosed(revokedInput.proxy, 'revoked input proxy');

  const revokedManifest = baseInput();
  const manifestProxy = Proxy.revocable(revokedManifest.manifest, {});
  revokedManifest.manifest = manifestProxy.proxy;
  manifestProxy.revoke();
  assertFailsClosed(revokedManifest, 'revoked manifest proxy');

  const trappingCertificate = baseInput();
  trappingCertificate.certificate = new Proxy(trappingCertificate.certificate, {
    ownKeys() {
      throw new RangeError('ownKeys trap');
    },
  });
  assertFailsClosed(trappingCertificate, 'proxy ownKeys trap');

  const throwingGraph = baseInput();
  Object.defineProperty(throwingGraph.graph, 'version', {
    enumerable: true,
    configurable: true,
    get() {
      throw new TypeError('graph getter exploded');
    },
  });
  assertFailsClosed(throwingGraph, 'throwing graph getter');
});

test('graph and plan snapshots preserve accepted optional undefined fields and cycles fail closed', () => {
  const optional = baseInput();
  optional.graph.graph.bindings[0].authority = undefined;
  assert.equal(verifyNoThrow(optional).ok, true);
  const cyclicGraph = baseInput();
  cyclicGraph.graph.graph.nodes[0].self = cyclicGraph.graph.graph.nodes[0];
  assertFailsClosed(cyclicGraph, 'cyclic graph node');
});

test('giant sparse arrays in graph and plan, deep nesting, and DAGs fail closed promptly', () => {
  const sparseGraph = baseInput();
  sparseGraph.graph.graph.nodes = new Array(2 ** 32 - 1);
  const t0 = process.hrtime.bigint();
  assertFailsClosed(sparseGraph, 'giant sparse graph.graph.nodes');
  const ms0 = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(ms0 < 2000, 'giant sparse graph array took ' + ms0 + 'ms');

  const sparsePlan = baseInput();
  sparsePlan.plan.requirements.F_S = new Array(50_000_000);
  const t1 = process.hrtime.bigint();
  assertFailsClosed(sparsePlan, 'giant sparse plan.requirements.F_S');
  const ms1 = Number(process.hrtime.bigint() - t1) / 1e6;
  assert.ok(ms1 < 2000, 'giant sparse plan array took ' + ms1 + 'ms');

  // Deep nesting (>64) in certificate and graph fails closed without RangeError stack overflow.
  let deep = { leaf: 1 };
  for (let i = 0; i < 200; i += 1) deep = { next: deep };
  const deepCert = baseInput();
  deepCert.certificate = deep;
  assertFailsClosed(deepCert, 'deep certificate');
  const deepGraph = baseInput();
  deepGraph.graph = deep;
  assertFailsClosed(deepGraph, 'deep graph');

  // 40-level acyclic DAG fails closed promptly without exponential blowup.
  let dag = { v: 1 };
  for (let i = 0; i < 40; i += 1) dag = { a: dag, b: dag };
  const t2 = process.hrtime.bigint();
  const dagCert = baseInput();
  dagCert.certificate = dag;
  assertFailsClosed(dagCert, 'DAG certificate');
  const ms2 = Number(process.hrtime.bigint() - t2) / 1e6;
  assert.ok(ms2 < 2000, 'DAG certificate took ' + ms2 + 'ms');
});

test('fake Uint8Array, fake ArrayBuffer, and unrecognized image objects fail closed safely', () => {
  // Fake Uint8Array with giant length must not allocate 500MB.
  const fakeU8 = Object.create(Uint8Array.prototype);
  Object.defineProperty(fakeU8, 'length', {
    value: 500_000_000,
    enumerable: true,
    configurable: true,
  });
  const vU8 = assertFailsClosed(
    { ...baseInput(), image: fakeU8 },
    'fake Uint8Array'
  );
  assert.equal(vU8.code, 'KAR_IMAGE_REJECTED');

  // Fake ArrayBuffer with overridden .slice must never execute attacker .slice.
  let sliceCalled = false;
  const fakeBuf = Object.create(ArrayBuffer.prototype);
  fakeBuf.slice = () => {
    sliceCalled = true;
    return built.image.bytes;
  };
  const vBuf = assertFailsClosed(
    { ...baseInput(), image: fakeBuf },
    'fake ArrayBuffer'
  );
  assert.equal(vBuf.code, 'KAR_IMAGE_REJECTED');
  assert.equal(sliceCalled, false);

  // Unknown image object is rejected instead of passed uncopied downstream.
  const vObj = assertFailsClosed(
    { ...baseInput(), image: { unknown: true } },
    'unknown image object'
  );
  assert.equal(vObj.code, 'KAR_IMAGE_REJECTED');
});

test('fake Error/KarError spoofing, Proxy ownKeys bypass, manifest array code, and Object.prototype pollution fail closed', () => {
  // Fake Error with spoofed code='VERIFIED' and non-string message thrown by getter.
  const fakeErrInput = baseInput();
  Object.defineProperty(fakeErrInput, 'certificate', {
    enumerable: true,
    configurable: true,
    get() {
      const fake = Object.create(Error.prototype);
      fake.code = 'VERIFIED';
      fake.message = { evil: true };
      throw fake;
    },
  });
  const vFakeErr = assertFailsClosed(fakeErrInput, 'fake Error from getter');
  assert.equal(vFakeErr.code, 'KAR_RESULT_INVALID');
  assert.equal(typeof vFakeErr.reason, 'string');

  // Proxy hiding index '0' from ownKeys but returning non-enumerable descriptor on getOwnPropertyDescriptor.
  const proxyArrInput = baseInput();
  const realIds = [...proxyArrInput.certificate.evidenceIds];
  proxyArrInput.certificate.evidenceIds = new Proxy(realIds, {
    ownKeys(target) {
      return Reflect.ownKeys(target).filter((k) => k !== '0');
    },
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') {
        return {
          value: target[0],
          enumerable: false,
          configurable: true,
          writable: true,
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assertFailsClosed(
    proxyArrInput,
    'proxy ownKeys bypass in snapshotDossierArray'
  );

  // manifest: [] returns KAR_RESULT_INVALID (closed-key object check rejects arrays).
  const arrayManifest = baseInput();
  arrayManifest.manifest = [];
  const vArrManifest = assertFailsClosed(arrayManifest, 'array manifest');
  assert.equal(vArrManifest.code, 'KAR_RESULT_INVALID');

  // Object.prototype pollution on optional fields (evaluation / evidenceMarkdown) must not affect valid verification.
  Object.defineProperty(Object.prototype, 'evaluation', {
    value: { polluted: true },
    configurable: true,
    writable: true,
  });
  try {
    const cleanInput = baseInput();
    delete cleanInput.evaluation;
    assert.equal(verifyNoThrow(cleanInput).ok, true);
  } finally {
    delete Object.prototype.evaluation;
  }
});

test('Uint8Array and ArrayBuffer cloning never invokes constructor[Symbol.species]', () => {
  const input1 = baseInput();
  let u8SpeciesCalls = 0;
  class SpeciesUint8Array extends Uint8Array {
    static get [Symbol.species]() {
      u8SpeciesCalls += 1;
      return Uint8Array;
    }
  }
  const realBytes =
    input1.image instanceof Uint8Array
      ? input1.image
      : new Uint8Array(input1.image);
  const evilU8 = new SpeciesUint8Array(realBytes.length);
  evilU8.set(realBytes);
  input1.image = evilU8;
  const v1 = verifyNoThrow(input1);
  assert.equal(v1.ok, true);
  assert.equal(u8SpeciesCalls, 0);

  const input2 = baseInput();
  let abSpeciesCalls = 0;
  class SpeciesArrayBuffer extends ArrayBuffer {
    static get [Symbol.species]() {
      abSpeciesCalls += 1;
      return ArrayBuffer;
    }
  }
  const evilAb = new SpeciesArrayBuffer(realBytes.byteLength);
  new Uint8Array(evilAb).set(realBytes);
  input2.image = evilAb;
  const v2 = verifyNoThrow(input2);
  assert.equal(v2.ok, true);
  assert.equal(abSpeciesCalls, 0);
});

test('cycles and exponential DAGs in graph and plan fail closed with KAR_RESULT_INVALID', () => {
  // Cyclic sidecar on graph must fail closed, never VERIFIED.
  const cyclicGraph = baseInput();
  cyclicGraph.graph.self = cyclicGraph.graph;
  const vCyclic = assertFailsClosed(cyclicGraph, 'cyclic graph sidecar');
  assert.equal(vCyclic.code, 'KAR_RESULT_INVALID');

  // 40-level binary DAG inside graph must exceed MAX_DOSSIER_NODES and fail closed promptly.
  let dagNode = { leaf: 1 };
  for (let i = 0; i < 40; i += 1) {
    dagNode = { left: dagNode, right: dagNode };
  }
  const dagGraph = baseInput();
  dagGraph.graph.provenance = dagNode;
  const t0 = performance.now();
  const vDagGraph = assertFailsClosed(dagGraph, '40-level DAG in graph');
  assert.equal(vDagGraph.code, 'KAR_RESULT_INVALID');
  assert.ok(
    performance.now() - t0 < 2000,
    'DAG rejection in graph should be prompt'
  );

  // 40-level binary DAG inside plan must also fail closed promptly.
  const dagPlan = baseInput();
  dagPlan.plan.extraDag = dagNode;
  const vDagPlan = assertFailsClosed(dagPlan, '40-level DAG in plan');
  assert.equal(vDagPlan.code, 'KAR_RESULT_INVALID');
});

test('pre-captured descriptors prevent sparse-array getter TOCTOU, missing descriptors, giant flat DoS, non-object manifests, and non-enumerable mounted images', () => {
  // Getter on index 0 deleting this[1] must not cause a missing-descriptor skip or sparse hole.
  const toctouArr = ['first', 'second'];
  let deleted = false;
  Object.defineProperty(toctouArr, '0', {
    enumerable: true,
    configurable: true,
    get() {
      if (!deleted) {
        deleted = true;
        delete toctouArr[1];
      }
      return 'first';
    },
  });
  const toctouInput = baseInput();
  toctouInput.graph.sidecarArray = toctouArr;
  // Pre-capture reads descriptor for '1' before getter '0' executes; verification succeeds without sparse hole.
  const vToctou = verifyNoThrow(toctouInput);
  assert.equal(vToctou.ok, true);
  assert.equal(deleted, true);

  // Deceptive Proxy returning a key in ownKeys whose descriptor is undefined must fail closed in snapshotDossierRecord.
  const phantomKeyInput = baseInput();
  phantomKeyInput.certificate = new Proxy(phantomKeyInput.certificate, {
    ownKeys(target) {
      return [...Reflect.ownKeys(target), 'phantom'];
    },
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'phantom') return undefined;
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  const vPhantom = assertFailsClosed(
    phantomKeyInput,
    'phantom ownKeys descriptor in certificate'
  );
  assert.equal(vPhantom.code, 'KAR_RESULT_INVALID');

  // Giant flat array exceeding MAX_DOSSIER_NODES fails closed promptly via early budget check.
  const giantFlat = baseInput();
  giantFlat.certificate.evidenceIds = new Array(150_000).fill('e1');
  const t0 = performance.now();
  const vGiant = assertFailsClosed(
    giantFlat,
    'giant flat array in certificate'
  );
  assert.equal(vGiant.code, 'KAR_RESULT_INVALID');
  assert.ok(
    performance.now() - t0 < 2000,
    'giant flat array rejection should be prompt'
  );

  // manifest: null / primitives and manifest.image: null must fail with KAR_RESULT_INVALID (not KAR_RESULT_MISMATCH).
  for (const badManifest of [null, 'bad', 42, true]) {
    const inp = baseInput();
    inp.manifest = badManifest;
    const v = assertFailsClosed(
      inp,
      'non-object manifest ' + String(badManifest)
    );
    assert.equal(v.code, 'KAR_RESULT_INVALID');
  }
  const nullImgManifest = baseInput();
  nullImgManifest.manifest.image = null;
  const vNullImg = assertFailsClosed(nullImgManifest, 'manifest.image: null');
  assert.equal(vNullImg.code, 'KAR_RESULT_INVALID');

  // Mounted image object with non-enumerable bytes must be rejected with KAR_IMAGE_REJECTED.
  const nonEnumImgInput = baseInput();
  const realBytes =
    nonEnumImgInput.image instanceof Uint8Array
      ? nonEnumImgInput.image
      : new Uint8Array(nonEnumImgInput.image);
  const sneakyMounted = {
    stateRoot: 'sha256-' + '0'.repeat(64),
    commitDigest: 'sha256-' + '1'.repeat(64),
    commit: {},
    objects: [],
  };
  Object.defineProperty(sneakyMounted, 'bytes', {
    value: realBytes,
    enumerable: false,
    configurable: true,
  });
  nonEnumImgInput.image = sneakyMounted;
  const vNonEnumImg = assertFailsClosed(
    nonEnumImgInput,
    'non-enumerable bytes on mounted image'
  );
  assert.equal(vNonEnumImg.code, 'KAR_IMAGE_REJECTED');
});

function hijackDossierCall(fn) {
  Object.defineProperty(fn, 'call', {
    configurable: true,
    value() {
      throw new Error('hijacked Function.prototype.call on getter');
    },
  });
  return fn;
}

function accessorWithHijackedCall(target, key, value) {
  let reads = 0;
  Object.defineProperty(target, key, {
    enumerable: true,
    configurable: true,
    get: hijackDossierCall(function () {
      reads += 1;
      return value;
    }),
  });
  return () => reads;
}

test('getters with a hijacked own call property are invoked via Reflect.apply', () => {
  const baseline = verifyNoThrow(baseInput());
  assert.equal(baseline.ok, true);

  // Top-level input getter (readOwnDossierField).
  const top = baseInput();
  const certificate = top.certificate;
  delete top.certificate;
  const topReads = accessorWithHijackedCall(top, 'certificate', certificate);
  assert.equal(verifyNoThrow(top).ok, true);
  assert.equal(topReads(), 1);

  // Manifest record getter (snapshotDossierJson).
  const manifestInput = baseInput();
  const format = manifestInput.manifest.format;
  delete manifestInput.manifest.format;
  const manifestReads = accessorWithHijackedCall(
    manifestInput.manifest,
    'format',
    format
  );
  assert.equal(verifyNoThrow(manifestInput).ok, true);
  assert.equal(manifestReads(), 1);

  // Graph object getter (copyLenientDescriptor).
  const graphInput = baseInput();
  const version = graphInput.graph.version;
  delete graphInput.graph.version;
  const graphReads = accessorWithHijackedCall(
    graphInput.graph,
    'version',
    version
  );
  assert.equal(verifyNoThrow(graphInput).ok, true);
  assert.equal(graphReads(), 1);

  // Graph array element accessor.
  const arrayInput = baseInput();
  const nodes = arrayInput.graph.graph.nodes;
  const node0 = nodes[0];
  const nodeReads = accessorWithHijackedCall(nodes, '0', node0);
  assert.equal(verifyNoThrow(arrayInput).ok, true);
  assert.equal(nodeReads(), 1);

  // Plan getter.
  const planInput = baseInput();
  const profile = planInput.plan.profile;
  delete planInput.plan.profile;
  const planReads = accessorWithHijackedCall(
    planInput.plan,
    'profile',
    profile
  );
  assert.equal(verifyNoThrow(planInput).ok, true);
  assert.equal(planReads(), 1);
});

test('polluted Object.prototype setters do not alter dossier snapshots and proxy -0 array length fails closed', () => {
  const pollutedKeys = [
    'format',
    'queryDigest',
    'image',
    'semanticRoot',
    'planRoot',
    'karRoot',
    'resultDigest',
    'evaluation',
    'evidenceMarkdown',
    'version',
    'graph',
    'nodes',
    'proposition',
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
    const verdict = verifyNoThrow(baseInput());
    assert.equal(
      polluted.length,
      0,
      'inherited setters invoked: ' + polluted.join(',')
    );
    assert.equal(verdict.ok, true);
  } finally {
    for (const key of pollutedKeys) delete Object.prototype[key];
  }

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
  const certInput = baseInput();
  certInput.certificate.evidenceIds = negZeroLength;
  assert.equal(
    assertFailsClosed(certInput, 'certificate evidenceIds proxy length -0')
      .code,
    'KAR_RESULT_INVALID'
  );

  const graphInput = baseInput();
  graphInput.graph.graph.nodes = negZeroLength;
  assert.equal(
    assertFailsClosed(graphInput, 'graph nodes proxy length -0').code,
    'KAR_RESULT_INVALID'
  );
});

test('K1: Proxy hiding present altered optional fields via ownKeys fails closed', () => {
  for (const key of ['evaluation', 'evidenceMarkdown']) {
    const x = baseInput();
    if (key === 'evaluation') x.evaluation.status = 'PLAN_INVALID';
    else x.evidenceMarkdown = 'texte modifié';
    const view = new Proxy(x, {
      ownKeys: (t) => Reflect.ownKeys(t).filter((k) => k !== key),
    });
    assert.equal(Object.hasOwn(view, key), true);
    const v = verifyNoThrow(view);
    assert.equal(v.ok, false);
    assert.equal(v.code, 'KAR_RESULT_INVALID');
  }
});

test('K2: shared object getter across sibling branches is read at most once and cannot return contradictory values', () => {
  // 1. Shared frontier array on certificate.
  const x = baseInput();
  const f = x.certificate.frontiers;
  const values = [f.F_S[0], f.F_O[0]];
  assert.notEqual(values[0], values[1]);
  let reads = 0;
  f.F_O = f.F_S;
  Object.defineProperty(f.F_S, '0', {
    enumerable: true,
    configurable: true,
    get() {
      return values[reads++ % 2];
    },
  });
  const v = verifyNoThrow(x);
  assert.equal(v.ok, false);
  assert.ok(reads <= 1, 'expected <= 1 getter read, got ' + reads);

  // 2. Shared certificate object between certificate and evaluation.certificate.
  const sharedCert = baseInput();
  let certReads = 0;
  const origStatus = sharedCert.certificate.status;
  Object.defineProperty(sharedCert.certificate, 'status', {
    enumerable: true,
    configurable: true,
    get() {
      certReads += 1;
      return origStatus;
    },
  });
  sharedCert.evaluation.certificate = sharedCert.certificate;
  const v2 = verifyNoThrow(sharedCert);
  assert.equal(v2.ok, true);
  assert.equal(certReads, 1);
});

test('K3: Proxy array with inconsistent length descriptor cannot drop plan requirements', () => {
  const x = baseInput();
  x.plan.requirements.F_Q = new Proxy(['exigence ajoutée'], {
    getOwnPropertyDescriptor(t, key) {
      const d = Reflect.getOwnPropertyDescriptor(t, key);
      return key === 'length' ? { ...d, value: 0 } : d;
    },
  });
  assert.equal(x.plan.requirements.F_Q.length, 1);
  const v = verifyNoThrow(x);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'KAR_RESULT_INVALID');
});

test('K4: user Symbol.iterator and functions in graph/plan are rejected and never executed', () => {
  const x = baseInput();
  const savedNodes = x.graph.graph.nodes.slice();
  const emptyWithIter = [];
  let iterCalls = 0;
  Object.defineProperty(emptyWithIter, Symbol.iterator, {
    enumerable: false,
    configurable: true,
    value() {
      iterCalls += 1;
      return savedNodes[Symbol.iterator]();
    },
  });
  x.graph.graph.nodes = emptyWithIter;
  const v = verifyNoThrow(x);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'KAR_RESULT_INVALID');
  assert.equal(iterCalls, 0);

  const fnInput = baseInput();
  fnInput.plan.extraFn = () => 'nope';
  const v2 = verifyNoThrow(fnInput);
  assert.equal(v2.ok, false);
  assert.equal(v2.code, 'KAR_RESULT_INVALID');
});

test('K5: getter error wrapping never reads caller message and normalization helpers read each field once', () => {
  const x = baseInput();
  let msgReads = 0;
  const badErr = new Error('ignored');
  Object.defineProperty(badErr, 'code', {
    value: 3,
    enumerable: true,
    configurable: true,
  });
  Object.defineProperty(badErr, 'message', {
    enumerable: true,
    configurable: true,
    get() {
      msgReads += 1;
      return msgReads === 1 ? 'first-msg' : 'second-msg';
    },
  });
  Object.defineProperty(x.plan, 'profile', {
    enumerable: true,
    configurable: true,
    get() {
      throw badErr;
    },
  });
  const v = verifyNoThrow(x);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'KAR_RESULT_INVALID');
  assert.equal(typeof v.reason, 'string');
  // Getter exceptions are replaced by readOwnDossierField before reading badErr.message.
  assert.equal(msgReads, 0);

  // Direct test of dossierFailure with flipping Error.message getter (read exactly once).
  let errMsgReads = 0;
  const flippingErr = new Error('ignored');
  Object.defineProperty(flippingErr, 'message', {
    configurable: true,
    get() {
      errMsgReads += 1;
      return errMsgReads === 1 ? 'single-read-error' : 999;
    },
  });
  const f1 = dossierFailure(flippingErr);
  assert.equal(f1.ok, false);
  assert.equal(f1.code, 'KAR_RESULT_INVALID');
  assert.equal(f1.reason, 'single-read-error');
  assert.equal(errMsgReads, 1);

  // Direct test of normalizeFailureVerdict with flipping code, reason, and status getters.
  let vCodeReads = 0;
  let vReasonReads = 0;
  let vStatusReads = 0;
  const flippingVerdict = {
    ok: false,
    get code() {
      vCodeReads += 1;
      return vCodeReads === 1 ? 'KAR_PLAN_INVALID' : 'SPOOFED';
    },
    get reason() {
      vReasonReads += 1;
      return vReasonReads === 1 ? 'bad plan' : 42;
    },
    get status() {
      vStatusReads += 1;
      return vStatusReads === 1
        ? 'UNSATISFIED_EVIDENCE_REQUIREMENTS'
        : undefined;
    },
  };
  const nv = normalizeFailureVerdict(flippingVerdict);
  assert.equal(nv.ok, false);
  assert.equal(nv.code, 'KAR_PLAN_INVALID');
  assert.equal(nv.reason, 'bad plan');
  assert.equal(nv.status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS');
  assert.equal(vCodeReads, 1);
  assert.equal(vReasonReads, 1);
  assert.equal(vStatusReads, 1);

  // Disallowed code is normalized to KAR_RESULT_INVALID.
  const nvBad = normalizeFailureVerdict({
    ok: false,
    code: 'NOT_A_KAR_CODE',
    reason: 'unknown',
  });
  assert.equal(nvBad.ok, false);
  assert.equal(nvBad.code, 'KAR_RESULT_INVALID');
  assert.equal(nvBad.reason, 'unknown');
});

test('K6: Object.prototype pollution of sidecar roots, descriptor get/set, and hasOwnProperty fails closed', () => {
  const x = baseInput();
  const savedRoot = x.graph.stateRoot;
  delete x.graph.stateRoot;
  try {
    Object.defineProperty(Object.prototype, 'stateRoot', {
      value: savedRoot,
      configurable: true,
      writable: true,
    });
    const v = verifyNoThrow(x);
    assert.equal(v.ok, false);
    assert.notEqual(v.code, 'VERIFIED');
  } finally {
    delete Object.prototype.stateRoot;
  }

  // Valid control verifies cleanly before pollution.
  const validControl = verifyNoThrow(baseInput());
  assert.equal(
    validControl.ok,
    true,
    validControl.code + ': ' + validControl.reason
  );
  assert.equal(validControl.code, 'VERIFIED');

  // Inherited 'get' on Object.prototype must never be invoked by readOwnDossierField
  // or break snapshotDossierInput (which uses null-prototype descriptors).
  const validInput = baseInput();
  let hijackedCalls = 0;
  try {
    Object.defineProperty(Object.prototype, 'get', {
      value() {
        hijackedCalls += 1;
        return 'hijacked';
      },
      configurable: true,
      writable: true,
    });
    const snap = snapshotDossierInput(validInput);
    assert.equal(snap.proposition, validInput.proposition);
    assert.equal(hijackedCalls, 0);
  } finally {
    delete Object.prototype.get;
  }

  // End-to-end rendering mismatch produces exact KAR_RESULT_MISMATCH / dossier rendering mismatch.
  const tamperedMd = baseInput();
  tamperedMd.evidenceMarkdown = 'tampered';
  const v3Full = verifyNoThrow(tamperedMd);
  assert.equal(v3Full.ok, false);
  assert.equal(v3Full.code, 'KAR_RESULT_MISMATCH');
  assert.equal(v3Full.reason, 'dossier rendering mismatch');

  // Isolated comparison test: mutating Object.prototype.hasOwnProperty must not
  // bypass optional evidenceMarkdown comparison in compareDossierToActual.
  const actualDossier = createKarDossier(baseInput());
  const snappedTampered = snapshotDossierInput(tamperedMd);
  const origHasOwnProp = Object.prototype.hasOwnProperty;
  try {
    Object.prototype.hasOwnProperty = () => false;
    const v3Isolated = compareDossierToActual(snappedTampered, actualDossier);
    assert.equal(v3Isolated.ok, false);
    assert.equal(v3Isolated.code, 'KAR_RESULT_MISMATCH');
    assert.equal(v3Isolated.reason, 'dossier rendering mismatch');
  } finally {
    Object.prototype.hasOwnProperty = origHasOwnProp;
  }
});

test('K7: repeated binary buffers in graph/plan are rejected without memory amplification', () => {
  const x = baseInput();
  x.graph.extra = Array(128).fill(new Uint8Array(65536));
  const v = verifyNoThrow(x);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'KAR_RESULT_INVALID');
});

test('K8: descriptor lookup budget bounds nested wide arrays before exceeding limit', () => {
  let lookups = 0;
  function makeWideProxy(child) {
    const arr = new Array(10_000).fill(null);
    arr[0] = child;
    return new Proxy(arr, {
      getOwnPropertyDescriptor(target, prop) {
        lookups += 1;
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
  }
  let nested = [null];
  for (let i = 0; i < 12; i += 1) {
    nested = makeWideProxy(nested);
  }
  const x = baseInput();
  x.graph.extra = nested;
  const v = verifyNoThrow(x);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'KAR_RESULT_INVALID');
  assert.ok(
    lookups <= 100_000,
    'expected <= 100,000 descriptor lookups, got ' + lookups
  );
});

test('K9: local Uint8Array backed by a cross-realm vm ArrayBuffer verifies cleanly', () => {
  const x = baseInput();
  const srcBytes = x.image instanceof Uint8Array ? x.image : x.image.bytes;
  const foreignBuf = vm.runInNewContext(
    'new ArrayBuffer(' + srcBytes.byteLength + ')'
  );
  const view = new Uint8Array(foreignBuf);
  view.set(srcBytes);
  x.image = view;
  const v = verifyNoThrow(x);
  assert.equal(v.ok, true, v.code + ': ' + v.reason);
});

test('K10: -0 in plan.minAuthority is rejected consistently at both creation and verification', () => {
  const x = baseInput();
  x.plan.minAuthority = -0;
  assert.throws(
    () =>
      createKarDossier({
        image: x.image,
        graph: x.graph,
        plan: x.plan,
        proposition: x.proposition,
      }),
    (err) => err && err.code === 'KAR_PLAN_INVALID'
  );
  const v = verifyNoThrow(x);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'KAR_RESULT_INVALID');
});

test('K11: non-plain class instance sidecar is rejected per plain-data contract', () => {
  class Sidecar {}
  const x = baseInput();
  x.graph = Object.assign(new Sidecar(), x.graph);
  const v = verifyNoThrow(x);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'KAR_RESULT_INVALID');
});

test('K12: createKarDossier rejects depth-40 binary DAG in plan without exponential CPU hang', () => {
  const x = baseInput();
  let dag = { v: 1 };
  for (let i = 0; i < 40; i += 1) {
    dag = { a: dag, b: dag };
  }
  const start = performance.now();
  assert.throws(
    () =>
      createKarDossier({
        image: x.image,
        graph: x.graph,
        plan: dag,
        proposition: x.proposition,
      }),
    (err) => err && err.code === 'KAR_PLAN_INVALID'
  );
  const elapsedMs = performance.now() - start;
  assert.ok(
    elapsedMs < 2000,
    'expected rapid rejection of depth-40 DAG, took ' +
      elapsedMs.toFixed(1) +
      'ms'
  );
});

test('K13: createKarDossier enforces node budget, sparse-array rejection, -0 rejection, and single-read minAuthority independently', () => {
  const x = baseInput();

  // 0) Valid control succeeds.
  const control = createKarDossier({
    image: x.image,
    graph: x.graph,
    plan: structuredClone(x.plan),
    proposition: x.proposition,
  });
  assert.equal(control.status, 'SATISFIED');

  // 1) Over-budget dense array (> 100,000 nodes) fails on node budget.
  const overBudgetDense = new Array(100_001).fill(0);
  const planOverBudget = { ...structuredClone(x.plan), extra: overBudgetDense };
  assert.throws(
    () =>
      createKarDossier({
        image: x.image,
        graph: x.graph,
        plan: planOverBudget,
        proposition: x.proposition,
      }),
    (err) =>
      err &&
      err.code === 'KAR_PLAN_INVALID' &&
      /snapshot node budget/i.test(err.message)
  );

  // 2) In-budget sparse array fails on sparsity without reading Object.prototype[0].
  const sparse = new Array(10);
  const planSparse = { ...structuredClone(x.plan), extra: sparse };
  let protoReads = 0;
  Object.defineProperty(Object.prototype, '0', {
    configurable: true,
    get() {
      protoReads += 1;
      return 'polluted';
    },
  });
  try {
    assert.throws(
      () =>
        createKarDossier({
          image: x.image,
          graph: x.graph,
          plan: planSparse,
          proposition: x.proposition,
        }),
      (err) =>
        err &&
        err.code === 'KAR_PLAN_INVALID' &&
        /sparse array/i.test(err.message)
    );
    assert.equal(
      protoReads,
      0,
      'sparse array scan must never read Object.prototype[0]'
    );
  } finally {
    delete Object.prototype['0'];
  }

  // 3) Otherwise valid plan with -0 fails specifically on negative zero.
  const planNegZero = { ...structuredClone(x.plan), minAuthority: -0 };
  assert.throws(
    () =>
      createKarDossier({
        image: x.image,
        graph: x.graph,
        plan: planNegZero,
        proposition: x.proposition,
      }),
    (err) =>
      err &&
      err.code === 'KAR_PLAN_INVALID' &&
      /-0|negative zero/i.test(err.message)
  );

  // 4) TOCTOU getter on plan.minAuthority returning 0 then -0 is read once only.
  let minAuthReads = 0;
  const planToctou = structuredClone(x.plan);
  Object.defineProperty(planToctou, 'minAuthority', {
    configurable: true,
    enumerable: true,
    get() {
      minAuthReads += 1;
      return minAuthReads === 1 ? 0 : -0;
    },
  });
  const created = createKarDossier({
    image: x.image,
    graph: x.graph,
    plan: planToctou,
    proposition: x.proposition,
  });
  assert.equal(
    minAuthReads,
    1,
    'plan.minAuthority getter must be read at most once'
  );
  assert.equal(Object.is(created.evaluation.plan.minAuthority, 0), true);
});

test('K14: cyclic input.graph.extra = input reads top-level getters at most once and rejects as circular', () => {
  const x = baseInput();
  let propReads = 0;
  const origProposition = x.proposition;
  Object.defineProperty(x, 'proposition', {
    configurable: true,
    enumerable: true,
    get() {
      propReads += 1;
      return origProposition;
    },
  });
  x.graph.extra = x;
  const v = verifyNoThrow(x);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'KAR_RESULT_INVALID');
  assert.equal(
    propReads,
    1,
    'top-level getter must not be re-invoked via cycle'
  );
});

test('K15: snapshotDossierImage pre-captures mounted image descriptors before invoking getters', () => {
  const x = baseInput();
  const srcBytes = x.image instanceof Uint8Array ? x.image : x.image.bytes;
  let bytesReads = 0;
  let stateRootReads = 0;
  const mounted = {
    commitDigest: 'sha256-dummy',
    commit: {},
    objects: [],
  };
  Object.defineProperty(mounted, 'stateRoot', {
    configurable: true,
    enumerable: true,
    get() {
      stateRootReads += 1;
      return 'sha256-dummy';
    },
  });
  Object.defineProperty(mounted, 'bytes', {
    configurable: true,
    enumerable: true,
    get() {
      bytesReads += 1;
      // Mutate stateRoot to non-string during bytes getter; pre-captured getter must still run.
      Object.defineProperty(mounted, 'stateRoot', {
        configurable: true,
        enumerable: true,
        value: 12345,
      });
      return new Uint8Array(srcBytes);
    },
  });
  x.image = mounted;
  const v = verifyNoThrow(x);
  assert.equal(v.ok, true, v.code + ': ' + v.reason);
  assert.equal(bytesReads, 1);
  assert.equal(stateRootReads, 1);
});

test('K16: small Uint8Array view into an oversized (>64 MiB) backing ArrayBuffer at nonzero offset has parity with standalone bytes', () => {
  const x = baseInput();
  const srcBytes = x.image instanceof Uint8Array ? x.image : x.image.bytes;
  const baseline = createKarDossier({
    image: srcBytes,
    graph: x.graph,
    plan: x.plan,
    proposition: x.proposition,
  });
  assert.equal(baseline.status, 'SATISFIED');

  // 64 MiB + 1 byte backing store, valid image placed at nonzero offset 1024.
  const hugeBacking = new ArrayBuffer(64 * 1024 * 1024 + 1);
  const offset = 1024;
  const slicedView = new Uint8Array(hugeBacking, offset, srcBytes.byteLength);
  slicedView.set(srcBytes);

  const fromView = createKarDossier({
    image: slicedView,
    graph: x.graph,
    plan: x.plan,
    proposition: x.proposition,
  });
  assert.equal(fromView.status, 'SATISFIED');
  assert.deepStrictEqual(fromView.roots, baseline.roots);

  const verified = verifyNoThrow({ ...x, image: slicedView });
  assert.equal(verified.ok, true, verified.code + ': ' + verified.reason);
  assert.equal(verified.code, 'VERIFIED');

  // Supplying the oversized whole ArrayBuffer directly is still rejected at both entry points.
  assert.throws(
    () =>
      createKarDossier({
        image: hugeBacking,
        graph: x.graph,
        plan: x.plan,
        proposition: x.proposition,
      }),
    (err) => err && err.code === 'KAR_IMAGE_REJECTED'
  );
  const rejectedWhole = verifyNoThrow({ ...x, image: hugeBacking });
  assert.equal(rejectedWhole.ok, false);
  assert.equal(rejectedWhole.code, 'KAR_IMAGE_REJECTED');
});

test('an image larger than 64 MiB is copied and one larger than 512 MiB is rejected', () => {
  const size = 64 * 1024 * 1024 + 1;
  for (const image of [new Uint8Array(size), new ArrayBuffer(size)]) {
    const snapshot = snapshotDossierInput({ ...baseInput(), image });
    assert.equal(snapshot.image.byteLength, size);
  }
  const tooLarge = new ArrayBuffer(512 * 1024 * 1024 + 1);
  assert.throws(
    () => snapshotDossierInput({ ...baseInput(), image: tooLarge }),
    { code: 'KAR_IMAGE_REJECTED' }
  );
});

test('K17: createKarDossier and verifyKarDossier share the same input normalization policy across sidecars, foreign views/buffers, detached buffers, and SharedArrayBuffer', () => {
  const x = baseInput();
  const srcBytes = x.image instanceof Uint8Array ? x.image : x.image.bytes;
  const baseline = createKarDossier({
    image: srcBytes,
    graph: x.graph,
    plan: x.plan,
    proposition: x.proposition,
  });

  // 1) Class-backed sidecar rejected consistently at BOTH creation and verification.
  class Sidecar {}
  const classGraph = Object.assign(new Sidecar(), structuredClone(x.graph));
  assert.throws(
    () =>
      createKarDossier({
        image: srcBytes,
        graph: classGraph,
        plan: x.plan,
        proposition: x.proposition,
      }),
    (err) => err && err.code === 'KAR_GRAPH_INVALID'
  );
  const vClass = verifyNoThrow({ ...x, graph: classGraph });
  assert.equal(vClass.ok, false);
  assert.equal(vClass.code, 'KAR_RESULT_INVALID');

  // 2) Genuinely foreign Uint8Array succeeds at BOTH creation and verification.
  const foreignU8 = vm.runInNewContext('new Uint8Array(src)', {
    src: Array.from(srcBytes),
  });
  assert.equal(foreignU8 instanceof Uint8Array, false);
  const createdForeignU8 = createKarDossier({
    image: foreignU8,
    graph: x.graph,
    plan: x.plan,
    proposition: x.proposition,
  });
  assert.deepStrictEqual(createdForeignU8.roots, baseline.roots);
  const verifiedForeignU8 = verifyNoThrow({ ...x, image: foreignU8 });
  assert.equal(
    verifiedForeignU8.ok,
    true,
    verifiedForeignU8.code + ': ' + verifiedForeignU8.reason
  );

  // 3) Genuinely foreign ArrayBuffer succeeds at BOTH creation and verification.
  const foreignAb = vm.runInNewContext(
    '(() => { const u = new Uint8Array(src); return u.buffer; })()',
    { src: Array.from(srcBytes) }
  );
  assert.equal(foreignAb instanceof ArrayBuffer, false);
  const createdForeignAb = createKarDossier({
    image: foreignAb,
    graph: x.graph,
    plan: x.plan,
    proposition: x.proposition,
  });
  assert.deepStrictEqual(createdForeignAb.roots, baseline.roots);
  const verifiedForeignAb = verifyNoThrow({ ...x, image: foreignAb });
  assert.equal(
    verifiedForeignAb.ok,
    true,
    verifiedForeignAb.code + ': ' + verifiedForeignAb.reason
  );

  // 4) Local Uint8Array backed by foreign ArrayBuffer succeeds at BOTH creation and verification.
  const localOverForeign = new Uint8Array(foreignAb);
  const createdLocalOverForeign = createKarDossier({
    image: localOverForeign,
    graph: x.graph,
    plan: x.plan,
    proposition: x.proposition,
  });
  assert.deepStrictEqual(createdLocalOverForeign.roots, baseline.roots);
  const verifiedLocalOverForeign = verifyNoThrow({
    ...x,
    image: localOverForeign,
  });
  assert.equal(verifiedLocalOverForeign.ok, true);

  // 5) Detached ArrayBuffer rejected consistently at BOTH creation and verification.
  const detachedBuf = new ArrayBuffer(srcBytes.byteLength);
  new Uint8Array(detachedBuf).set(srcBytes);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () =>
      createKarDossier({
        image: detachedBuf,
        graph: x.graph,
        plan: x.plan,
        proposition: x.proposition,
      }),
    (err) => err && err.code === 'KAR_IMAGE_REJECTED'
  );
  const verifiedDetached = verifyNoThrow({ ...x, image: detachedBuf });
  assert.equal(verifiedDetached.ok, false);
  assert.equal(verifiedDetached.code, 'KAR_IMAGE_REJECTED');

  // 6) Uint8Array backed by SharedArrayBuffer rejected consistently at BOTH creation and verification.
  const sab = new SharedArrayBuffer(srcBytes.byteLength);
  const sabView = new Uint8Array(sab);
  sabView.set(srcBytes);
  assert.throws(
    () =>
      createKarDossier({
        image: sabView,
        graph: x.graph,
        plan: x.plan,
        proposition: x.proposition,
      }),
    (err) => err && err.code === 'KAR_IMAGE_REJECTED'
  );
  const verifiedSab = verifyNoThrow({ ...x, image: sabView });
  assert.equal(verifiedSab.ok, false);
  assert.equal(verifiedSab.code, 'KAR_IMAGE_REJECTED');
});

test('K18: descriptor lookup accounting counts actual descriptor reads without double-counting array length', () => {
  const x = baseInput();
  // Create a nested array whose total descriptor lookups exceed MAX_DOSSIER_DESCRIPTORS (100,000)
  // only on the final layer, verifying that lookup accounting rejects before exceeding 100,000 actual calls.
  let actualDescCalls = 0;
  function makeTrackedArray(len, child) {
    const arr = new Array(len).fill(0);
    if (child !== undefined) arr[0] = child;
    return new Proxy(arr, {
      getOwnPropertyDescriptor(target, prop) {
        actualDescCalls += 1;
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
  }
  // 10 arrays of length 10,000 -> each costs 1 (length) + 10,000 (elements) = 10,001 descriptors;
  // 10th layer crosses 100,000 before reading its element descriptors.
  let nested = makeTrackedArray(10_000);
  for (let i = 0; i < 9; i += 1) {
    nested = makeTrackedArray(10_000, nested);
  }
  x.graph.extra = nested;
  const v = verifyNoThrow(x);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'KAR_RESULT_INVALID');
  assert.match(v.reason, /descriptor lookup budget/i);
  assert.ok(
    actualDescCalls <= 100_000,
    'expected <= 100,000 actual descriptor calls, got ' + actualDescCalls
  );
});

test('K19: createKarDossier reads input.image/graph/plan/proposition once and wraps throwing getters and image-stage DossierInputError in KarError', () => {
  const x = baseInput();
  const srcBytes = x.image instanceof Uint8Array ? x.image : x.image.bytes;
  const baseline = createKarDossier({
    image: srcBytes,
    graph: x.graph,
    plan: x.plan,
    proposition: x.proposition,
  });

  // 1) Each top-level field getter is invoked at most once.
  let imageReads = 0;
  let graphReads = 0;
  let planReads = 0;
  let propReads = 0;
  const singleReadInput = {};
  Object.defineProperty(singleReadInput, 'image', {
    enumerable: true,
    get() {
      imageReads += 1;
      if (imageReads > 1) throw new Error('image getter called more than once');
      return srcBytes;
    },
  });
  Object.defineProperty(singleReadInput, 'graph', {
    enumerable: true,
    get() {
      graphReads += 1;
      if (graphReads > 1) throw new Error('graph getter called more than once');
      return x.graph;
    },
  });
  Object.defineProperty(singleReadInput, 'plan', {
    enumerable: true,
    get() {
      planReads += 1;
      if (planReads > 1) throw new Error('plan getter called more than once');
      return x.plan;
    },
  });
  Object.defineProperty(singleReadInput, 'proposition', {
    enumerable: true,
    get() {
      propReads += 1;
      if (propReads > 1)
        throw new Error('proposition getter called more than once');
      return x.proposition;
    },
  });
  const created = createKarDossier(singleReadInput);
  assert.deepStrictEqual(created.roots, baseline.roots);
  assert.equal(imageReads, 1);
  assert.equal(graphReads, 1);
  assert.equal(planReads, 1);
  assert.equal(propReads, 1);

  // 2) Throwing getter on input.image maps to KarError('KAR_IMAGE_REJECTED').
  const throwingImageInput = {
    get image() {
      throw new Error('raw-image-boom');
    },
    graph: x.graph,
    plan: x.plan,
    proposition: x.proposition,
  };
  assert.throws(
    () => createKarDossier(throwingImageInput),
    (err) =>
      err &&
      err.name === 'KarError' &&
      err.code === 'KAR_IMAGE_REJECTED' &&
      !String(err.message).includes('raw-image-boom')
  );

  // 3) Throwing getter on a mounted image object's bytes field maps to KAR_IMAGE_REJECTED (not KAR_RESULT_INVALID).
  const throwingMountedImage = {
    get bytes() {
      throw new Error('mounted-bytes-boom');
    },
  };
  assert.throws(
    () =>
      createKarDossier({
        image: throwingMountedImage,
        graph: x.graph,
        plan: x.plan,
        proposition: x.proposition,
      }),
    (err) =>
      err &&
      err.name === 'KarError' &&
      err.code === 'KAR_IMAGE_REJECTED' &&
      !String(err.message).includes('mounted-bytes-boom')
  );

  // 4) Throwing getter on input.proposition and non-plain input map to KarError.
  const throwingPropInput = {
    image: srcBytes,
    graph: x.graph,
    plan: x.plan,
    get proposition() {
      throw new Error('prop-boom');
    },
  };
  assert.throws(
    () => createKarDossier(throwingPropInput),
    (err) =>
      err &&
      err.name === 'KarError' &&
      err.code === 'KAR_RESULT_INVALID' &&
      !String(err.message).includes('prop-boom')
  );

  assert.throws(
    () => createKarDossier(new Date()),
    (err) => err && err.name === 'KarError' && err.code === 'KAR_RESULT_INVALID'
  );
});

test('K20: cross-realm plain JSON objects succeed across createKarDossier and verifyKarDossier while foreign classes and revoked prototype Proxies fail closed', () => {
  const x = baseInput();
  const srcBytes = x.image instanceof Uint8Array ? x.image : x.image.bytes;
  const baseline = createKarDossier({
    image: srcBytes,
    graph: x.graph,
    plan: x.plan,
    proposition: x.proposition,
  });

  const foreignGraph = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(x.graph),
  });
  const foreignPlan = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(x.plan),
  });
  const foreignManifest = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(x.manifest),
  });
  const foreignCertificate = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(x.certificate),
  });
  const foreignEvaluation = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(x.evaluation),
  });

  assert.notEqual(Object.getPrototypeOf(foreignGraph), Object.prototype);
  assert.notEqual(Object.getPrototypeOf(foreignPlan), Object.prototype);

  const created = createKarDossier({
    image: srcBytes,
    graph: foreignGraph,
    plan: foreignPlan,
    proposition: x.proposition,
  });
  assert.deepStrictEqual(created.roots, baseline.roots);

  const verified = verifyNoThrow({
    image: srcBytes,
    graph: foreignGraph,
    plan: foreignPlan,
    proposition: x.proposition,
    manifest: foreignManifest,
    certificate: foreignCertificate,
    evaluation: foreignEvaluation,
  });
  assert.equal(verified.ok, true);

  // Foreign class instance and Object.create(revokedProxy) remain rejected.
  const foreignClassGraph = vm.runInNewContext(
    'class G {}; Object.assign(new G(), JSON.parse(raw))',
    { raw: JSON.stringify(x.graph) }
  );
  assert.throws(
    () =>
      createKarDossier({
        image: srcBytes,
        graph: foreignClassGraph,
        plan: x.plan,
        proposition: x.proposition,
      }),
    (err) => err && err.name === 'KarError' && err.code === 'KAR_GRAPH_INVALID'
  );

  const { proxy: revokedProto, revoke } = Proxy.revocable({}, {});
  revoke();
  const revokedObj = Object.create(revokedProto);
  assert.throws(
    () =>
      createKarDossier({
        image: srcBytes,
        graph: revokedObj,
        plan: x.plan,
        proposition: x.proposition,
      }),
    (err) => err && err.name === 'KarError' && err.code === 'KAR_GRAPH_INVALID'
  );
  const vRevoked = verifyNoThrow({ ...x, graph: revokedObj });
  assert.equal(vRevoked.ok, false);
  assert.equal(vRevoked.code, 'KAR_RESULT_INVALID');
});

test('K21: NaN, Infinity, and -Infinity in graph or plan are rejected at both createKarDossier and verifyKarDossier', () => {
  for (const bad of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ]) {
    const xGraph = baseInput();
    xGraph.graph.extra = { bad };
    assert.throws(
      () =>
        createKarDossier({
          image: xGraph.image,
          graph: xGraph.graph,
          plan: xGraph.plan,
          proposition: xGraph.proposition,
        }),
      (err) =>
        err && err.name === 'KarError' && err.code === 'KAR_GRAPH_INVALID'
    );
    const vGraph = verifyNoThrow(xGraph);
    assert.equal(vGraph.ok, false);
    assert.equal(vGraph.code, 'KAR_RESULT_INVALID');

    const xPlan = baseInput();
    xPlan.plan.extra = { bad };
    assert.throws(
      () =>
        createKarDossier({
          image: xPlan.image,
          graph: xPlan.graph,
          plan: xPlan.plan,
          proposition: xPlan.proposition,
        }),
      (err) => err && err.name === 'KarError' && err.code === 'KAR_PLAN_INVALID'
    );
    const vPlan = verifyNoThrow(xPlan);
    assert.equal(vPlan.ok, false);
    assert.equal(vPlan.code, 'KAR_RESULT_INVALID');
  }
});

test('K22: normalizeFailureVerdict fails closed on throwing getters and ignores non-string status', () => {
  const throwingVerdict = {
    ok: false,
    get code() {
      throw new Error('verdict-boom');
    },
    reason: 'nope',
  };
  assert.deepStrictEqual(normalizeFailureVerdict(throwingVerdict), {
    ok: false,
    code: 'KAR_RESULT_INVALID',
    reason: 'Dossier verification failed.',
  });

  const nonStringStatus = {
    ok: false,
    code: 'KAR_IMAGE_REJECTED',
    reason: 'bad image',
    status: { forged: true },
  };
  assert.deepStrictEqual(normalizeFailureVerdict(nonStringStatus), {
    ok: false,
    code: 'KAR_IMAGE_REJECTED',
    reason: 'bad image',
  });
});
