import assert from 'node:assert/strict';
import test from 'node:test';
import { consolidateMemories } from '../dist/index.js';
import { matchesMemoryLabels } from '../dist/memory/label.js';

function makeMemories(count) {
  const memories = [];
  for (let i = 0; i < count; i += 1) {
    memories.push({
      id: `mem-${String(count - i).padStart(6, '0')}`,
      kind: `Kind_${i % 60}`,
      namespace: `Org-${i % 10}.Dept-${i % 100}.Team-${i % 20}`,
      labels: [
        `Domain-${i % 200}/Topic-${i % 50}`,
        `Region_${i % 180}:Sub-${i % 30}`,
        `Tag-${i % 250}`,
      ],
      text: `Memory body ${i}`,
      ts: 1_700_000_000_000 + (i % 500) * 1000,
      importance: 0.6,
      confidence: 0.8,
    });
  }
  return memories;
}

test('consolidateMemories matches hierarchical label/namespace prefixes and preserves strict label array validation', () => {
  const memories = [
    {
      id: 'm1',
      kind: 'Decision',
      namespace: 'Acme.Eng.Backend',
      labels: ['Project/Alpha/Auth', 'Owner:Team-A'],
      text: 'auth decision',
      ts: 100,
    },
    {
      id: 'm2',
      kind: 'Decision',
      namespace: 'Acme.Eng2.Backend',
      labels: ['Project/Alpha2/Auth'],
      text: 'prefix boundary must require dot separator',
      ts: 200,
    },
    {
      id: 'm3',
      kind: 'Note',
      namespace: 'Acme.Eng',
      labels: ['Caf\u00e9/R\u00e9sum\u00e9'],
      text: 'diacritics normalized',
      ts: 300,
    },
  ];

  const filtered = consolidateMemories(memories, {
    kind: ['decision', 'NOTE'],
    namespace: ['acme.eng'],
    labels: ['project/alpha', 'cafe'],
    now: 500,
  });
  assert.deepEqual(
    filtered.map((doc) => doc.id),
    ['m1', 'm3']
  );

  // Confirm exact equivalence with matchesMemoryLabels on prefix boundaries.
  for (const mem of memories) {
    const expected = matchesMemoryLabels(mem.labels, ['project/alpha', 'cafe']);
    const actual =
      consolidateMemories([mem], {
        labels: ['project/alpha', 'cafe'],
        now: 500,
      }).length === 1;
    assert.equal(actual, expected);
  }

  // Malformed element AFTER a matching first label must still throw.
  const badAfterMatch = [
    {
      id: 'bad-1',
      kind: 'Decision',
      namespace: 'Acme.Eng',
      labels: ['project/alpha', 42],
      text: 'invalid second label',
      ts: 100,
    },
  ];
  assert.throws(
    () =>
      consolidateMemories(badAfterMatch, {
        labels: ['project/alpha'],
        now: 500,
      }),
    /Memory labels must be strings\./
  );

  // Sparse label array after a matching element must still throw.
  const sparseLabels = ['project/alpha'];
  sparseLabels.length = 2;
  assert.throws(
    () =>
      consolidateMemories(
        [
          {
            id: 'bad-2',
            kind: 'Decision',
            namespace: 'Acme.Eng',
            labels: sparseLabels,
            text: 'sparse labels',
            ts: 100,
          },
        ],
        { labels: ['project/alpha'], now: 500 }
      ),
    /Memory labels must not contain sparse holes\./
  );
});

test('consolidateMemories scales linearly across thousands of memories and large filter sets', () => {
  const memories = makeMemories(4000);
  const labelFilters = Array.from(
    { length: 150 },
    (_, i) => `Domain-${i + 50}/Topic-${i % 50}`
  );
  const nsFilters = Array.from(
    { length: 80 },
    (_, i) => `Org-${i % 10}.Dept-${i}`
  );
  const kindFilters = Array.from({ length: 40 }, (_, i) => `Kind_${i}`);

  const start = performance.now();
  const docs = consolidateMemories(memories, {
    labels: labelFilters,
    namespace: nsFilters,
    kind: kindFilters,
    now: 1_700_001_000_000,
  });
  const elapsedMs = performance.now() - start;

  assert.equal(docs.length, 1470);
  assert.ok(
    elapsedMs < 1500,
    `expected filtered consolidation to finish quickly, took ${elapsedMs.toFixed(1)}ms`
  );
});

test('consolidateMemories fails closed with domain error on revoked Proxy memory.labels', () => {
  const { proxy: revokedLabels, revoke } = Proxy.revocable(
    ['project/alpha'],
    {}
  );
  revoke();
  assert.throws(
    () =>
      consolidateMemories(
        [
          {
            id: 'revoked-1',
            kind: 'Decision',
            namespace: 'Acme.Eng',
            labels: revokedLabels,
            text: 'revoked proxy labels',
            ts: 100,
          },
        ],
        { labels: ['project/alpha'], now: 500 }
      ),
    /Memory labels must be a string or an array of strings\./
  );
});
