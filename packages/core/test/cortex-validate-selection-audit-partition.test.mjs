import assert from 'node:assert/strict';
import test from 'node:test';
import { validateSelection } from '../dist/cortex/adapter.js';
import { resolveCortexPolicy } from '../dist/cortex/policy.js';

function makeHits(ids) {
  return ids.map((id, index) => ({
    id,
    score: 10 - index,
    excerpt: `Excerpt for ${id}`,
    sourceDigest: `sha256-${id}`,
  }));
}

function assertStrictPartition(hits, result) {
  const hitIds = hits.map((h) => h.id);
  const selectedIds = result.selected.map((h) => h.id);
  const rejectedIds = result.rejected.map((r) => r.id);

  assert.equal(new Set(selectedIds).size, selectedIds.length, 'selected must not contain duplicates');
  assert.equal(new Set(rejectedIds).size, rejectedIds.length, 'rejected must not contain duplicates');

  for (const id of selectedIds) {
    assert.equal(
      rejectedIds.includes(id),
      false,
      `selected id ${id} must not also appear in rejected`
    );
  }

  assert.deepEqual(
    [...selectedIds, ...rejectedIds].sort(),
    [...hitIds].sort(),
    'selected and rejected must strictly partition all hits'
  );
}

test('validateSelection records truncated over-cap hits in rejected with reason over-cap', () => {
  const hits = makeHits(['h1', 'h2', 'h3', 'h4']);
  const policy = resolveCortexPolicy({ maxEvidenceInAnswer: 2 });

  const result = validateSelection(
    {
      selectedIds: ['h1', 'h2', 'h3'],
      reason: 'top-three',
    },
    hits,
    policy
  );

  assert.deepEqual(
    result.selected.map((h) => h.id),
    ['h1', 'h2']
  );
  assert.deepEqual(result.rejected, [
    { id: 'h3', reason: 'over-cap' },
    { id: 'h4', reason: 'not-selected' },
  ]);
  assertStrictPartition(hits, result);
});

test('validateSelection deduplicates rejected entries and removes entries overlapping selected', () => {
  const hits = makeHits(['h1', 'h2', 'h3', 'h4']);
  const policy = resolveCortexPolicy({ maxEvidenceInAnswer: 2 });

  const result = validateSelection(
    {
      selectedIds: ['h1', 'h2', 'h3'],
      rejected: [
        { id: 'h1', reason: 'conflicting-reject' },
        { id: 'h4', reason: 'off-topic' },
        { id: 'h4', reason: 'duplicate-reason' },
      ],
      reason: 'model-choice',
    },
    hits,
    policy
  );

  assert.deepEqual(
    result.selected.map((h) => h.id),
    ['h1', 'h2']
  );
  assert.deepEqual(result.rejected, [
    { id: 'h4', reason: 'off-topic' },
    { id: 'h3', reason: 'over-cap' },
  ]);
  assertStrictPartition(hits, result);
});
