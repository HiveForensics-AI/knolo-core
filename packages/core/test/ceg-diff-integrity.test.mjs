import assert from 'node:assert/strict';
import test from 'node:test';
import { diffCegGraphs } from '../dist/experimental/kar/authoring/diff.js';

const ROOT_A = `sha256-${'a'.repeat(64)}`;
const ROOT_B = `sha256-${'b'.repeat(64)}`;

function makeGraph(overrides = {}) {
  return {
    version: 1,
    knowledgeRoot: ROOT_A,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }, { id: 'n2' }],
    relations: [{ id: 'r1', from: 'n1', relation: 'supports', to: 'n2' }],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-1'],
        authority: 10,
        validFrom: '2026-01-01',
      },
    ],
    ...overrides,
  };
}

test('diffCegGraphs reports same-ID relation and binding mutations instead of returning empty diffs', () => {
  const before = makeGraph();
  const after = makeGraph({
    relations: [{ id: 'r1', from: 'n1', relation: 'opposes', to: 'n2' }],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-2'],
        authority: 99,
        validFrom: '2026-01-01',
        validUntil: '2026-12-31',
      },
    ],
  });

  const diff = diffCegGraphs(before, after);
  assert.equal(diff.ok, true);
  assert.equal(diff.semanticRoot.changed, true);
  assert.equal(diff.relations.removed.length, 1);
  assert.equal(diff.relations.added.length, 1);
  assert.equal(diff.relations.removed[0].relation, 'supports');
  assert.equal(diff.relations.added[0].relation, 'opposes');
  assert.equal(diff.bindings.removed.length, 1);
  assert.equal(diff.bindings.added.length, 1);
  assert.deepEqual(diff.authority, [
    { beforeId: 'b1', afterId: 'b1', nodeId: 'n1', evidenceId: 'e1', before: 10, after: 99 },
  ]);
  assert.deepEqual(diff.validity, [
    {
      beforeId: 'b1',
      afterId: 'b1',
      nodeId: 'n1',
      evidenceId: 'e1',
      before: { validFrom: '2026-01-01', validUntil: null },
      after: { validFrom: '2026-01-01', validUntil: '2026-12-31' },
    },
  ]);
  assert.deepEqual(diff.requirements, [
    { beforeId: 'b1', afterId: 'b1', nodeId: 'n1', evidenceId: 'e1', before: ['req-1'], after: ['req-2'] },
  ]);
});

test('diffCegGraphs avoids NUL delimiter collisions in slotKey and requirements comparisons', () => {
  const slotBefore = makeGraph({
    nodes: [{ id: 'a\0b' }, { id: 'a' }],
    relations: [],
    bindings: [{ id: 'b1', nodeId: 'a\0b', evidenceId: 'c', requirements: [], authority: 10 }],
  });
  const slotAfter = makeGraph({
    nodes: [{ id: 'a\0b' }, { id: 'a' }],
    relations: [],
    bindings: [{ id: 'b2', nodeId: 'a', evidenceId: 'b\0c', requirements: [], authority: 90 }],
  });
  const slotDiff = diffCegGraphs(slotBefore, slotAfter);
  assert.equal(slotDiff.ok, true);
  assert.deepEqual(slotDiff.authority, []);

  const reqBefore = makeGraph({
    relations: [],
    bindings: [{ id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: ['a\0b', 'c'] }],
  });
  const reqAfter = makeGraph({
    relations: [],
    bindings: [{ id: 'b2', nodeId: 'n1', evidenceId: 'e1', requirements: ['a', 'b\0c'] }],
  });
  const reqDiff = diffCegGraphs(reqBefore, reqAfter);
  assert.equal(reqDiff.ok, true);
  assert.equal(reqDiff.requirements.length, 1);
  assert.deepEqual(reqDiff.requirements[0].before, ['a\0b', 'c']);
  assert.deepEqual(reqDiff.requirements[0].after, ['a', 'b\0c']);
});

test('diffCegGraphs rejects inherited/array wrappers, null graph fields, and mismatched sidecar knowledgeRoot', () => {
  const base = makeGraph();
  assert.equal(diffCegGraphs(Object.create({ graph: base }), base).ok, false);
  assert.equal(diffCegGraphs(Object.assign([], { graph: base }), base).ok, false);
  assert.equal(diffCegGraphs({ graph: null, ...base }, base).ok, false);
  assert.equal(
    diffCegGraphs({ graph: base, knowledgeRoot: ROOT_B }, base).ok,
    false
  );
  assert.equal(
    diffCegGraphs({ graph: base, knowledgeRoot: ROOT_A }, { graph: base }).ok,
    true
  );
});
