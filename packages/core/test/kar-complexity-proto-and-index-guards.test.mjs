import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import { createKarSession, inspectKarComplexity } from '../dist/kar/index.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function makeSessionAndPlan(
  relationType = 'supports',
  frontierMap = { supports: 'F_S' }
) {
  const image = createKnowledgeImageV5({
    actor: 'complexity-proto-guards',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Annual refunds stay within 30 days.'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const evidence = image.objects
    .map((object) => ({ id: object.id, text: decoder.decode(object.bytes) }))
    .sort((left, right) =>
      left.id < right.id ? -1 : left.id > right.id ? 1 : 0
    );
  const knowledgeRoot = digest({ version: 1, evidence });
  const evidenceId = evidence[0].id;
  const graph = {
    version: 1,
    knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'anchor' }, { id: 'target' }],
    relations: [
      { id: 'rel-1', from: 'anchor', relation: relationType, to: 'target' },
    ],
    bindings: [
      {
        id: 'bind-1',
        nodeId: 'target',
        evidenceId,
        requirements: ['r1'],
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
  const session = createKarSession({ image: image.bytes, graph: sidecar });
  const plan = {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: 'anchor', queryTerm: 'anchor' }],
    },
    frontierMap,
    depth: 2,
    cardinalityBound: 3,
    coverageMode: 'requirements',
    requirements: { F_S: ['r1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-15',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 10,
      maxCoverVisits: 100,
    },
    lexical: null,
  };
  return { session, plan, evidenceId };
}

test('inspectKarComplexity handles Object.prototype relation names safely and preserves own __proto__ frontier mappings', () => {
  for (const protoRelation of ['toString', 'constructor', 'valueOf']) {
    const { session, plan } = makeSessionAndPlan(protoRelation, {
      supports: 'F_S',
    });
    const res = inspectKarComplexity(session, plan, 'anchor');
    assert.equal(res.code, null);
    assert.equal(res.candidates, 0);
    assert.equal(res.risk, 'low');
  }

  const protoFrontierMap = JSON.parse('{"__proto__":"F_S"}');
  const { session, plan } = makeSessionAndPlan('__proto__', protoFrontierMap);
  const res = inspectKarComplexity(session, plan, 'anchor');
  assert.equal(res.code, null);
  assert.equal(res.candidates, 1);
  assert.equal(res.searchPool, 1);
});

test('inspectKarComplexity fails closed with KAR_GRAPH_INVALID on malformed or throwing relation/binding index entries', () => {
  const { session, plan, evidenceId } = makeSessionAndPlan();
  const validBinding = {
    id: 'bind-1',
    nodeId: 'target',
    evidenceId,
    requirements: ['r1'],
  };
  const validRelation = {
    id: 'rel-1',
    from: 'anchor',
    relation: 'supports',
    to: 'target',
  };

  const badBindings = [
    { ...validBinding, id: '' },
    { ...validBinding, nodeId: '' },
    { ...validBinding, evidenceId: '' },
    { ...validBinding, requirements: null },
    { ...validBinding, requirements: ['r1', , 'r2'] },
    { ...validBinding, requirements: [123] },
    { ...validBinding, authority: 1.5 },
    { ...validBinding, authority: -0 },
    { ...validBinding, authority: Number.MAX_SAFE_INTEGER + 1 },
    { ...validBinding, unauthorized: 'yes' },
    { ...validBinding, validFrom: 20260101 },
    { ...validBinding, validUntil: false },
    { ...validBinding, provenance: 42 },
    {
      ...validBinding,
      get requirements() {
        throw new Error('binding requirements boom');
      },
    },
  ];

  for (const badBinding of badBindings) {
    for (const badSession of [
      {
        ...session,
        indexes: {
          ...session.indexes,
          bindingsByNode: new Map([['target', [badBinding]]]),
        },
      },
      {
        ...session,
        indexes: {
          ...session.indexes,
          bindingsByEvidence: new Map([[evidenceId, [badBinding]]]),
        },
      },
      {
        ...session,
        graph: { bindings: [badBinding] },
      },
    ]) {
      const res = inspectKarComplexity(badSession, plan, 'anchor');
      assert.equal(res.risk, 'unknown');
      assert.equal(res.code, 'KAR_GRAPH_INVALID');
    }
  }

  const badRelations = [
    { ...validRelation, id: '' },
    { ...validRelation, from: '' },
    { ...validRelation, relation: '' },
    { ...validRelation, to: 123 },
    {
      ...validRelation,
      get to() {
        throw new Error('relation getter boom');
      },
    },
  ];

  for (const badRelation of badRelations) {
    const res = inspectKarComplexity(
      {
        ...session,
        indexes: {
          ...session.indexes,
          relationsByFrom: new Map([['anchor', [badRelation]]]),
        },
      },
      plan,
      'anchor'
    );
    assert.equal(res.risk, 'unknown');
    assert.equal(res.code, 'KAR_GRAPH_INVALID');
  }
});

test('inspectKarComplexity avoids rawGraph spread crashes, reads index fields once, and isolates custom and null prototypes', () => {
  const { session, plan, evidenceId } = makeSessionAndPlan();

  let unrelatedReads = 0;
  const graphWithThrowingExtra = {
    bindings: session.graph.bindings,
    get extra() {
      unrelatedReads += 1;
      throw new Error('unrelated graph getter boom');
    },
  };
  const extraRes = inspectKarComplexity(
    { ...session, graph: graphWithThrowingExtra },
    plan,
    'anchor'
  );
  assert.equal(extraRes.code, null);
  assert.equal(unrelatedReads, 0);

  let reqReads = 0;
  let relReads = 0;
  const toctouBinding = {
    id: 'bind-1',
    nodeId: 'target',
    evidenceId,
    get requirements() {
      reqReads += 1;
      return reqReads === 1 ? ['r1'] : null;
    },
  };
  const toctouRelation = {
    id: 'rel-1',
    from: 'anchor',
    get relation() {
      relReads += 1;
      return relReads === 1 ? 'supports' : null;
    },
    to: 'target',
  };
  const toctouRes = inspectKarComplexity(
    {
      ...session,
      indexes: {
        relationsByFrom: new Map([['anchor', [toctouRelation]]]),
        bindingsByNode: new Map([['target', [toctouBinding]]]),
        bindingsByEvidence: new Map([
          [evidenceId, [session.graph.bindings[0]]],
        ]),
      },
    },
    plan,
    'anchor'
  );
  assert.equal(toctouRes.code, null);
  assert.equal(toctouRes.candidates, 1);
  assert.equal(reqReads, 1);
  assert.equal(relReads, 1);

  let setterFired = false;
  const customProto = {};
  Object.defineProperty(customProto, 'pollutedPlanKey', {
    configurable: true,
    set() {
      setterFired = true;
    },
  });
  Object.defineProperty(customProto, 'injectedRel', {
    configurable: true,
    value: 'F_S',
  });
  const unknownRes = inspectKarComplexity(
    session,
    { ...plan, pollutedPlanKey: 'x' },
    'anchor'
  );
  assert.equal(unknownRes.code, 'KAR_PLAN_INVALID');

  const protoPlan = Object.assign(Object.create(customProto), plan);
  const protoPlanRes = inspectKarComplexity(session, protoPlan, 'anchor');
  assert.equal(protoPlanRes.code, 'KAR_PLAN_INVALID');
  assert.equal(setterFired, false);

  const protoFrontierMap = Object.create(customProto);
  const protoFrontierRes = inspectKarComplexity(
    session,
    { ...plan, frontierMap: protoFrontierMap },
    'anchor'
  );
  assert.equal(protoFrontierRes.code, 'KAR_PLAN_INVALID');
  assert.equal(setterFired, false);

  const nullFrontierMap = Object.assign(Object.create(null), {
    supports: 'F_S',
  });
  const { session: injectedSession, plan: injectedPlan } = makeSessionAndPlan(
    'injectedRel',
    nullFrontierMap
  );
  const isolatedRes = inspectKarComplexity(
    injectedSession,
    injectedPlan,
    'anchor'
  );
  assert.equal(isolatedRes.code, null);
  assert.equal(isolatedRes.candidates, 0);
  assert.equal(setterFired, false);
});
