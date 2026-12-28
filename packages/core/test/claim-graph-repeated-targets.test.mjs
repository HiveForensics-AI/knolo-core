import assert from 'node:assert/strict';
import test from 'node:test';
import { buildClaimGraph, expandQueryWithGraph } from '../dist/index.js';

test('expand a repeated footer target once per query, not once per document', () => {
  const docs = Array.from({ length: 64 }, (_, i) => ({
    id: 'page ' + i,
    text: '[Documentation](https://example.org/help)',
  }));
  const claimGraph = buildClaimGraph(docs);
  assert.equal(claimGraph.edges.length, docs.length);
  const target = claimGraph.nodes.find(
    (node) => node.label === 'https example org help'
  );
  const label = target.label;
  let reads = 0;
  Object.defineProperty(target, 'label', {
    get() {
      reads++;
      return label;
    },
  });

  for (let query = 1; query <= 2; query++) {
    assert.equal(
      expandQueryWithGraph({ claimGraph }, 'documentation'),
      'documentation example help https org'
    );
    assert.equal(reads, query);
  }
});

test('a filtered edge does not consume its target or the term budget', () => {
  const claimGraph = {
    version: 1,
    nodes: [
      { id: 'a', label: 'guide' },
      { id: 'b', label: 'guide start here' },
      { id: 'c', label: 'next' },
    ],
    edges: [
      { id: '1', from: 'a', p: 'mentions', to: 'b' },
      { id: '2', from: 'a', p: 'ref', to: 'b' },
      { id: '3', from: 'a', p: 'ref', to: 'b' },
      { id: '4', from: 'a', p: 'ref', to: 'c' },
    ],
    index: { labelToId: { guide: 'a' }, out: { a: ['4', '3', '2', '1'] } },
  };
  const expand = (maxExtraTerms) =>
    expandQueryWithGraph({ claimGraph }, 'guide', {
      predicates: ['ref'],
      maxExtraTerms,
    });
  assert.equal(expand(1), 'guide start');
  assert.equal(expand(3), 'guide here next start');
});
