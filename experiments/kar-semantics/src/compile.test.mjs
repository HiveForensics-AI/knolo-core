import assert from 'node:assert/strict';
import test from 'node:test';
import { compileDocuments, projectProductionGraph } from './compile.mjs';

const simpleTokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('compileDocuments and projectProductionGraph handle malformed entries safely', () => {
  assert.throws(() => compileDocuments([], null), TypeError);
  const res = compileDocuments(
    [null, 'bad', { id: 'd1', heading: 'Policy', text: 'Users may not cancel.' }],
    simpleTokenize
  );
  assert.equal(res.claims.length, 1);

  const proj = projectProductionGraph(
    {
      nodes: [null, { id: 'n1', label: 'A' }, { id: 'n2', label: 'B' }],
      edges: [null, { from: 'n1', to: 'n2', relation: 'requires', evidence: ['toString', 0] }],
    },
    ['doc-0']
  );
  assert.equal(proj.edges.length, 1);
  assert.deepEqual(proj.edges[0].evidenceIds, ['doc-0']);
});
