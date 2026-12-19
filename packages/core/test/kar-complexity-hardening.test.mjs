import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createKarSession, inspectKarComplexity } from '../dist/kar/index.js';
import { compileCegSource, parseCegSource } from '../dist/kar/authoring/index.js';

function makeSessionAndPlan() {
  const image = createKnowledgeImageV5({
    actor: 'complexity-hardening',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Annual refunds stay within 30 days.'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const parsed = parseCegSource(
    JSON.stringify({
      format: 'ceg-source-1',
      concepts: { refund: {} },
      evidence: { e1: { source: 'policy.md' } },
      relations: [],
      bindings: [{ concept: 'refund', evidence: 'e1', requirements: ['r1'] }],
      requirements: ['r1'],
    })
  );
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({ source: parsed.source, image: image.bytes });
  assert.equal(compiled.ok, true);
  const session = createKarSession({ image: image.bytes, graph: compiled.sidecar });
  const plan = {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { supports: 'F_S' },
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
  return { session, plan };
}

test('inspectKarComplexity fails closed on partial sessions, fake Maps, non-string texts, and throwing getters', () => {
  const { session, plan } = makeSessionAndPlan();

  const badSessions = [
    { graph: {}, texts: new Map(), nodeById: new Map(), indexes: {} },
    { graph: { bindings: [] }, texts: new Map(), nodeById: new Map([['refund', {}]]), indexes: {} },
    {
      graph: { bindings: [] },
      texts: new Map([['e1', 123]]),
      nodeById: new Map([['refund', {}]]),
      indexes: {
        relationsByFrom: new Map(),
        bindingsByNode: new Map(),
        bindingsByEvidence: new Map(),
      },
    },
    {
      ...session,
      indexes: {
        relationsByFrom: new Map([['refund', 123]]),
        bindingsByNode: new Map(),
        bindingsByEvidence: new Map(),
      },
    },
    { ...session, nodeById: Object.create(Map.prototype) },
    { ...session, texts: Object.create(Map.prototype) },
    Object.assign(new Date(), session),
    {
      get graph() {
        throw new Error('session getter boom');
      },
      texts: new Map(),
      nodeById: new Map(),
      indexes: {},
    },
  ];

  for (const bad of badSessions) {
    const res = inspectKarComplexity(bad, plan, 'refund');
    assert.equal(res.risk, 'unknown');
    assert.equal(res.code, 'KAR_GRAPH_INVALID');
  }
});

test('inspectKarComplexity rejects inherited/non-plain plans and snapshots plan getters once to prevent metric forgery', () => {
  const { session, plan } = makeSessionAndPlan();

  for (const badPlan of [
    Object.create(plan),
    Object.assign(new Date(), plan),
    Object.assign(new Map(), plan),
    { ...plan, depth: -0 },
  ]) {
    const res = inspectKarComplexity(session, badPlan, 'refund');
    assert.equal(res.risk, 'unknown');
    assert.equal(res.code, 'KAR_PLAN_INVALID');
  }

  let cardReads = 0;
  let visitsReads = 0;
  const toctouPlan = {
    ...plan,
    get cardinalityBound() {
      cardReads += 1;
      return cardReads === 1 ? 2 : Number.NaN;
    },
    bounds: {
      ...plan.bounds,
      get maxCoverVisits() {
        visitsReads += 1;
        return visitsReads === 1 ? 100 : Number.NaN;
      },
    },
  };
  const res = inspectKarComplexity(session, toctouPlan, 'refund');
  assert.equal(cardReads, 1);
  assert.equal(visitsReads, 1);
  assert.equal(res.code, null);
  assert.equal(res.cardinalityBound, 2);
  assert.equal(res.maxCoverVisits, 100);
  assert.equal(Number.isFinite(res.estimatedCombinationUpperBound), true);
});
