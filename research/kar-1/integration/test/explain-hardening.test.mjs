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

test('explainKarResult rejects invalid envelopes, arrays, and invalid/throwing own kar properties with TypeError', () => {
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable(
    { status: 'SATISFIED' },
    {}
  );
  revokeObj();
  const { proxy: revokedFn, revoke: revokeFn } = Proxy.revocable(() => {}, {});
  revokeFn();

  const throwingKarEnvelope = {};
  Object.defineProperty(throwingKarEnvelope, 'kar', {
    enumerable: true,
    get() {
      throw new Error('kar-getter-boom');
    },
  });

  for (const badEnvelope of [
    null,
    undefined,
    42,
    'bad',
    [],
    revokedObj,
    revokedFn,
    { kar: revokedObj },
    { kar: 42 },
    throwingKarEnvelope,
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
    assert.deepEqual(explained.frontiers, {
      F_S: [],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    });
    assert.equal(explained.abstention?.status, 'PLAN_INVALID');
    assert.ok(Array.isArray(explained.lines));
    assert.equal(explained.lines[0], 'status PLAN_INVALID');
    assert.doesNotThrow(() => JSON.stringify(explained));
  }
});

test('explainKarResult bounds oversized arrays in O(1), sanitizes frontiers/grounding for JSON.stringify, and tolerates hostile elements', () => {
  const { proxy: revokedElem, revoke: revokeElem } = Proxy.revocable({}, {});
  revokeElem();

  const maxSafeProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return Number.MAX_SAFE_INTEGER;
      return Reflect.get(target, prop, receiver);
    },
  });

  const hugeSparse = [];
  hugeSparse[50_000_000] = 'e1';

  // Hostile getter on plan.anchor must not leak into returned grounding or break JSON.stringify
  const hostileAnchor = { mode: 'recompute', procedure: 'member-id-v1' };
  Object.defineProperty(hostileAnchor, 'toJSON', {
    enumerable: true,
    get() {
      throw new Error('anchor-toJSON-boom');
    },
  });
  Object.defineProperty(hostileAnchor, 'extra', {
    enumerable: true,
    get() {
      throw new Error('anchor-extra-boom');
    },
  });

  // Hostile getter on kar.frontiers must not leak into returned frontiers or break JSON.stringify
  const hostileFrontiers = { F_S: ['e1'], F_O: maxSafeProxy, F_Q: hugeSparse };
  Object.defineProperty(hostileFrontiers, 'toJSON', {
    enumerable: true,
    get() {
      throw new Error('frontiers-toJSON-boom');
    },
  });

  const kar = {
    status: 'SATISFIED',
    evidenceIds: maxSafeProxy,
    choices: [revokedElem, { evidenceId: 'e1', frontiers: ['F_S'] }],
    witnesses: [
      revokedElem,
      {
        frontier: 'F_S',
        evidenceId: 'e1',
        anchorId: 'a1',
        path: [revokedElem, { relation: 'supports' }],
      },
    ],
    frontiers: hostileFrontiers,
    decision: { status: 'SATISFIED', coverage: {} },
    roots: {},
  };

  const explained = explainKarResult(kar, {
    plan: { ...validPlan(), anchor: hostileAnchor },
    graph: { nodes: 'not-an-array' },
    query: 'n1',
  });

  assert.equal(explained.status, 'SATISFIED');
  assert.deepEqual(explained.grounding, {
    mode: 'recompute',
    procedure: 'member-id-v1',
  });
  assert.deepEqual(explained.frontiers, {
    F_S: ['e1'],
    F_O: [],
    F_Q: [],
    F_T: [],
    F_A: [],
  });
  assert.equal(explained.evidence.length, 1);
  assert.deepEqual(explained.evidence[0].relations, ['supports']);
  assert.doesNotThrow(() => JSON.stringify(explained));
});

