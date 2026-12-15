import assert from 'node:assert/strict';
import test from 'node:test';
import {
  askCortex,
  CortexError,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';
import { planDigestOf } from '../dist/cortex/kar.js';
import {
  compileCegSource,
  createCegSource,
} from '../dist/experimental/kar/authoring/index.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';

const encoder = new TextEncoder();

const isPlanUnbound = (error) =>
  error instanceof CortexError &&
  error.code === 'CORTEX_KAR_UNBOUND' &&
  error.path === 'plan';

function makeBoundFixture() {
  const image = createKnowledgeImageV5({
    actor: 'cortex-session-plan-snapshot-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Contract permits renewal after notice.'),
        meta: { source: 'doc-a.txt' },
      },
    ],
  });
  const built = createCegSource()
    .concept('beta', { label: 'Beta' })
    .concept('alpha', { label: 'Alpha' })
    .evidence('e1', { source: 'doc-a.txt' })
    .relation('beta', 'supports', 'alpha')
    .bind('alpha', { evidence: 'e1', requirements: ['req-1'] })
    .requirement('req-1')
    .build();
  const compiled = compileCegSource({
    image: image.bytes,
    source: built.source,
  });
  assert.equal(compiled.ok, true);
  const nodeId = compiled.sidecar.graph.nodes[0].id;
  const basePlan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId }] },
    frontierMap: { supports: 'F_S' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: ['req-1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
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
      maxCoverVisits: 1000,
    },
    lexical: null,
  };
  return { image, sidecar: compiled.sidecar, basePlan };
}

test('createCortexSession rejects invalid, non-plain, non-JSON, sparse, circular, and throwing plans with CORTEX_KAR_UNBOUND', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Valve inspection passed.' },
  ]);
  const circular = { version: 1 };
  circular.self = circular;
  const sparse = new Array(2);
  sparse[1] = 'x';
  class CustomPlan {
    version = 1;
  }
  const throwingGetter = {};
  Object.defineProperty(throwingGetter, 'version', {
    enumerable: true,
    get() {
      throw new Error('getter failed');
    },
  });
  const revoked = Proxy.revocable({ version: 1 }, {});
  revoked.revoke();

  for (const badPlan of [
    null,
    'plan',
    42,
    true,
    [],
    new Date(0),
    new Map(),
    Object.create({ version: 1 }),
    new CustomPlan(),
    { a: undefined },
    { a: Number.NaN },
    { a: Number.POSITIVE_INFINITY },
    { a: 1n },
    { a: Symbol('s') },
    { a: () => {} },
    { arr: sparse },
    circular,
    throwingGetter,
    revoked.proxy,
  ]) {
    await assert.rejects(
      () => createCortexSession({ image: pack, plan: badPlan }),
      isPlanUnbound
    );
  }
});

test('createCortexSession snapshots plan once against TOCTOU getters and caller mutations', async () => {
  const { image, sidecar, basePlan } = makeBoundFixture();

  let reads = 0;
  const toctouPlan = {
    ...basePlan,
    requirements: {
      ...basePlan.requirements,
      F_S: [...basePlan.requirements.F_S],
    },
    bounds: { ...basePlan.bounds },
  };
  Object.defineProperty(toctouPlan, 'cardinalityBound', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 4 : 0;
    },
  });

  const session = await createCortexSession({
    image: image.bytes,
    graph: sidecar,
    plan: toctouPlan,
  });

  assert.equal(reads, 1);
  assert.equal(session.planDigest, planDigestOf(basePlan));

  // Mutating caller's plan after session creation must not alter session.plan or break trace verification.
  toctouPlan.requirements.F_S.push('tampered-req');
  toctouPlan.bounds.maxCoverVisits = 0;

  const trace = await askCortex(session, {
    question: 'alpha',
    mode: 'prove_or_abstain',
  });
  assert.equal(trace.karEvaluations.length, 1);
  assert.equal(trace.karEvaluations[0].status, 'SATISFIED');
  assert.equal(trace.karEvaluations[0].planDigest, session.planDigest);

  const verified = await verifyCortexAnswer({
    image: image.bytes,
    graph: sidecar,
    question: trace.question,
    result: trace,
  });
  assert.equal(verified.ok, true, verified.message);
});

test('createCortexSession normalizes -0 and keeps __proto__ as an own property in snapshotted plan', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Valve inspection passed.' },
  ]);
  const negZeroSession = await createCortexSession({
    image: pack,
    plan: { version: 1, negativeZero: -0 },
  });
  assert.equal(Object.is(negZeroSession.plan.negativeZero, 0), true);
  assert.equal(negZeroSession.planDigest, planDigestOf(negZeroSession.plan));

  const protoPlan = JSON.parse('{"version":1,"__proto__":{"polluted":true}}');
  const protoSession = await createCortexSession({
    image: pack,
    plan: protoPlan,
  });
  const snapped = protoSession.plan;
  assert.equal(
    Object.prototype.hasOwnProperty.call(snapped, '__proto__'),
    true
  );
  assert.equal(Object.getPrototypeOf(snapped), Object.prototype);
  assert.equal(snapped.polluted, undefined);
  assert.equal(protoSession.planDigest, digest(snapped));
});

test('createCortexSession enforces maximum plan nesting depth matching kar.ts', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Valve inspection passed.' },
  ]);

  let atLimit = 1;
  for (let i = 0; i < 128; i += 1) {
    atLimit = { nested: atLimit };
  }
  const okSession = await createCortexSession({ image: pack, plan: atLimit });
  assert.equal(okSession.planDigest, planDigestOf(atLimit));

  const tooDeep = { nested: atLimit };
  await assert.rejects(
    () => createCortexSession({ image: pack, plan: tooDeep }),
    (error) =>
      isPlanUnbound(error) && /maximum nesting depth/i.test(error.message)
  );
});

test('createCortexSession ignores inherited plan property and reads own plan getter once', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Valve inspection passed.' },
  ]);

  const inheritedInput = Object.create({ plan: { version: 1 } });
  inheritedInput.image = pack;
  const inheritedSession = await createCortexSession(inheritedInput);
  assert.equal(inheritedSession.plan, undefined);
  assert.equal(inheritedSession.planDigest, undefined);

  let planReads = 0;
  const getterInput = { image: pack };
  Object.defineProperty(getterInput, 'plan', {
    enumerable: true,
    get() {
      planReads += 1;
      return { version: planReads };
    },
  });
  const getterSession = await createCortexSession(getterInput);
  assert.equal(planReads, 1);
  assert.equal(getterSession.plan.version, 1);
  assert.equal(getterSession.planDigest, planDigestOf({ version: 1 }));
});
