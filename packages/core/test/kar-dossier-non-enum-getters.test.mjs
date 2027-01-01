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

function buildFixture() {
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
  const query = 'Can this enterprise customer cancel?';
  const dossier = createKarDossier({
    image: image.bytes,
    graph: sidecar,
    plan,
    proposition: query,
  });
  return {
    image,
    sidecar,
    plan,
    query,
    dossier,
    markdown: renderKarDossier(dossier),
  };
}

test('createKarDossier and verifyKarDossier skip non-enumerable getters on graph and plan without invoking them', () => {
  const fixture = buildFixture();
  let graphGetterCalls = 0;
  let planGetterCalls = 0;

  const sidecar = structuredClone(fixture.sidecar);
  Object.defineProperty(sidecar.graph, 'nonEnumHook', {
    enumerable: false,
    configurable: true,
    get() {
      graphGetterCalls += 1;
      throw new Error('non-enumerable graph getter invoked');
    },
  });

  const plan = structuredClone(fixture.plan);
  Object.defineProperty(plan, 'nonEnumHook', {
    enumerable: false,
    configurable: true,
    get() {
      planGetterCalls += 1;
      throw new Error('non-enumerable plan getter invoked');
    },
  });

  const created = createKarDossier({
    image: fixture.image.bytes,
    graph: sidecar,
    plan,
    proposition: fixture.query,
  });
  assert.equal(created.status, 'SATISFIED');
  assert.deepStrictEqual(created.roots, fixture.dossier.roots);
  assert.equal(graphGetterCalls, 0);
  assert.equal(planGetterCalls, 0);

  const verified = verifyKarDossier({
    image: fixture.image.bytes,
    graph: sidecar,
    plan,
    proposition: fixture.query,
    manifest: structuredClone(fixture.dossier.manifest),
    certificate: structuredClone(fixture.dossier.certificate),
    evaluation: structuredClone(fixture.dossier.evaluation),
    evidenceMarkdown: fixture.markdown,
  });
  assert.equal(verified.ok, true);
  assert.equal(verified.code, 'VERIFIED');
  assert.equal(graphGetterCalls, 0);
  assert.equal(planGetterCalls, 0);
});

test('verifyKarDossier rejects non-enumerable fields in JSON payloads without invoking their getters', () => {
  const fixture = buildFixture();

  for (const fieldName of ['manifest', 'certificate', 'evaluation']) {
    let getterCalls = 0;
    const input = {
      image: fixture.image.bytes,
      graph: structuredClone(fixture.sidecar),
      plan: structuredClone(fixture.plan),
      proposition: fixture.query,
      manifest: structuredClone(fixture.dossier.manifest),
      certificate: structuredClone(fixture.dossier.certificate),
      evaluation: structuredClone(fixture.dossier.evaluation),
      evidenceMarkdown: fixture.markdown,
    };
    const target =
      fieldName === 'manifest'
        ? input.manifest
        : fieldName === 'certificate'
          ? input.certificate.roots
          : input.evaluation;
    Object.defineProperty(target, 'hiddenGetter', {
      enumerable: false,
      configurable: true,
      get() {
        getterCalls += 1;
        throw new Error('hidden getter should never run');
      },
    });

    const verdict = verifyKarDossier(input);
    assert.equal(verdict.ok, false);
    assert.equal(verdict.code, 'KAR_RESULT_INVALID');
    assert.match(verdict.reason, /is not enumerable\./);
    assert.equal(getterCalls, 0, fieldName + ' non-enumerable getter ran');
  }
});

test('shared record cached during graph snapshot still rejects non-enumerable field in JSON snapshot without invoking getter', () => {
  const fixture = buildFixture();
  let sharedGetterCalls = 0;
  const shared = { note: 'enterprise-cancel' };
  Object.defineProperty(shared, 'hidden', {
    enumerable: false,
    configurable: true,
    get() {
      sharedGetterCalls += 1;
      throw new Error('shared non-enumerable getter ran');
    },
  });

  const sidecar = structuredClone(fixture.sidecar);
  sidecar.extra = shared;

  const evaluation = structuredClone(fixture.dossier.evaluation);
  evaluation.extra = shared;

  const verdict = verifyKarDossier({
    image: fixture.image.bytes,
    graph: sidecar,
    plan: structuredClone(fixture.plan),
    proposition: fixture.query,
    manifest: structuredClone(fixture.dossier.manifest),
    certificate: structuredClone(fixture.dossier.certificate),
    evaluation,
    evidenceMarkdown: fixture.markdown,
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'KAR_RESULT_INVALID');
  assert.match(verdict.reason, /evaluation\.extra\.hidden is not enumerable\./);
  assert.equal(sharedGetterCalls, 0);
});
