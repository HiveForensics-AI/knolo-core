import assert from 'node:assert/strict';
import test from 'node:test';
import { computeEdgeId, computeNodeId } from '../dist/graph/claim_graph.js';
import { applyClaimGraphLog } from '../dist/graph/log.js';
import { memoryToClaimOps } from '../dist/memory/graph_adapter.js';

function makeMemory(overrides = {}) {
  return {
    version: 1,
    id: 'mem_1',
    kind: 'fact',
    text: 'Service uses blue-green deploys.',
    labels: [],
    ts: 20,
    actor: 'alice',
    links: [],
    ...overrides,
  };
}

test('memoryToClaimOps keeps LWW-latest (ts, actor) when a link is re-asserted so it survives intermediate tombstones', () => {
  const memory = makeMemory({
    links: [
      {
        version: 1,
        id: 'lnk_old',
        from: 'mem_1',
        to: 'mem_2',
        relation: 'supports',
        ts: 10,
        actor: 'alice',
      },
      {
        version: 1,
        id: 'lnk_new',
        from: 'mem_1',
        to: 'mem_2',
        relation: 'supports',
        ts: 30,
        actor: 'bob',
      },
    ],
  });

  const ops = memoryToClaimOps(memory);
  const targetId = computeNodeId('memory mem 2');
  const fromId = computeNodeId('memory mem 1');
  const edgeId = computeEdgeId(fromId, 'supports', targetId);

  const targetNodeOp = ops.find(
    (op) => op.op === 'upsert_node' && op.id === targetId
  );
  const edgeOp = ops.find(
    (op) =>
      op.op === 'add_edge' &&
      op.from === fromId &&
      op.p === 'supports' &&
      op.to === targetId
  );

  assert.ok(targetNodeOp);
  assert.equal(targetNodeOp.ts, 30);
  assert.equal(targetNodeOp.actor, 'bob');

  assert.ok(edgeOp);
  assert.equal(edgeOp.ts, 30);
  assert.equal(edgeOp.actor, 'bob');

  // Re-asserted link at ts: 30 must survive an intermediate tombstone at ts: 20.
  const graph = applyClaimGraphLog(
    { version: 1, nodes: [], edges: [] },
    {
      version: 1,
      ops: [
        ...ops,
        { op: 'tombstone_edge', edgeId, ts: 20, actor: 'carol' },
      ],
    }
  );
  assert.equal(graph.edges.length, 1);
  assert.equal(graph.edges[0].id, edgeId);
  assert.equal(graph.edges[0].ts, 30);
  assert.equal(graph.edges[0].actor, 'bob');
});

test('memoryToClaimOps tie-breaks equal timestamps by UTF-16 code-unit actor order regardless of input order', () => {
  const linkLower = {
    version: 1,
    id: 'lnk_1',
    from: 'mem_1',
    to: 'mem_2',
    relation: 'supports',
    ts: 25,
    actor: 'Zoe',
  };
  const linkHigher = {
    version: 1,
    id: 'lnk_2',
    from: 'mem_1',
    to: 'mem_2',
    relation: 'supports',
    ts: 25,
    actor: 'zoe',
  };

  const opsA = memoryToClaimOps(makeMemory({ links: [linkLower, linkHigher] }));
  const opsB = memoryToClaimOps(makeMemory({ links: [linkHigher, linkLower] }));
  assert.deepEqual(opsA, opsB);

  const edgeOp = opsA.find((op) => op.op === 'add_edge');
  const targetId = computeNodeId('memory mem 2');
  const targetNodeOp = opsA.find(
    (op) => op.op === 'upsert_node' && op.id === targetId
  );
  assert.equal(edgeOp.ts, 25);
  assert.equal(edgeOp.actor, 'zoe');
  assert.equal(targetNodeOp.ts, 25);
  assert.equal(targetNodeOp.actor, 'zoe');
});

test('memoryToClaimOps does not regress memory node timestamp on older self-link and advances on newer self-link', () => {
  const memId = computeNodeId('memory mem 1');

  const opsOlder = memoryToClaimOps(
    makeMemory({
      ts: 20,
      actor: 'alice',
      links: [
        {
          version: 1,
          id: 'lnk_self_old',
          from: 'mem_1',
          to: 'mem_1',
          relation: 'references',
          ts: 5,
          actor: 'bob',
        },
      ],
    })
  );
  const nodeOlder = opsOlder.find(
    (op) => op.op === 'upsert_node' && op.id === memId
  );
  assert.equal(nodeOlder.ts, 20);
  assert.equal(nodeOlder.actor, 'alice');

  const opsNewer = memoryToClaimOps(
    makeMemory({
      ts: 20,
      actor: 'alice',
      links: [
        {
          version: 1,
          id: 'lnk_self_new',
          from: 'mem_1',
          to: 'mem_1',
          relation: 'references',
          ts: 35,
          actor: 'bob',
        },
      ],
    })
  );
  const nodeNewer = opsNewer.find(
    (op) => op.op === 'upsert_node' && op.id === memId
  );
  assert.equal(nodeNewer.ts, 35);
  assert.equal(nodeNewer.actor, 'bob');
});
