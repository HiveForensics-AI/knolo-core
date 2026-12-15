import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCortex,
  linkMemories,
  memoryToClaimOps,
  remember,
} from '../dist/index.js';

function linkedMemory(first, second) {
  const source = remember(createCortex({ now: () => 1 }), {
    kind: 'note',
    text: 'source',
  });
  const target = remember(source.cortex, { kind: 'note', text: 'target' });
  let cortex = target.cortex;
  for (const provenance of [first, second]) {
    cortex = linkMemories(
      cortex,
      source.memory.id,
      target.memory.id,
      'related',
      provenance
    ).cortex;
  }
  return cortex.memories.find((memory) => memory.id === source.memory.id);
}

test('equal-time links attribute the target and edge to the first actor in code-unit order', () => {
  // Swedish and English collation disagree on the order of Z and Å.
  const memory = linkedMemory({ actor: 'Åsa', ts: 2 }, { actor: 'Zoe', ts: 2 });
  assert.equal(memory.links.length, 2);
  const ops = memoryToClaimOps(memory);
  assert.deepEqual(
    memoryToClaimOps({ ...memory, links: [...memory.links].reverse() }),
    ops
  );
  const edges = ops.filter((op) => op.op === 'add_edge');
  assert.equal(edges.length, 1);
  const target = ops.find(
    (op) => op.op === 'upsert_node' && op.id === edges[0].to
  );
  assert.deepEqual([target.actor, edges[0].actor], ['Zoe', 'Zoe']);
});

test('earlier link provenance still wins over actor order', () => {
  const memory = linkedMemory({ actor: 'Zoe', ts: 3 }, { actor: 'Åsa', ts: 2 });
  const edge = memoryToClaimOps(memory).find((op) => op.op === 'add_edge');
  assert.deepEqual([edge.ts, edge.actor], [2, 'Åsa']);
});
