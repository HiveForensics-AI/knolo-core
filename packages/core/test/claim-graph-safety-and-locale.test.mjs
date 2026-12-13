import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClaimGraph,
  expandQueryWithGraph,
  validateClaimGraph,
} from '../dist/index.js';
import { buildGraphIndex, finalizeGraph } from '../dist/graph/claim_graph.js';

function withDefaultCollation(locale, fn) {
  const collator = new Intl.Collator(locale);
  const original = String.prototype.localeCompare;
  String.prototype.localeCompare = function localeCompareOverride(
    that,
    locales,
    options
  ) {
    if (locales === undefined && options === undefined) {
      return collator.compare(String(this), String(that));
    }
    return original.call(this, that, locales, options);
  };
  try {
    return fn();
  } finally {
    String.prototype.localeCompare = original;
  }
}

test('buildGraphIndex and finalizeGraph handle Object.prototype key names without crashing or mutating prototypes', () => {
  const graph = finalizeGraph({
    version: 1,
    nodes: [
      { id: 'constructor', label: 'constructor' },
      { id: 'toString', label: 'toString' },
      { id: '__proto__', label: '__proto__' },
      { id: 'valueOf', label: 'valueOf' },
    ],
    edges: [
      {
        id: 'e_proto_1',
        from: 'constructor',
        p: 'is',
        to: 'toString',
        evidence: [0],
      },
      {
        id: 'e_proto_2',
        from: '__proto__',
        p: 'mentions',
        to: 'valueOf',
        evidence: [1],
      },
    ],
  });

  assert.equal(Object.getPrototypeOf(graph.index.labelToId), Object.prototype);
  assert.equal(Object.getPrototypeOf(graph.index.out), Object.prototype);
  assert.equal(Object.getPrototypeOf(graph.index.in), Object.prototype);
  assert.equal(
    Object.prototype.hasOwnProperty.call(graph.index.out, 'constructor'),
    true
  );
  assert.deepEqual(graph.index.out.constructor, ['e_proto_1']);
  assert.equal(
    Object.prototype.hasOwnProperty.call(graph.index.out, '__proto__'),
    true
  );
  assert.deepEqual(graph.index.out['__proto__'], ['e_proto_2']);
  assert.equal(
    Object.prototype.hasOwnProperty.call(graph.index.in, 'toString'),
    true
  );
  assert.deepEqual(graph.index.in.toString, ['e_proto_1']);
  assert.deepEqual(graph.index.in.valueOf, ['e_proto_2']);

  const validated = validateClaimGraph({
    version: 1,
    nodes: graph.nodes,
    edges: graph.edges,
  });
  assert.ok(validated);
  assert.deepEqual(validated.index.out.constructor, ['e_proto_1']);
  assert.deepEqual(validated.index.in.toString, ['e_proto_1']);
});

test('expandQueryWithGraph ignores inherited Object.prototype properties on graph.index.out', () => {
  const graph = {
    version: 1,
    nodes: [
      { id: 'constructor', label: 'alpha' },
      { id: 'toString', label: 'beta' },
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

  // Leaf node with id "constructor" has no own entry in graph.index.out;
  // expandQueryWithGraph must not read Object.prototype.constructor.
  const leafExpanded = expandQueryWithGraph({ claimGraph: graph }, 'alpha');
  assert.equal(leafExpanded, 'alpha');

  // Node with id "toString" does have an own outgoing edge and still expands.
  const activeExpanded = expandQueryWithGraph({ claimGraph: graph }, 'beta');
  assert.equal(activeExpanded, 'beta gamma');
});

test('finalizeGraph orders node and edge ids by UTF-16 code units independently of host locale', (t) => {
  const en = new Intl.Collator('en-US');
  const sv = new Intl.Collator('sv-SE');
  if (en.compare('z', '\u00e4') === sv.compare('z', '\u00e4')) {
    t.skip('Node build does not distinguish en-US and sv-SE collations');
    return;
  }

  const input = {
    version: 1,
    nodes: [
      { id: '\u00e4_node', label: 'auml' },
      { id: 'z_node', label: 'z' },
      { id: 'a_node', label: 'a' },
      { id: 'B_node', label: 'b' },
    ],
    edges: [
      { id: '\u00e4_edge', from: 'z_node', p: 'is', to: 'a_node' },
      { id: 'z_edge', from: 'B_node', p: 'is', to: '\u00e4_node' },
      { id: 'B_edge', from: 'a_node', p: 'is', to: 'B_node' },
    ],
  };

  const enGraph = withDefaultCollation('en-US', () => finalizeGraph(input));
  const svGraph = withDefaultCollation('sv-SE', () => finalizeGraph(input));

  assert.deepEqual(
    enGraph.nodes.map((node) => node.id),
    ['B_node', 'a_node', 'z_node', '\u00e4_node']
  );
  assert.deepEqual(
    enGraph.edges.map((edge) => edge.id),
    ['B_edge', 'z_edge', '\u00e4_edge']
  );
  assert.deepEqual(enGraph, svGraph);
});

test('expandQueryWithGraph selects candidate labels independently of host locale', (t) => {
  const en = new Intl.Collator('en-US');
  const da = new Intl.Collator('da-DK');
  if (en.compare('paaron', 'pzoe') === da.compare('paaron', 'pzoe')) {
    t.skip('Node build does not distinguish en-US and da-DK collations');
    return;
  }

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
  // Under da-DK localeCompare, "paaron" sorts after "pzoe" ("aa" == "å").
  const enExpanded = withDefaultCollation('en-US', () =>
    expandQueryWithGraph({ claimGraph: graph }, 'p', { maxExtraTerms: 1 })
  );
  const daExpanded = withDefaultCollation('da-DK', () =>
    expandQueryWithGraph({ claimGraph: graph }, 'p', { maxExtraTerms: 1 })
  );

  assert.equal(enExpanded, 'p targetaaron');
  assert.equal(daExpanded, enExpanded);
});

test('buildClaimGraph keeps local edge truncation deterministic across collations', () => {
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

  const enGraph = withDefaultCollation('en-US', () =>
    buildClaimGraph(docs, { maxEdgesPerDoc: 2 })
  );
  const svGraph = withDefaultCollation('sv-SE', () =>
    buildClaimGraph(docs, { maxEdgesPerDoc: 2 })
  );
  assert.equal(enGraph.edges.length, 2);
  assert.deepEqual(enGraph, svGraph);
});
