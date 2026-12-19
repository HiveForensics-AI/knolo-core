import assert from 'node:assert/strict';
import test from 'node:test';
import { explainKarResult } from '../explain.mjs';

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

test('explainKarResult rejects null/non-object/revoked Proxy envelopes with clear TypeError and handles missing/adversarial context safely', () => {
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable(
    { status: 'SATISFIED' },
    {}
  );
  revokeObj();
  const { proxy: revokedFn, revoke: revokeFn } = Proxy.revocable(() => {}, {});
  revokeFn();

  for (const badEnvelope of [
    null,
    undefined,
    42,
    'bad',
    revokedObj,
    revokedFn,
  ]) {
    assert.throws(() => explainKarResult(badEnvelope, {}), TypeError);
  }

  // Omitted, null, or revoked Proxy context must not crash
  const bareResult = {
    status: 'PLAN_INVALID',
    evidenceIds: [],
    choices: [],
    frontiers: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    witnesses: [],
    decision: { status: 'PLAN_INVALID', coverage: {} },
    roots: {},
  };

  for (const badCtx of [undefined, null, 'bad', revokedObj, revokedFn]) {
    const explained = explainKarResult(bareResult, badCtx);
    assert.equal(explained.status, 'PLAN_INVALID');
    assert.equal(explained.grounding, null);
    assert.equal(explained.abstention?.status, 'PLAN_INVALID');
    assert.ok(Array.isArray(explained.lines));
    assert.equal(explained.lines[0], 'status PLAN_INVALID');
  }
});

test('explainKarResult handles malformed graph, non-array kar fields, Object.create(null), and hostile getters without throwing', () => {
  const plan = validPlan();

  // Malformed graph (nodes is a string, or missing relations/bindings) previously crashed admissionsFor
  const kar = Object.create(null);
  kar.status = 'UNSATISFIED_EVIDENCE_REQUIREMENTS';
  kar.evidenceIds = 'not-an-array';
  kar.choices = 123;
  kar.witnesses = 'not-an-array';
  kar.frontiers = Object.assign(Object.create(null), { F_S: 'not-an-array' });
  kar.decision = Object.assign(Object.create(null), {
    coverage: Object.create(null),
  });
  kar.roots = Object.create(null);

  const explained1 = explainKarResult(kar, {
    plan,
    graph: { nodes: 'not-an-array' },
    query: 'n1',
  });
  assert.equal(explained1.status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS');
  assert.deepEqual(explained1.evidence, []);

  const explained2 = explainKarResult(kar, {
    plan,
    graph: { nodes: [{ id: 'n1' }] },
    query: 'n1',
  });
  assert.equal(explained2.status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS');

  // Hostile getter on kar fields and revoked Proxy inside context.graph
  const { proxy: revokedGraph, revoke: revokeGraph } = Proxy.revocable(
    { nodes: [] },
    {}
  );
  revokeGraph();
  const hostileKar = { status: 'GRAPH_INVALID' };
  Object.defineProperty(hostileKar, 'witnesses', {
    enumerable: true,
    get() {
      throw new Error('witnesses-boom');
    },
  });
  Object.defineProperty(hostileKar, 'roots', {
    enumerable: true,
    get() {
      throw new Error('roots-boom');
    },
  });

  const explained3 = explainKarResult(hostileKar, {
    plan,
    graph: revokedGraph,
    query: 'n1',
  });
  assert.equal(explained3.status, 'GRAPH_INVALID');
  assert.deepEqual(explained3.evidence, []);
});

test('explainKarResult ignores inherited prototype properties on coverage, frontiers, and roots', () => {
  const protoCoverage = Object.create({ F_S: { covered: 0, required: 5 } });
  const protoFrontiers = Object.create({ F_S: ['leaked-id'] });
  const protoRoots = Object.create({ karRoot: 'sha256-leaked' });

  const explained = explainKarResult(
    {
      status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
      evidenceIds: [],
      choices: [],
      witnesses: [],
      frontiers: protoFrontiers,
      decision: {
        status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
        coverage: protoCoverage,
      },
      roots: protoRoots,
    },
    {}
  );

  assert.deepEqual(explained.abstention?.unmet, []);
  assert.ok(explained.lines.includes('frontier F_S '));
  assert.ok(!explained.lines.some((line) => line.includes('leaked-id')));
  assert.ok(!explained.lines.some((line) => line.includes('sha256-leaked')));
});
