import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryToClaimOps } from '../dist/memory/graph_adapter.js';

function makeMemory(overrides = {}) {
  return {
    version: 1,
    id: 'mem_1',
    kind: 'note',
    text: 'Check invariants',
    labels: [],
    ts: 10,
    actor: 'alice',
    links: [],
    ...overrides,
  };
}

test('memoryToClaimOps rejects inherited fields, non-plain objects, sparse links, -0 timestamps, and blank actors', () => {
  assert.throws(
    () => memoryToClaimOps(Object.create(makeMemory())),
    /plain object/i
  );
  assert.throws(() => memoryToClaimOps(makeMemory({ ts: -0 })), /timestamp/i);
  assert.throws(() => memoryToClaimOps(makeMemory({ actor: '   ' })), /actor/i);

  const sparseLinks = new Array(1);
  assert.throws(
    () => memoryToClaimOps(makeMemory({ links: sparseLinks })),
    /sparse/i
  );

  const inheritedLink = Object.create({
    id: 'lnk_1',
    to: 'mem_2',
    relation: 'supports',
    ts: 12,
    actor: 'alice',
  });
  assert.throws(
    () => memoryToClaimOps(makeMemory({ links: [inheritedLink] })),
    /plain object/i
  );
  assert.throws(
    () =>
      memoryToClaimOps(
        makeMemory({
          links: [
            {
              id: 'lnk_1',
              to: 'mem_2',
              relation: 'supports',
              ts: -0,
              actor: 'alice',
            },
          ],
        })
      ),
    /timestamp/i
  );
  assert.throws(
    () =>
      memoryToClaimOps(
        makeMemory({
          links: [
            {
              id: 'lnk_1',
              to: 'mem_2',
              relation: 'supports',
              ts: 12,
              actor: '  ',
            },
          ],
        })
      ),
    /actor/i
  );
});

test('memoryToClaimOps orders links deterministically by UTF-16 code units', () => {
  const ops = memoryToClaimOps(
    makeMemory({
      links: [
        { id: 'l1', to: 'mem_a', relation: 'supports', ts: 10, actor: 'zoe' },
        { id: 'l2', to: 'mem_B', relation: 'supports', ts: 10, actor: 'Zoe' },
      ],
    })
  );
  const edgeActors = ops
    .filter((op) => op.op === 'add_edge')
    .map((op) => op.actor);
  assert.deepEqual(edgeActors, ['Zoe', 'zoe']);
});
