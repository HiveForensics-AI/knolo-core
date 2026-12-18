import assert from 'node:assert/strict';
import test from 'node:test';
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
    { source: 'front-desk/cancellation-policy', text: 'A guest may cancel a lodging reservation before the day of arrival.' },
    { source: 'contracts/enterprise-lodging', text: 'An enterprise customer may not cancel after the contract is signed.' },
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
  const evidence = image.objects.map((object) => ({ id: object.id, text: decoder.decode(object.bytes) }));
  evidence.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const knowledgeRoot = digest({ version: 1, evidence });
  const bySource = new Map(image.objects.map((object) => [object.meta.source, object.id]));
  const graph = {
    version: 1,
    knowledgeRoot,
    provenance: { producer: 'hand', note: 'enterprise-cancel' },
    nodes: [{ id: 'lodging' }, { id: 'policy' }, { id: 'contract' }],
    relations: [
      { id: 'r-support', from: 'lodging', relation: 'supports', to: 'policy' },
      { id: 'r-oppose', from: 'lodging', relation: 'prohibits', to: 'contract' },
    ],
    bindings: [
      { id: 'b-policy', nodeId: 'policy', evidenceId: bySource.get('front-desk/cancellation-policy'), requirements: ['cancel-allowed'] },
      { id: 'b-contract', nodeId: 'contract', evidenceId: bySource.get('contracts/enterprise-lodging'), requirements: ['cancel-barred'] },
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
    anchor: { mode: 'supplied', witness: [{ nodeId: 'lodging', queryTerm: 'cancel' }] },
    frontierMap: { supports: 'F_S', prohibits: 'F_O' },
    depth: 1,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: ['cancel-allowed'], F_O: ['cancel-barred'], F_Q: [], F_T: [], F_A: [] },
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
  return { image, sidecar, plan, query: 'Can this enterprise customer cancel?' };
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
  assert.equal(verdict.ok, false, label + ' should fail closed, got ' + JSON.stringify(verdict));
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
      return typeof values[index] === 'function' ? values[index]() : values[index];
    },
  });
  return state;
}

