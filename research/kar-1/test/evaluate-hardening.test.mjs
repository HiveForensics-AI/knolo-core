import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate } from '../dist/evaluate.js';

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

function validPlan() {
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
  };
}

function assertAllRootsValid(result) {
  for (const key of ROOT_KEYS) {
    assert.match(result.roots[key], ROOT_RE, `root ${key} must be sha256-hex`);
  }
}

test('evaluate fails closed with PLAN_INVALID on circular, BigInt, function, symbol, hostile-getter, and revoked Proxy plans', () => {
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

  for (const badPlan of [
    circular,
    1n,
    () => {},
    Symbol('p'),
    revokedObj,
    revokedFn,
    hostile,
  ]) {
    const result = evaluate(null, null, 'q', badPlan);
    assert.equal(result.status, 'PLAN_INVALID');
    assert.deepEqual(result.evidenceIds, []);
    assertAllRootsValid(result);
  }
});

test('evaluate fails closed with GRAPH_INVALID on adversarial imageInput and graphInput (revoked Proxy, circular, BigInt, hostile getter)', () => {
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

  for (const bad of [
    circular,
    42n,
    () => {},
    Symbol('g'),
    revokedObj,
    revokedFn,
    hostile,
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

test('evaluate fails closed with PLAN_INVALID when query is a revoked Proxy or symbol, and handles Object.create(null) inputs', () => {
  const plan = validPlan();
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();

  const rRevokedQuery = evaluate(
    { version: 1, evidence: [] },
    null,
    revokedObj,
    plan
  );
  assert.equal(rRevokedQuery.status, 'PLAN_INVALID');
  assertAllRootsValid(rRevokedQuery);

  const nullProtoImg = Object.create(null);
  nullProtoImg.version = 1;
  nullProtoImg.evidence = [];
  const rNullProto = evaluate(nullProtoImg, Object.create(null), 'n1', plan);
  assert.equal(rNullProto.status, 'GRAPH_INVALID');
  assertAllRootsValid(rNullProto);
});
