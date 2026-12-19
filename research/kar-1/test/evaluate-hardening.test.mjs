import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../dist/canonicalize.js';
import { EMPTY_ANCHOR, evaluate } from '../dist/evaluate.js';

const ROOT_RE = /^sha256-[0-9a-f]{64}$/;
const ROOT_KEYS = [
  'knowledgeRoot',
  'semanticRoot',
  'queryRoot',
  'planRoot',
  'anchorRoot',
  'frontierRoot',
  'frontierWitnessRoot',
  'evidenceSetRoot',
  'decisionRoot',
  'karRoot',
];

function validPlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { supports: 'F_S' },
    depth: 1,
    cardinalityBound: 1,
    coverageMode: 'requirements',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-10-10',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 20,
      maxClosureNodes: 50,
      maxClosureEdges: 100,
      maxFrontierEvidence: 20,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 50,
      maxCoverVisits: 10000,
    },
    lexical: null,
    ...overrides,
  };
}

function assertAllRootsValid(result) {
  for (const key of ROOT_KEYS) {
    assert.match(result.roots[key], ROOT_RE, `root ${key} must be sha256-hex`);
  }
}

test('evaluate fails closed with PLAN_INVALID on circular, BigInt, non-JSON, sparse/huge arrays, hostile-getter, and revoked Proxy plans', () => {
  const circular = {};
  circular.self = circular;

  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable(
    { version: 1 },
    {}
  );
  revokeObj();

  const { proxy: revokedFn, revoke: revokeFn } = Proxy.revocable(() => {}, {});
  revokeFn();

  const hostile = {};
  Object.defineProperty(hostile, 'version', {
    enumerable: true,
    get() {
      throw new Error('plan-getter-boom');
    },
  });

  const hugeSparse = [];
  hugeSparse[50_000_000] = 1;

  const maxSafeProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return Number.MAX_SAFE_INTEGER;
      return Reflect.get(target, prop, receiver);
    },
  });

  for (const badPlan of [
    circular,
    1n,
    () => {},
    Symbol('p'),
    NaN,
    Infinity,
    revokedObj,
    revokedFn,
    hostile,
    hugeSparse,
    maxSafeProxy,
  ]) {
    const result = evaluate(null, null, 'q', badPlan);
    assert.equal(result.status, 'PLAN_INVALID');
    assert.deepEqual(result.evidenceIds, []);
    assertAllRootsValid(result);
  }
});

test('evaluate eliminates planInput TOCTOU double-read, refuses sentinel planRoot execution, and domain-separates unserializable fallback', () => {
  // 1. Domain separation: { unserializable: true, input: 'plan' } must not collide with unserializable 1n
  const forged = evaluate(null, null, 'q', {
    unserializable: true,
    input: 'plan',
  });
  const unserializable = evaluate(null, null, 'q', 1n);
  assert.equal(forged.status, 'PLAN_INVALID');
  assert.equal(unserializable.status, 'PLAN_INVALID');
  assert.notEqual(forged.roots.planRoot, unserializable.roots.planRoot);

  // 2. TOCTOU reproducer A: stateful getter on planInput is read only once
  let depthReads = 0;
  const statefulPlan = validPlan();
  delete statefulPlan.depth;
  Object.defineProperty(statefulPlan, 'depth', {
    enumerable: true,
    get() {
      depthReads += 1;
      return depthReads === 1 ? 1 : 99;
    },
  });
  const rStateful = evaluate(null, null, 'n1', statefulPlan);
  assert.equal(depthReads, 1);
  assert.equal(rStateful.status, 'GRAPH_INVALID');
  assert.equal(rStateful.roots.planRoot, digest(validPlan({ depth: 1 })));

  // 3. TOCTOU reproducer B: Proxy whose ownKeys throws must NOT execute under sentinel planRoot
  const basePlan = validPlan();
  const throwingOwnKeysPlan = new Proxy(basePlan, {
    ownKeys() {
      throw new Error('ownKeys-boom');
    },
  });
  const rOwnKeys = evaluate(null, null, 'n1', throwingOwnKeysPlan);
  assert.equal(rOwnKeys.status, 'PLAN_INVALID');
  assert.equal(rOwnKeys.roots.planRoot, unserializable.roots.planRoot);

  // 4. TOCTOU reproducer C: getter flipping cardinalityBound between digest and validation is read once
  let cardReads = 0;
  const flippingCardPlan = validPlan();
  delete flippingCardPlan.cardinalityBound;
  Object.defineProperty(flippingCardPlan, 'cardinalityBound', {
    enumerable: true,
    get() {
      cardReads += 1;
      return cardReads === 1 ? 1 : 10;
    },
  });
  const rFlip = evaluate(null, null, 'n1', flippingCardPlan);
  assert.equal(cardReads, 1);
  assert.equal(rFlip.status, 'GRAPH_INVALID');
  assert.equal(
    rFlip.roots.planRoot,
    digest(validPlan({ cardinalityBound: 1 }))
  );
});

test('evaluate fails closed with GRAPH_INVALID on adversarial and nested hostile imageInput/graphInput', () => {
  const plan = validPlan();

  const circular = { version: 1 };
  circular.self = circular;

  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable(
    { version: 1, evidence: [] },
    {}
  );
  revokeObj();

  const { proxy: revokedFn, revoke: revokeFn } = Proxy.revocable(() => {}, {});
  revokeFn();

  const hostile = {};
  Object.defineProperty(hostile, 'version', {
    enumerable: true,
    get() {
      throw new Error('image-getter-boom');
    },
  });

  const nestedHostile = { version: 1, evidence: [revokedObj] };
  const hugeSparse = [];
  hugeSparse[50_000_000] = 1;

  for (const bad of [
    circular,
    42n,
    () => {},
    Symbol('g'),
    revokedObj,
    revokedFn,
    hostile,
    nestedHostile,
    hugeSparse,
  ]) {
    const rImg = evaluate(bad, null, 'n1', plan);
    assert.equal(rImg.status, 'GRAPH_INVALID');
    assert.deepEqual(rImg.evidenceIds, []);
    assertAllRootsValid(rImg);

    const rGraph = evaluate({ version: 1, evidence: [] }, bad, 'n1', plan);
    assert.equal(rGraph.status, 'GRAPH_INVALID');
    assert.deepEqual(rGraph.evidenceIds, []);
    assertAllRootsValid(rGraph);
  }
});

test('evaluate rejects Symbol/revoked Proxy query, verifies EMPTY_ANCHOR immutability, and handles Object.create(null)', () => {
  assert.equal(Object.isFrozen(EMPTY_ANCHOR), true);
  assert.equal(Object.isFrozen(EMPTY_ANCHOR.nodes), true);

  const plan = validPlan();
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();

  for (const badQuery of [revokedObj, Symbol('q')]) {
    const rBadQuery = evaluate(
      { version: 1, evidence: [] },
      null,
      badQuery,
      plan
    );
    assert.equal(rBadQuery.status, 'PLAN_INVALID');
    assertAllRootsValid(rBadQuery);
  }

  const nullProtoImg = Object.create(null);
  nullProtoImg.version = 1;
  nullProtoImg.evidence = [];
  const rNullProto = evaluate(nullProtoImg, Object.create(null), 'n1', plan);
  assert.equal(rNullProto.status, 'GRAPH_INVALID');
  assertAllRootsValid(rNullProto);
});
