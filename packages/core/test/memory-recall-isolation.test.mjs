import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMemoryLog,
  consolidateMemories,
  createCortex,
  linkMemories,
  memoryToClaimOps,
  recall,
  remember,
} from '../dist/index.js';

function deploymentNotes() {
  const first = remember(createCortex({ actor: 'team', now: () => 42 }), {
    kind: 'note',
    text: 'Deployment approval',
    labels: ['operations.release', 'internal'],
  });
  const second = remember(first.cortex, {
    kind: 'note',
    text: 'Rollback checklist',
  });
  return linkMemories(
    second.cortex,
    first.memory.id,
    second.memory.id,
    'requires',
    { confidence: 0.9 }
  ).cortex;
}

test('redacting a recall hit does not change filtered recall or consolidation', () => {
  const cortex = deploymentNotes();
  const filter = { labels: 'operations' };
  const docs = consolidateMemories(cortex, filter);
  assert.equal(docs.length, 1);
  const [hit] = recall(cortex, 'deployment', filter);
  const original = structuredClone(hit);
  hit.labels.length = 0;
  hit.links.pop();

  assert.deepEqual(recall(cortex, 'deployment', filter), [original]);
  assert.deepEqual(consolidateMemories(cortex, filter), docs);
  assert.deepEqual(cortex.memories, applyMemoryLog(cortex.log));
});

test('link edits cannot rewrite graph export or leak across recall results', () => {
  const cortex = deploymentNotes();
  const [first] = recall(cortex.memories, 'deployment');
  const [second] = recall(cortex.memories, 'deployment');
  const graph = memoryToClaimOps(first);
  first.links[0].relation = 'supersedes';
  first.links[0].confidence = 0.1;

  assert.deepEqual(
    memoryToClaimOps(cortex.memories.find((m) => m.id === first.id)),
    graph
  );
  assert.equal(second.links[0].confidence, 0.9);
  assert.deepEqual(cortex.memories, applyMemoryLog(cortex.log));
});

test('editing source labels and links after recall leaves the returned snapshot intact', () => {
  const memories = deploymentNotes().memories;
  const hits = recall(memories, 'deployment rollback');
  const snapshot = structuredClone(hits);
  assert.equal(hits.length, 2);
  for (const memory of memories) {
    memory.labels.push('archived');
    for (const link of memory.links) link.to = 'redacted';
    memory.links.length = 0;
  }
  assert.deepEqual(hits, snapshot);
});

test('recall does not throw when a memory carries a revoked Proxy in links', () => {
  const { proxy: revokedLinks, revoke } = Proxy.revocable([], {});
  revoke();
  const base = deploymentNotes().memories.find((m) =>
    m.text.includes('Deployment')
  );
  const raw = { ...base, links: revokedLinks };
  const hits = recall([raw], 'deployment');
  assert.equal(hits.length, 1);
  assert.deepEqual(hits[0].labels, base.labels);
});

