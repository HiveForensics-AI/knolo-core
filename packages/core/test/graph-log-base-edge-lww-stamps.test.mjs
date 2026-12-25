import assert from 'node:assert/strict';
import test from 'node:test';
import { computeEdgeId, computeNodeId } from '../dist/graph/claim_graph.js';
import { applyClaimGraphLog, mergeClaimGraphLogs } from '../dist/graph/log.js';

function makeBaseEdge(overrides = {}) {
  const from = computeNodeId('alice');
  const to = computeNodeId('bob');
  const p = 'knows';
  const evidence = [1];
  return {
    id: computeEdgeId(from, p, to, evidence),
    from,
    p,
    to,
    evidence,
    actor: 'bob',
    ts: 100,
    ...overrides,
  };
}

function makeBaseGraph(edge) {
  return {
    version: 1,
    nodes: [
      { id: edge.from, label: 'alice' },
      { id: edge.to, label: 'bob' },
    ],
    edges: [edge],
  };
}

test('applyClaimGraphLog seeds base edge LWW stamps so stale tombstones do not delete newer base edges', () => {
  const edge = makeBaseEdge({ ts: 100, actor: 'bob' });
  const baseGraph = makeBaseGraph(edge);

  // Stale tombstone (ts: 50 < 100) must NOT delete base edge.
  const afterStale = applyClaimGraphLog(baseGraph, {
    version: 1,
    ops: [{ op: 'tombstone_edge', edgeId: edge.id, ts: 50, actor: 'carol' }],
  });
  assert.equal(afterStale.edges.length, 1);
  assert.equal(afterStale.edges[0].id, edge.id);
  assert.equal(afterStale.edges[0].ts, 100);
  assert.equal(afterStale.edges[0].actor, 'bob');

  // Equal ts with lower or equal actor must NOT delete base edge (add wins ties).
  const afterTied = applyClaimGraphLog(baseGraph, {
    version: 1,
    ops: [
      { op: 'tombstone_edge', edgeId: edge.id, ts: 100, actor: 'alice' },
      { op: 'tombstone_edge', edgeId: edge.id, ts: 100, actor: 'bob' },
    ],
  });
  assert.equal(afterTied.edges.length, 1);

  // Newer tombstone (ts: 150 > 100) MUST delete base edge.
  const afterNewer = applyClaimGraphLog(baseGraph, {
    version: 1,
    ops: [{ op: 'tombstone_edge', edgeId: edge.id, ts: 150, actor: 'alice' }],
  });
  assert.equal(afterNewer.edges.length, 0);

  // Equal ts with strictly greater actor MUST delete base edge.
  const afterHigherActor = applyClaimGraphLog(baseGraph, {
    version: 1,
    ops: [{ op: 'tombstone_edge', edgeId: edge.id, ts: 100, actor: 'carol' }],
  });
  assert.equal(afterHigherActor.edges.length, 0);
});

test('applyClaimGraphLog does not regress base edge (ts, actor) on stale add_edge and advances on newer add_edge', () => {
  const edge = makeBaseEdge({ ts: 100, actor: 'bob' });
  const baseGraph = makeBaseGraph(edge);

  const afterStaleAdd = applyClaimGraphLog(baseGraph, {
    version: 1,
    ops: [
      {
        op: 'add_edge',
        from: edge.from,
        p: edge.p,
        to: edge.to,
        evidence: edge.evidence,
        ts: 50,
        actor: 'alice',
      },
    ],
  });
  assert.equal(afterStaleAdd.edges.length, 1);
  assert.equal(afterStaleAdd.edges[0].ts, 100);
  assert.equal(afterStaleAdd.edges[0].actor, 'bob');

  const afterNewerAdd = applyClaimGraphLog(baseGraph, {
    version: 1,
    ops: [
      {
        op: 'add_edge',
        from: edge.from,
        p: edge.p,
        to: edge.to,
        evidence: edge.evidence,
        ts: 150,
        actor: 'carol',
      },
    ],
  });
  assert.equal(afterNewerAdd.edges.length, 1);
  assert.equal(afterNewerAdd.edges[0].ts, 150);
  assert.equal(afterNewerAdd.edges[0].actor, 'carol');
});

test('applyClaimGraphLog satisfies CRDT associativity apply(apply(G, A), B) === apply(G, merge(A, B))', () => {
  const from = computeNodeId('alice');
  const to = computeNodeId('bob');
  const p = 'knows';
  const evidence = [2];
  const edgeId = computeEdgeId(from, p, to, evidence);
  const emptyGraph = { version: 1, nodes: [], edges: [] };

  const logA = {
    version: 1,
    ops: [
      { op: 'upsert_node', id: from, label: 'alice', ts: 10, actor: 'alice' },
      { op: 'upsert_node', id: to, label: 'bob', ts: 10, actor: 'alice' },
      { op: 'add_edge', from, p, to, evidence, ts: 100, actor: 'bob' },
    ],
  };

  // Case 1: B has stale add_edge and stale tombstone_edge.
  const logBStale = {
    version: 1,
    ops: [
      { op: 'add_edge', from, p, to, evidence, ts: 40, actor: 'alice' },
      { op: 'tombstone_edge', edgeId, ts: 75, actor: 'carol' },
    ],
  };
  const sequentialStale = applyClaimGraphLog(
    applyClaimGraphLog(emptyGraph, logA),
    logBStale
  );
  const mergedStale = applyClaimGraphLog(
    emptyGraph,
    mergeClaimGraphLogs(logA, logBStale)
  );
  assert.deepEqual(sequentialStale, mergedStale);
  assert.equal(sequentialStale.edges.length, 1);
  assert.equal(sequentialStale.edges[0].ts, 100);
  assert.equal(sequentialStale.edges[0].actor, 'bob');

  // Case 2: B has newer tombstone_edge.
  const logBDelete = {
    version: 1,
    ops: [{ op: 'tombstone_edge', edgeId, ts: 150, actor: 'carol' }],
  };
  const sequentialDelete = applyClaimGraphLog(
    applyClaimGraphLog(emptyGraph, logA),
    logBDelete
  );
  const mergedDelete = applyClaimGraphLog(
    emptyGraph,
    mergeClaimGraphLogs(logA, logBDelete)
  );
  assert.deepEqual(sequentialDelete, mergedDelete);
  assert.equal(sequentialDelete.edges.length, 0);
});

test('applyClaimGraphLog still deletes unstamped base edges (ts: undefined) on finite tombstones', () => {
  const unstamped = makeBaseEdge();
  delete unstamped.ts;
  delete unstamped.actor;
  const baseGraph = makeBaseGraph(unstamped);

  const afterPositiveTomb = applyClaimGraphLog(baseGraph, {
    version: 1,
    ops: [{ op: 'tombstone_edge', edgeId: unstamped.id, ts: 1, actor: 'alice' }],
  });
  assert.equal(afterPositiveTomb.edges.length, 0);

  const afterNegativeTomb = applyClaimGraphLog(baseGraph, {
    version: 1,
    ops: [{ op: 'tombstone_edge', edgeId: unstamped.id, ts: -10, actor: 'alice' }],
  });
  assert.equal(afterNegativeTomb.edges.length, 0);
});
