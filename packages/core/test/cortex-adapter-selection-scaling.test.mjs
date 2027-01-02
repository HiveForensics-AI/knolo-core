import assert from 'node:assert/strict';
import test from 'node:test';
import { performance } from 'node:perf_hooks';
import { validateSelection } from '../dist/cortex/adapter.js';
import { CORTEX_DEFAULT_POLICY } from '../dist/cortex/policy.js';

function makeHits(count) {
  const digest = `sha256:${'a'.repeat(64)}`;
  const hits = [];
  for (let i = 0; i < count; i += 1) {
    hits.push({
      id: `hit-${String(i).padStart(6, '0')}`,
      score: 1 - i / (count + 1),
      excerpt: `excerpt ${i}`,
      sourceDigest: digest,
    });
  }
  return hits;
}

test('validateSelection preserves exact rejection ordering and duplicate handling', () => {
  const hits = makeHits(5);
  const dupHits = [
    hits[0],
    hits[1],
    hits[1],
    hits[2],
    hits[2],
    hits[3],
    hits[4],
  ];
  const result = validateSelection(
    {
      selectedIds: [hits[0].id, hits[4].id],
      rejected: [
        { id: hits[1].id, reason: 'first-reason' },
        { id: hits[1].id, reason: 'second-reason' },
      ],
      reason: 'selected two hits',
    },
    dupHits,
    CORTEX_DEFAULT_POLICY
  );

  assert.deepEqual(
    result.selected.map((hit) => hit.id),
    [hits[0].id, hits[4].id]
  );
  assert.deepEqual(result.rejected, [
    { id: hits[1].id, reason: 'first-reason' },
    { id: hits[1].id, reason: 'second-reason' },
    { id: hits[2].id, reason: 'not-selected' },
    { id: hits[3].id, reason: 'not-selected' },
  ]);
  assert.equal(result.reason, 'selected two hits');

  assert.throws(
    () =>
      validateSelection(
        {
          selectedIds: [],
          rejected: [{ id: 'unknown-hit', reason: 'missing' }],
          reason: 'bad',
        },
        hits,
        CORTEX_DEFAULT_POLICY
      ),
    /Model rejected an id that was not retrieved/
  );
});

test('validateSelection stays fast when marking thousands of unselected hits as rejected', () => {
  const count = 12000;
  const hits = makeHits(count);
  const output = {
    selectedIds: [hits[0].id, hits[1].id, hits[2].id],
    rejected: hits
      .slice(3, 503)
      .map((hit) => ({ id: hit.id, reason: 'low-relevance' })),
    reason: 'picked top 3',
  };

  const start = performance.now();
  const result = validateSelection(output, hits, CORTEX_DEFAULT_POLICY);
  const elapsedMs = performance.now() - start;

  assert.equal(result.selected.length, 3);
  assert.equal(result.rejected.length, count - 3);
  assert.equal(result.rejected[0].id, hits[3].id);
  assert.equal(result.rejected[0].reason, 'low-relevance');
  assert.equal(result.rejected[500].id, hits[503].id);
  assert.equal(result.rejected[500].reason, 'not-selected');
  assert.equal(
    result.rejected[result.rejected.length - 1].id,
    hits[count - 1].id
  );
  assert.ok(
    elapsedMs < 1500,
    `expected validateSelection for ${count} hits to complete under 1500ms, got ${elapsedMs.toFixed(1)}ms`
  );
});
