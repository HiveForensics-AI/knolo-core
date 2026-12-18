import assert from 'node:assert/strict';
import test from 'node:test';
import { createCortex, labelMemory, remember } from '../dist/index.js';

test('labelMemory returns the post-write engram with newly added labels', () => {
  const cortex = createCortex({ actor: 'alice', now: () => 100 });
  const added = remember(cortex, {
    kind: 'note',
    text: 'Alpha release checklist',
    labels: ['a'],
  });
  const labeled = labelMemory(added.cortex, added.memory.id, ['b', 'c']);

  assert.ok(labeled.memory);
  assert.deepEqual(labeled.memory.labels, ['a', 'b', 'c']);
  assert.deepEqual(
    labeled.memory,
    labeled.cortex.memories.find((m) => m.id === added.memory.id)
  );

  const missing = labelMemory(labeled.cortex, 'nonexistent-id', ['x']);
  assert.equal(missing.memory, undefined);
});
