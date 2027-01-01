import assert from 'node:assert/strict';
import test from 'node:test';
import { createCortex, linkMemories, remember } from '../dist/index.js';
import { memoryToClaimOps } from '../dist/memory/graph_adapter.js';

test('memoryToClaimOps skips blank/punctuation-only link targets and rejects blank memory ids or NaN timestamps', () => {
  const c0 = createCortex();
  const r1 = remember(c0, {
    kind: 'fact',
    text: 'Production deploy uses blue-green rollout.',
    labels: ['deploy'],
    ts: 10,
    actor: 'alice',
  });
  const r2 = linkMemories(r1.cortex, r1.memory.id, '', 'references', {
    ts: 11,
    actor: 'alice',
  });
  const r3 = linkMemories(r2.cortex, r1.memory.id, '___', 'supports', {
    ts: 12,
    actor: 'alice',
  });

  // Blank or punctuation-only link targets must not create a phantom "memory" node or edges.
  const ops = memoryToClaimOps(r3.cortex.memories[0]);
  assert.equal(
    ops.some((op) => op.op === 'upsert_node' && op.label === 'memory'),
    false
  );
  assert.equal(
    ops.some((op) => op.op === 'add_edge' && (op.p === 'references' || op.p === 'supports')),
    false
  );

  // Blank/punctuation-only memory.id must fail closed instead of emitting a phantom "memory" node.
  assert.throws(
    () => memoryToClaimOps({ ...r1.memory, id: '   ' }),
    /Memory id/i
  );
  assert.throws(
    () => memoryToClaimOps({ ...r1.memory, id: '!!!' }),
    /Memory id/i
  );

  // Non-finite link.ts must fail closed instead of corrupting deterministic sort order.
  assert.throws(
    () =>
      memoryToClaimOps({
        ...r1.memory,
        links: [
          {
            id: 'lnk-1',
            to: 'mem_target',
            relation: 'supports',
            ts: Number.NaN,
            actor: 'alice',
          },
        ],
      }),
    /timestamp/i
  );

  // Null input must not crash with raw TypeError.
  assert.throws(
    () => memoryToClaimOps(null),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );
});
