import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClaimGraph,
  expandQueryWithGraph,
  validateClaimGraph,
} from '../dist/index.js';
import { buildGraphIndex, finalizeGraph } from '../dist/graph/claim_graph.js';

test('expandQueryWithGraph ignores inherited Object.prototype properties on graph.index.out', () => {
  const graph = {
    version: 1,
    nodes: [
      { id: 'constructor', label: 'alpha' },
      { id: 'toString', label: 'beta' },
      { id: 'valueOf', label: 'delta' },
      { id: 'hasOwnProperty', label: 'epsilon' },
      { id: 'n_target', label: 'gamma' },
    ],
    edges: [
      {
        id: 'e_1',
        from: 'toString',
        p: 'is',
        to: 'n_target',
        evidence: [0],
      },
    ],
  };
  graph.index = buildGraphIndex(graph);
  assert.equal(
    Object.prototype.hasOwnProperty.call(graph.index.out, 'constructor'),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(graph.index.out, 'valueOf'),
    false
  );

  // Leaf nodes with Object.prototype property names have no own entries in
  // graph.index.out and must not read inherited functions.
  assert.equal(expandQueryWithGraph({ claimGraph: graph }, 'alpha'), 'alpha');
  assert.equal(expandQueryWithGraph({ claimGraph: graph }, 'delta'), 'delta');
  assert.equal(
    expandQueryWithGraph({ claimGraph: graph }, 'epsilon'),
    'epsilon'
  );

  // Node with id "toString" does have an own outgoing edge and still expands.
  assert.equal(
    expandQueryWithGraph({ claimGraph: graph }, 'beta'),
    'beta gamma'
  );
});

test('expandQueryWithGraph skips sparse holes, non-string entries, and reads each out entry once', () => {
  const sparseEdgeIds = [];
  sparseEdgeIds[1] = 'e_1';
  sparseEdgeIds[2] = 42;
  sparseEdgeIds.length = 4;

  let outReads = 0;
  const out = {};
  Object.defineProperty(out, 'n_1', {
    enumerable: true,
    configurable: true,
    get() {
      outReads += 1;
      return sparseEdgeIds;
    },
  });
  Object.defineProperty(out, 'n_bad', {
    enumerable: true,
    configurable: true,
    value: 'not-an-array',
  });

  const graph = {
    version: 1,
    nodes: [
      { id: 'n_1', label: 'alpha' },
      { id: 'n_bad', label: 'beta' },
      { id: 'n_target', label: 'gamma' },
    ],
    edges: [{ id: 'e_1', from: 'n_1', p: 'is', to: 'n_target', evidence: [0] }],
    index: {
      labelToId: { alpha: 'n_1', beta: 'n_bad', bad: 123 },
      out,
      in: {},
    },
  };

  assert.equal(
    expandQueryWithGraph({ claimGraph: graph }, 'alpha'),
    'alpha gamma'
  );
  assert.equal(outReads, 1);
  assert.equal(expandQueryWithGraph({ claimGraph: graph }, 'beta'), 'beta');
});

test('expandQueryWithGraph bounds NaN and non-finite maxExtraTerms to default limit', () => {
  const nodes = [{ id: 'n_root', label: 'root' }];
  const edges = [];
  for (let i = 0; i < 20; i++) {
    const id = `n_t_${String(i).padStart(2, '0')}`;
    nodes.push({ id, label: `term${String(i).padStart(2, '0')}` });
    edges.push({
      id: `e_${String(i).padStart(2, '0')}`,
      from: 'n_root',
      p: 'is',
      to: id,
      evidence: [0],
    });
  }
  const graph = finalizeGraph({ version: 1, nodes, edges });
  const expandedNaN = expandQueryWithGraph({ claimGraph: graph }, 'root', {
    maxExtraTerms: Number.NaN,
  });
  const expandedInf = expandQueryWithGraph({ claimGraph: graph }, 'root', {
    maxExtraTerms: Number.POSITIVE_INFINITY,
  });

  // Default cap is 12 extra terms (+ 1 original "root" token = 13 words).
  assert.equal(expandedNaN.split(' ').length, 13);
  assert.equal(expandedInf, expandedNaN);
});

test('expandQueryWithGraph orders candidate labels and output terms by UTF-16 code units', () => {
  const graph = finalizeGraph({
    version: 1,
    nodes: [
      { id: 'n_1', label: 'paaron' },
      { id: 'n_2', label: 'pb1' },
      { id: 'n_3', label: 'pc1' },
      { id: 'n_4', label: 'pd1' },
      { id: 'n_5', label: 'pzoe' },
      { id: 'n_t1', label: 'targetaaron' },
      { id: 'n_t5', label: 'targetzoe' },
    ],
    edges: [
      { id: 'e_1', from: 'n_1', p: 'is', to: 'n_t1', evidence: [0] },
      { id: 'e_5', from: 'n_5', p: 'is', to: 'n_t5', evidence: [0] },
    ],
  });

  // maxExtraTerms = 1 caps candidateNodeIds at 4 entries when scanning prefix "p".
  // Under UTF-16 code units, "paaron", "pb1", "pc1", "pd1" come before "pzoe".
  const expanded = expandQueryWithGraph({ claimGraph: graph }, 'p', {
    maxExtraTerms: 1,
  });
  assert.equal(expanded, 'p targetaaron');

  const validated = validateClaimGraph({
    version: 1,
    nodes: graph.nodes,
    edges: graph.edges,
  });
  assert.ok(validated);
  assert.equal(
    expandQueryWithGraph({ claimGraph: validated }, 'p', { maxExtraTerms: 1 }),
    'p targetaaron'
  );
});

test('buildClaimGraph keeps local edge truncation deterministic', () => {
  const docs = [
    {
      id: 'doc-1',
      heading: 'Spec',
      text: [
        'Alpha is beta.',
        'Gamma is delta.',
        'See [[zeta]] and [[omega]] and [link](target).',
      ].join(' '),
    },
  ];

  const graphA = buildClaimGraph(docs, { maxEdgesPerDoc: 2 });
  const graphB = buildClaimGraph(docs, { maxEdgesPerDoc: 2 });
  assert.equal(graphA.edges.length, 2);
  assert.deepEqual(graphA, graphB);
});
