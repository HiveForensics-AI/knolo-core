import assert from 'node:assert/strict';
import test from 'node:test';
import { performance } from 'node:perf_hooks';
import { matchesMemoryLabels, validateMemoryLabels } from '../dist/index.js';

function referenceMatchesMemoryLabels(memoryLabels, requestedLabels) {
  const filters = validateMemoryLabels(requestedLabels);
  if (filters.length === 0) return true;
  const labels = validateMemoryLabels(memoryLabels);
  if (labels.length === 0) return false;
  return filters.some((filter) =>
    labels.some((label) => label === filter || label.startsWith(`${filter}.`))
  );
}

test('matchesMemoryLabels matches exact and hierarchical prefixes identically to reference', () => {
  const labelCases = [
    undefined,
    null,
    '',
    'work',
    'work.ops',
    'work.ops.deploy.prod',
    'workshop.alpha',
    ['Alpha/Beta', 'Caf\u00e9/R\u00e9sum\u00e9/Notes', 'a.b.c.d.e'],
    ['team.engineering', 'team.ops.oncall', 'team.ops'],
    ['  ...  ', 'Solo_Tag-1'],
  ];
  const filterCases = [
    undefined,
    null,
    '',
    'work',
    'work.ops',
    'work.op',
    'workshop',
    'cafe',
    'cafe.resume',
    'cafe.res',
    ['missing', 'a.b.c'],
    ['a.b.c.d.e.f'],
    ['team.eng'],
    ['team.ops'],
    ['solo_tag-1'],
    ['Alpha', 'beta'],
  ];

  for (const labels of labelCases) {
    for (const filters of filterCases) {
      assert.equal(
        matchesMemoryLabels(labels, filters),
        referenceMatchesMemoryLabels(labels, filters),
        `mismatch for labels=${JSON.stringify(labels)} filters=${JSON.stringify(filters)}`
      );
    }
  }
});

test('matchesMemoryLabels stays fast on large disjoint label and filter sets', () => {
  const count = 4000;
  const labels = [];
  const filtersMiss = [];
  for (let i = 0; i < count; i += 1) {
    labels.push(
      `workspace.service.region${i % 10}.team${i % 50}.item-${i}.leaf`
    );
    filtersMiss.push(
      `workspace.service.region${i % 10}.team${i % 50}.other-${i}`
    );
  }
  const filtersHit = [
    ...filtersMiss.slice(0, count - 1),
    `workspace.service.region${(count - 1) % 10}.team${(count - 1) % 50}.item-${count - 1}`,
  ];

  const start = performance.now();
  const miss = matchesMemoryLabels(labels, filtersMiss);
  const hit = matchesMemoryLabels(labels, filtersHit);
  const elapsedMs = performance.now() - start;

  assert.equal(miss, false);
  assert.equal(hit, true);
  assert.ok(
    elapsedMs < 1500,
    `expected large matchesMemoryLabels lookup to complete under 1500ms, got ${elapsedMs.toFixed(1)}ms`
  );
});
