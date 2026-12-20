import assert from 'node:assert/strict';
import test from 'node:test';
import { diffCegGraphs } from '../dist/experimental/kar/authoring/diff.js';

const ROOT_A = `sha256-${'a'.repeat(64)}`;
const ROOT_B = `sha256-${'b'.repeat(64)}`;

function makeGraph(overrides = {}) {
  return {
    version: 1,
    knowledgeRoot: ROOT_A,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }, { id: 'n2' }],
    relations: [{ id: 'r1', from: 'n1', relation: 'supports', to: 'n2' }],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-1'],
        authority: 10,
      },
    ],
    ...overrides,
  };
}

test('diffCegGraphs rejects non-plain wrappers, non-plain graphs, and non-plain nested entries while accepting null-prototype records', () => {
  const base = makeGraph();
  class Custom {}

  for (const badSide of [
    Object.assign(new Date(), base),
    Object.assign(new Map(), base),
    Object.assign(new Set(), base),
    Object.assign(new Custom(), base),
    Object.assign(Object.create({ inherited: 1 }), base),
    Object.assign(new Date(), { graph: base }),
    { graph: Object.assign(new Date(), base) },
    { graph: Object.assign(new Custom(), base) },
    makeGraph({ provenance: Object.assign(new Date(), { producer: 'test' }) }),
    makeGraph({
      nodes: [Object.assign(new Custom(), { id: 'n1' }), { id: 'n2' }],
    }),
  ]) {
    const res = diffCegGraphs(badSide, base);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  }

  const nullProtoGraph = Object.assign(Object.create(null), base);
  const nullProtoSidecar = Object.assign(Object.create(null), {
    graph: nullProtoGraph,
    knowledgeRoot: ROOT_A,
  });
  const ok = diffCegGraphs(nullProtoSidecar, base);
  assert.equal(ok.ok, true);
  assert.equal(ok.semanticRoot.changed, false);
});

test('diffCegGraphs reads graph, knowledgeRoot, and nested getters once and catches throwing getters', () => {
  const base = makeGraph();
  let graphReads = 0;
  let rootReads = 0;
  let authReads = 0;

  const toctouGraph = makeGraph({
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-1'],
        get authority() {
          authReads += 1;
          return authReads === 1 ? 25 : 999;
        },
      },
    ],
  });

  const toctouSidecar = {
    get graph() {
      graphReads += 1;
      return graphReads === 1 ? toctouGraph : null;
    },
    get knowledgeRoot() {
      rootReads += 1;
      return rootReads === 1 ? ROOT_A : ROOT_B;
    },
  };

  const res = diffCegGraphs(base, toctouSidecar);
  assert.equal(res.ok, true);
  assert.equal(graphReads, 1);
  assert.equal(rootReads, 1);
  assert.equal(authReads, 1);
  assert.equal(res.authority.length, 1);
  assert.equal(res.authority[0].after, 25);

  // Mismatched knowledgeRoot on first read fails even if second read would match.
  let badRootReads = 0;
  const mismatchSidecar = {
    graph: base,
    get knowledgeRoot() {
      badRootReads += 1;
      return badRootReads === 1 ? ROOT_B : ROOT_A;
    },
  };
  assert.equal(diffCegGraphs(mismatchSidecar, base).ok, false);
  assert.equal(badRootReads, 1);

  const throwingNodesGraph = makeGraph();
  Object.defineProperty(throwingNodesGraph, 'nodes', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('nodes getter boom');
    },
  });

  for (const throwingSide of [
    {
      get graph() {
        throw new Error('graph getter boom');
      },
    },
    {
      graph: base,
      get knowledgeRoot() {
        throw new Error('root getter boom');
      },
    },
    throwingNodesGraph,
  ]) {
    const failed = diffCegGraphs(throwingSide, base);
    assert.equal(failed.ok, false);
    assert.equal(failed.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  }
});

test('diffCegGraphs rejects -0, sparse/giant/mutating arrays, cycles, deep nesting, DAGs, and non-plain prototype setters', () => {
  const base = makeGraph();

  // -0 authority rejected.
  const negZero = makeGraph({
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-1'],
        authority: -0,
      },
    ],
  });
  assert.equal(diffCegGraphs(negZero, base).ok, false);

  // Sparse and giant sparse arrays rejected promptly without pre-allocation.
  const giantSparse = makeGraph({ nodes: new Array(2 ** 32 - 1) });
  const t0 = Date.now();
  assert.equal(diffCegGraphs(giantSparse, base).ok, false);
  assert.ok(Date.now() - t0 < 2000, 'giant sparse array must fail promptly');

  const sparseReqs = makeGraph({
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-1', ,],
      },
    ],
  });
  assert.equal(diffCegGraphs(sparseReqs, base).ok, false);

  // Length-mutating array fails closed.
  const growingNodes = [{ id: 'n1' }];
  Object.defineProperty(growingNodes, '0', {
    enumerable: true,
    configurable: true,
    get() {
      growingNodes.push({ id: 'n2' });
      return { id: 'n1' };
    },
  });
  assert.equal(
    diffCegGraphs(makeGraph({ nodes: growingNodes }), base).ok,
    false
  );

  // Cyclic graph fails closed.
  const cyclic = makeGraph();
  cyclic.provenance.self = cyclic;
  assert.equal(diffCegGraphs(cyclic, base).ok, false);

  // Deep nesting fails closed.
  let deep = { id: 'leaf' };
  for (let i = 0; i < 64; i += 1) deep = { next: deep };
  assert.equal(diffCegGraphs(deep, base).ok, false);

  // Acyclic DAG fails closed promptly via node budget.
  let dag = { v: 1 };
  for (let i = 0; i < 40; i += 1) dag = { a: dag, b: dag };
  const t1 = Date.now();
  assert.equal(diffCegGraphs(dag, base).ok, false);
  assert.ok(Date.now() - t1 < 2000, 'DAG must fail promptly');

  // Unknown own fields and custom-prototype setters fail closed without mutating Object.prototype.
  const unknownFieldGraph = makeGraph({ diffSnapshotTrap: 'x' });
  assert.equal(diffCegGraphs(unknownFieldGraph, base).ok, false);
  let setterFired = false;
  const customProto = {};
  Object.defineProperty(customProto, 'diffSnapshotTrap', {
    configurable: true,
    set() {
      setterFired = true;
    },
  });
  const protoTrapped = Object.assign(Object.create(customProto), base);
  Object.defineProperty(protoTrapped, 'diffSnapshotTrap', {
    value: 'x',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  assert.equal(diffCegGraphs(protoTrapped, base).ok, false);
  assert.equal(setterFired, false);
  const protoOwnGraph = makeGraph(
    JSON.parse('{"__proto__":{"polluted":true}}')
  );
  assert.equal(diffCegGraphs(protoOwnGraph, base).ok, false);
  assert.equal({}.polluted, undefined);
});