test('explainKarResult blocks prototype leakage on coverage, frontiers, roots, and sparse arrays', () => {
  const protoCoverage = Object.create({ F_S: { covered: 0, required: 5 } });
  const protoFrontiers = Object.create({ F_S: ['leaked-id'] });
  const protoRoots = Object.create({ karRoot: 'sha256-leaked' });

  // Sparse array with polluted prototype must not leak inherited index 0
  const sparsePolluted = new Array(2);
  Object.setPrototypeOf(sparsePolluted, { 0: 'leaked-id' });
  sparsePolluted[1] = 'own-id';

  const explained = explainKarResult(
    {
      status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
      evidenceIds: sparsePolluted,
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
  assert.deepEqual(explained.abstention?.evidenceIds, ['own-id']);
  assert.deepEqual(explained.frontiers, {
    F_S: [],
    F_O: [],
    F_Q: [],
    F_T: [],
    F_A: [],
  });
  assert.ok(explained.lines.includes('frontier F_S '));
  assert.ok(!explained.lines.some((line) => line.includes('leaked-id')));
  assert.ok(!explained.lines.some((line) => line.includes('sha256-leaked')));
  assert.doesNotThrow(() => JSON.stringify(explained));
});

test('explainKarResult sanitizes supplied grounding with hostile witnesses, enforces shared element budget on shared sub-arrays, and bounds context.plan/graph Proxies', () => {
  const { proxy: revokedWitness, revoke: revokeWitness } = Proxy.revocable(
    { nodeId: 'bad' },
    {}
  );
  revokeWitness();

  const throwingQueryTermWitness = { nodeId: 'n2' };
  Object.defineProperty(throwingQueryTermWitness, 'queryTerm', {
    enumerable: true,
    get() {
      throw new Error('queryTerm-boom');
    },
  });

  const throwingNodeIdWitness = {};
  Object.defineProperty(throwingNodeIdWitness, 'nodeId', {
    enumerable: true,
    get() {
      throw new Error('nodeId-boom');
    },
  });

  const maxSafeProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return Number.MAX_SAFE_INTEGER;
      return Reflect.get(target, prop, receiver);
    },
  });

  // 1. Supplied grounding with hostile witness entries + giant Proxy arrays nested in context.plan/graph
  const suppliedExplained = explainKarResult(
    {
      status: 'SATISFIED',
      evidenceIds: [],
      choices: [],
      witnesses: [],
      frontiers: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
      decision: { status: 'SATISFIED', coverage: {} },
      roots: {},
    },
    {
      plan: {
        ...validPlan(),
        requirements: {
          F_S: maxSafeProxy,
          F_O: [],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
        anchor: {
          mode: 'supplied',
          witness: [
            revokedWitness,
            throwingNodeIdWitness,
            throwingQueryTermWitness,
            { nodeId: 'n1', queryTerm: 'q1' },
          ],
        },
      },
      graph: {
        version: 1,
        knowledgeRoot: `sha256-${'0'.repeat(64)}`,
        provenance: { producer: 'test' },
        nodes: maxSafeProxy,
        relations: [],
        bindings: [],
      },
      query: 'n1',
    }
  );

  assert.deepEqual(suppliedExplained.grounding, {
    mode: 'supplied',
    witness: [{ nodeId: 'n2' }, { nodeId: 'n1', queryTerm: 'q1' }],
  });
  assert.ok(suppliedExplained.lines.includes('grounding supplied n1:q1,n2'));
  assert.doesNotThrow(() => JSON.stringify(suppliedExplained));

  // 2. Shared element budget blocks O(N^2) DoS via witnesses x shared path
  const sharedPath = Array.from({ length: 1000 }, () => ({
    relation: 'supports',
  }));
  const sharedWitnesses = Array.from({ length: 1000 }, (_, i) => ({
    frontier: 'F_S',
    evidenceId: `e${i}`,
    anchorId: 'a1',
    path: sharedPath,
  }));
  const pathBudgetResult = explainKarResult(
    {
      status: 'SATISFIED',
      evidenceIds: [],
      choices: [],
      witnesses: sharedWitnesses,
      frontiers: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
      decision: { status: 'SATISFIED', coverage: {} },
      roots: {},
    },
    {}
  );
  const totalRelations = pathBudgetResult.evidence.reduce(
    (sum, row) => sum + row.relations.length,
    0
  );
  assert.equal(pathBudgetResult.evidence.length, 1000);
  assert.ok(totalRelations <= 100_000);
  assert.ok(totalRelations > 0);

  // 3. Shared element budget blocks O(N^2) DoS via choices x shared frontiers
  const sharedFrontiers = Array.from({ length: 1000 }, () => 'F_S');
  const sharedChoices = Array.from({ length: 1000 }, (_, i) => ({
    evidenceId: `c${i}`,
    frontiers: sharedFrontiers,
  }));
  const choiceBudgetResult = explainKarResult(
    {
      status: 'SATISFIED',
      evidenceIds: [],
      choices: sharedChoices,
      witnesses: [],
      frontiers: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
      decision: { status: 'SATISFIED', coverage: {} },
      roots: {},
    },
    {}
  );
  assert.equal(choiceBudgetResult.status, 'SATISFIED');
  assert.doesNotThrow(() => JSON.stringify(choiceBudgetResult));
});
