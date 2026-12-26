import assert from 'node:assert/strict';
import test from 'node:test';
import { buildClaimGraph, expandQueryWithGraph } from '../dist/index.js';

test('maxEdgesPerDoc truncation does not leave orphan nodes in graph.nodes or labelToId', () => {
  const links = [];
  for (let i = 0; i < 20; i++) {
    links.push(`[topic_${String(i).padStart(2, '0')}](target_${i})`);
  }
  const docs = [{ id: 'doc-many', text: links.join(' ') }];

  const graph = buildClaimGraph(docs, { maxEdgesPerDoc: 3 });

  assert.equal(graph.edges.length, 3);

  const referencedNodeIds = new Set();
  for (const edge of graph.edges) {
    referencedNodeIds.add(edge.from);
    referencedNodeIds.add(edge.to);
  }

  assert.equal(graph.nodes.length, referencedNodeIds.size);
  for (const node of graph.nodes) {
    assert.equal(
      referencedNodeIds.has(node.id),
      true,
      `orphan node found: ${node.label} (${node.id})`
    );
  }

  const labelToId = graph.index?.labelToId ?? {};
  for (const [label, nodeId] of Object.entries(labelToId)) {
    assert.equal(
      referencedNodeIds.has(nodeId),
      true,
      `orphan labelToId entry found: ${label} -> ${nodeId}`
    );
  }
});

test('non-truncated docs produce identical deterministic nodes and edges', () => {
  const docs = [
    {
      id: 'doc-a',
      text: '# Alpha\nAlpha is a distributed index. See [Beta](beta-doc) and [[Gamma]].',
    },
    {
      id: 'doc-b',
      text: 'Beta is a storage engine. [Gamma](gamma-doc)',
    },
  ];

  const first = buildClaimGraph(docs, { maxEdgesPerDoc: 500 });
  const second = buildClaimGraph(docs, { maxEdgesPerDoc: 500 });

  assert.deepEqual(first, second);
  assert.ok(first.edges.length > 0);
  const referenced = new Set(first.edges.flatMap((e) => [e.from, e.to]));
  assert.equal(first.nodes.length, referenced.size);
});

test('expandQueryWithGraph is not starved by nodes from edges dropped by maxEdgesPerDoc', () => {
  // Doc 0 produces 20 edges whose subject labels all start with "alpha" and sort
  // lexicographically before "alpha_zz", but maxEdgesPerDoc: 1 keeps only 1 edge.
  const noisyLinks = [];
  for (let i = 0; i < 20; i++) {
    const suffix = String.fromCharCode(97 + i);
    noisyLinks.push(
      `[alpha_${String(i).padStart(2, '0')}](noise${suffix})`
    );
  }
  // Doc 1 has a single kept edge from "alpha_zz" -> "phoenixtarget".
  const docs = [
    { id: 'doc-noisy', text: noisyLinks.join(' ') },
    { id: 'doc-signal', text: '[alpha_zz](phoenixtarget)' },
  ];

  const graph = buildClaimGraph(docs, { maxEdgesPerDoc: 1 });
  assert.equal(graph.edges.length, 2);
  assert.ok(graph.nodes.length <= 4);

  // With maxExtraTerms: 2, expandQueryWithGraph caps candidateNodeIds at maxExtraTerms * 4 = 8.
  // Orphan nodes from doc-noisy's 19 dropped edges used to fill all 8 slots before "alpha_zz".
  const expanded = expandQueryWithGraph(
    { claimGraph: graph },
    'alpha',
    { maxExtraTerms: 2 }
  );

  assert.equal(
    expanded.includes('phoenixtarget'),
    true,
    `expected query expansion to include phoenixtarget, got: ${expanded}`
  );
});
