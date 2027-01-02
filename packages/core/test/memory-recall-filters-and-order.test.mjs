import assert from 'node:assert/strict';
import test from 'node:test';
import {
  consolidateMemories,
  createCortex,
  matchesMemoryLabels,
  recall,
  remember,
} from '../dist/index.js';

function makeCortexWithMemories() {
  const c0 = createCortex({ actor: 'alice', now: () => 100 });
  const r1 = remember(c0, {
    kind: 'note',
    text: 'Alpha deployment checklist',
    labels: ['ops'],
    namespace: 'team.alpha',
    source: 'runbook',
    importance: 0.2,
    confidence: 0.2,
    ts: 100,
  });
  return remember(r1.cortex, {
    kind: 'note',
    text: 'Beta incident timeline',
    labels: ['ops'],
    namespace: 'team.beta',
    source: 'report',
    importance: 0.9,
    confidence: 0.9,
    ts: 200,
  }).cortex;
}

test('recall rejects NaN/non-finite numeric filters, sparse/non-string filter lists, and non-plain options', () => {
  const cortex = makeCortexWithMemories();

  for (const field of ['since', 'until', 'minImportance', 'minConfidence']) {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, '100', null]) {
      assert.throws(
        () => recall(cortex, 'alpha', { [field]: bad }),
        /finite number/i
      );
    }
  }

  const sparse = new Array(1);
  for (const field of ['kind', 'namespace', 'source']) {
    assert.throws(() => recall(cortex, '', { [field]: null }));
    assert.throws(() => recall(cortex, '', { [field]: [123] }));
    assert.throws(() => recall(cortex, '', { [field]: sparse }));
  }

  assert.throws(
    () => recall(cortex, 'alpha', Object.create({ minImportance: 0.99 })),
    TypeError
  );
  assert.throws(
    () => recall(Object.create({ memories: cortex.memories }), 'alpha'),
    TypeError
  );
});

test('a filter whose names have no letter or digit matches no memory', () => {
  const cortex = makeCortexWithMemories();
  const both = ['Alpha deployment checklist', 'Beta incident timeline'];
  const found = (filter) =>
    recall(cortex, 'alpha beta', filter)
      .map((hit) => hit.text)
      .sort();
  const consolidated = (filter) =>
    consolidateMemories(cortex, filter).map((doc) => doc.text);

  for (const field of ['kind', 'labels', 'namespace', 'source']) {
    for (const names of ['🏠', ['🏠', '⭐'], ['', '***']]) {
      assert.deepEqual(found({ [field]: names }), [], field);
      if (field === 'source') continue; // consolidateMemories() has no source
      assert.deepEqual(consolidated({ [field]: names }), [], field);
    }
    // A blank name is still no filter.
    for (const names of ['', '   ', [], ['']]) {
      assert.deepEqual(found({ [field]: names }), both, field);
      assert.deepEqual(consolidated({ [field]: names }), both, field);
    }
  }

  // The other names of the filter still count.
  assert.deepEqual(found({ namespace: ['🏠', 'team.beta'] }), [both[1]]);
  assert.deepEqual(consolidated({ namespace: ['🏠', 'team.beta'] }), [both[1]]);
  assert.deepEqual(found({ labels: ['⭐', 'ops'] }), both);

  assert.equal(matchesMemoryLabels(['ops'], '⭐'), false);
  assert.equal(matchesMemoryLabels(['ops'], ['⭐', 'ops']), true);
  assert.equal(matchesMemoryLabels(['ops'], []), true);
});

test('recall returns empty results when only blank or empty filters are supplied', () => {
  const cortex = makeCortexWithMemories();
  assert.deepEqual(recall(cortex, '', { kind: [] }), []);
  assert.deepEqual(recall(cortex, '', { namespace: '   ' }), []);
  assert.deepEqual(recall(cortex, '', { source: '!!!' }), []);
  assert.deepEqual(recall(cortex, '', { labels: [] }), []);
});

test('recall orders tie-break IDs by UTF-16 code units rather than host locale', () => {
  const memories = [
    {
      version: 1,
      id: 'mem_a',
      kind: 'note',
      text: 'same score',
      labels: [],
      ts: 10,
      actor: 'alice',
      links: [],
    },
    {
      version: 1,
      id: 'mem_B',
      kind: 'note',
      text: 'same score',
      labels: [],
      ts: 10,
      actor: 'alice',
      links: [],
    },
  ];
  const hits = recall(memories, 'same');
  assert.deepEqual(
    hits.map((hit) => hit.id),
    ['mem_B', 'mem_a']
  );
});