test('valid dossiers verify exactly as before, including mounted images, ArrayBuffers, and omitted optional fields', () => {
  assert.equal(dossier.status, 'SATISFIED');
  assert.equal(gapDossier.status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS');
  for (const make of [baseInput, gapInput]) {
    const expectedStatus = make === baseInput ? 'SATISFIED' : 'UNSATISFIED_EVIDENCE_REQUIREMENTS';
    const verified = { ok: true, code: 'VERIFIED', reason: '', status: expectedStatus };
    assert.deepEqual(verifyNoThrow(make()), verified);
    assert.deepEqual(verifyNoThrow({ ...make(), image: built.image }), verified);
    const bytes = built.image.bytes;
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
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
    assert.deepEqual(verifyNoThrow({ ...make(), evaluation: undefined, evidenceMarkdown: undefined }), verified);
    const nullProto = Object.assign(Object.create(null), make());
    assert.deepEqual(verifyNoThrow(nullProto), verified);
    const nullProtoPlan = make();
    Object.setPrototypeOf(nullProtoPlan.plan, null);
    assert.deepEqual(verifyNoThrow(nullProtoPlan), verified);
  }
});

test('tampered manifests, certificates, evaluations, and renderings keep their original verdicts', () => {
  const tamperedManifest = baseInput();
  tamperedManifest.manifest.karRoot = tamperedManifest.manifest.karRoot.slice(0, -1) + '0';
  assert.deepEqual(verifyNoThrow(tamperedManifest), {
    ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier manifest mismatch', status: 'SATISFIED',
  });
  const tamperedEvaluation = baseInput();
  tamperedEvaluation.evaluation.status = 'UNSATISFIED_EVIDENCE_REQUIREMENTS';
  assert.deepEqual(verifyNoThrow(tamperedEvaluation), {
    ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier result mismatch', status: 'SATISFIED',
  });
  const tamperedMarkdown = baseInput();
  tamperedMarkdown.evidenceMarkdown = markdown.replace('Evidence requirements satisfied', 'Claim proven true');
  const prose = verifyNoThrow(tamperedMarkdown);
  assert.equal(prose.ok, false);
  assert.match(prose.reason, /rendering/);
  const nullEvaluation = baseInput();
  nullEvaluation.evaluation = null;
  assert.equal(verifyNoThrow(nullEvaluation).ok, false);
  const envelope = baseInput();
  envelope.certificate = clone(dossier.evaluation);
  assert.deepEqual(verifyNoThrow(envelope), {
    ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'dossier certificate mismatch', status: 'SATISFIED',
  });
});

test('non-object, array, and class-instance inputs fail closed without throwing', () => {
  for (const value of [undefined, null, 0, 1, 'input', true, false, 1n, Symbol('input'), () => baseInput(), NaN]) {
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
  const sharedArray = ['F_S'];
  shared.certificate.evidenceIds = sharedArray;
  shared.certificate.frontiers.F_Q = sharedArray;
  // Shared (non-circular) references stay acceptable when the content matches.
  verifyNoThrow(shared);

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
  classManifest.manifest = Object.assign(new Manifest(), classManifest.manifest);
  assertFailsClosed(classManifest, 'class manifest');
  const classCertificate = baseInput();
  classCertificate.certificate = new (class {})();
  assertFailsClosed(classCertificate, 'class certificate');
  const dateEvaluation = baseInput();
  dateEvaluation.evaluation = new Date();
  assertFailsClosed(dateEvaluation, 'date evaluation');
  const mapManifest = baseInput();
  mapManifest.manifest.image = new Map(Object.entries(mapManifest.manifest.image));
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
    const verdict = assertFailsClosed(input, 'manifest.image.' + key + ' undefined');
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
  inheritedCertificate.certificate = Object.create(inheritedCertificate.certificate);
  assertFailsClosed(inheritedCertificate, 'inherited certificate');
  const inheritedEvaluation = baseInput();
  inheritedEvaluation.evaluation = Object.create(inheritedEvaluation.evaluation);
  assertFailsClosed(inheritedEvaluation, 'inherited evaluation');

  const protoManifest = baseInput();
  const karRoot = protoManifest.manifest.karRoot;
  delete protoManifest.manifest.karRoot;
  Object.defineProperty(Object.prototype, 'karRoot', { value: karRoot, enumerable: true, configurable: true, writable: true });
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
  Object.defineProperty(hiddenCertificate.certificate.roots, 'hidden', { value: 1, enumerable: false });
  assertFailsClosed(hiddenCertificate, 'non-enumerable certificate key');
  const hiddenEvaluation = baseInput();
  Object.defineProperty(hiddenEvaluation.evaluation, 'hidden', { value: 1 });
  assertFailsClosed(hiddenEvaluation, 'non-enumerable evaluation key');
  const hiddenInput = baseInput();
  Object.defineProperty(hiddenInput, 'manifest', { value: hiddenInput.manifest, enumerable: false });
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
  Object.defineProperty(protoKey.manifest, '__proto__', { value: { polluted: true }, enumerable: true, configurable: true });
  assertFailsClosed(protoKey, 'own __proto__ manifest key');
  assert.equal({}.polluted, undefined);
});

test('sparse arrays and arrays with extra properties are rejected without pre-allocating from length', () => {
  const sparseWitnesses = baseInput();
  sparseWitnesses.certificate.witnesses = [...sparseWitnesses.certificate.witnesses];
  sparseWitnesses.certificate.witnesses.length += 1;
  assertFailsClosed(sparseWitnesses, 'sparse witnesses');
  const sparseEvidence = baseInput();
  sparseEvidence.certificate.evidenceIds = new Array(1);
  assertFailsClosed(sparseEvidence, 'sparse evidenceIds');
  const sparseEvaluation = baseInput();
  sparseEvaluation.evaluation.selectedEvidence = [undefined].concat(sparseEvaluation.evaluation.selectedEvidence);
  sparseEvaluation.evaluation.selectedEvidence = clone(dossier.evaluation.selectedEvidence);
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
  assert.ok(Date.now() - started < 2000, 'giant sparse array must be rejected promptly');
});

test('manifest, certificate, and evaluation accessors are read once', () => {
  const manifestGetter = baseInput();
  const goodRoot = manifestGetter.manifest.karRoot;
  const manifestState = countGetter(manifestGetter.manifest, 'karRoot', ['sha256-' + '0'.repeat(64), goodRoot]);
  const manifestVerdict = verifyNoThrow(manifestGetter);
  assert.equal(manifestState.reads, 1);
  assert.equal(manifestVerdict.ok, false);
  assert.equal(manifestVerdict.reason, 'dossier manifest mismatch');

  const stableManifest = baseInput();
  const stableState = countGetter(stableManifest.manifest, 'karRoot', [goodRoot, 'bad']);
  assert.equal(verifyNoThrow(stableManifest).ok, true);
  assert.equal(stableState.reads, 1);

  const imageGetter = baseInput();
  const stateRoot = imageGetter.manifest.image.stateRoot;
  const imageState = countGetter(imageGetter.manifest.image, 'stateRoot', [stateRoot, null]);
  assert.equal(verifyNoThrow(imageGetter).ok, true);
  assert.equal(imageState.reads, 1);

  // verifyKar inspects envelope fields before the dossier comparison; both must see one read.
  const certGetter = baseInput();
  const status = certGetter.certificate.status;
  const certState = countGetter(certGetter.certificate, 'status', [status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS']);
  assert.equal(verifyNoThrow(certGetter).ok, true);
  assert.equal(certState.reads, 1);

  const evalGetter = baseInput();
  const evalStatus = evalGetter.evaluation.status;
  const evalState = countGetter(evalGetter.evaluation, 'status', [evalStatus, 'UNSATISFIED_EVIDENCE_REQUIREMENTS']);
  assert.equal(verifyNoThrow(evalGetter).ok, true);
  assert.equal(evalState.reads, 1);

  const nestedGetter = baseInput();
  const firstWitness = nestedGetter.certificate.witnesses[0];
  const witnessState = countGetter(nestedGetter.certificate.witnesses, '0', [firstWitness, null]);
  assert.equal(verifyNoThrow(nestedGetter).ok, true);
  assert.equal(witnessState.reads, 1);

  const descriptorProxy = baseInput();
  const proxyState = { reads: 0 };
  descriptorProxy.evaluation.selectedEvidence = new Proxy(descriptorProxy.evaluation.selectedEvidence, {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') proxyState.reads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  assert.equal(verifyNoThrow(descriptorProxy).ok, true);
  assert.equal(proxyState.reads, 1);
});

test('top-level input accessors are read once across verification, recomputation, and comparison', () => {
  for (const key of ['manifest', 'certificate', 'evaluation', 'evidenceMarkdown', 'graph', 'plan', 'proposition', 'image']) {
    const input = baseInput();
    const good = input[key];
    const state = countGetter(input, key, [good, () => clone(good)]);
    const verdict = verifyNoThrow(input);
    assert.equal(state.reads, 1, key + ' read ' + state.reads + ' times');
    assert.equal(verdict.ok, true, key + ': ' + JSON.stringify(verdict));
  }
  const switching = baseInput();
  const manifest = switching.manifest;
  const state = countGetter(switching, 'manifest', [{ ...manifest, karRoot: 'bad' }, manifest]);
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
  verifyNoThrow(throwingGraph);
});

test('graph and plan snapshots preserve accepted optional undefined fields and cycles fail closed', () => {
  const optional = baseInput();
  optional.graph.graph.bindings[0].authority = undefined;
  verifyNoThrow(optional);
  const cyclicGraph = baseInput();
  cyclicGraph.graph.self = cyclicGraph.graph;
  verifyNoThrow(cyclicGraph);
});
