import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileDocuments,
  projectProductionGraph,
  relationCounts,
} from '../src/compile.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('compileDocuments validates arguments and sorts claims deterministically by code unit', () => {
  assert.throws(() => compileDocuments([], null), TypeError);
  assert.throws(() => compileDocuments('not-array', tokenize), TypeError);

  const out = compileDocuments(
    [
      null,
      { id: 'b', heading: '', text: 'Cancellation is prohibited.' },
      { id: 'A', heading: '', text: 'Cancellation is prohibited.' },
    ],
    tokenize
  );
  assert.equal(out.claims.length, 2);
  assert.ok(out.claims[0].id.startsWith('c:A:'));
  assert.ok(out.claims[1].id.startsWith('c:b:'));
});

test('projectProductionGraph ignores inherited docIds and relationCounts avoids Object.prototype collisions', () => {
  const inheritedDocIds = Object.create({ 0: 'leaked-doc' });
  const projected = projectProductionGraph(
    {
      nodes: [null, { id: 'n1', label: 'a' }, { id: 'n2', label: 'b' }],
      edges: [null, { id: 'e1', from: 'n1', to: 'n2', p: 'is', evidence: [0] }],
    },
    inheritedDocIds
  );
  assert.equal(projected.claims.length, 0);

  const counts = relationCounts({
    edges: [{ relation: 'toString' }, { relation: 'constructor' }, { relation: 'toString' }],
  });
  assert.equal(counts.toString, 2);
  assert.equal(counts.constructor, 1);
});
