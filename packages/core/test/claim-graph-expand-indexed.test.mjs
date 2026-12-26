import assert from 'node:assert/strict';
import test from 'node:test';
import { expandQueryWithGraph } from '../dist/index.js';
import { normalize, tokenize } from '../dist/tokenize.js';
import {
  buildGraphIndex,
  expandLabelToTerms,
  finalizeGraph,
} from '../dist/graph/claim_graph.js';

function compareCodeUnits(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

/** Reference linear implementation matching pre-optimization behavior. */
function referenceExpandQueryWithGraph(pack, queryString, opts = {}) {
  const graph = pack.claimGraph;
  if (!graph || graph.nodes.length === 0 || graph.edges.length === 0)
    return queryString;

  const rawMax = opts.maxExtraTerms;
  const maxExtraTerms =
    typeof rawMax === 'number' && Number.isFinite(rawMax)
      ? Math.max(1, Math.trunc(rawMax))
      : 12;
  const predicates = new Set(
    (opts.predicates ?? ['defined_as', 'is', 'mentions', 'ref']).map((p) =>
      normalize(p)
    )
  );
  const qTokens = tokenize(queryString).map((t) => t.term);
  if (qTokens.length === 0) return queryString;

  const qSet = new Set(qTokens);
  const candidateNodeIds = new Set();
  const rawLabelToId = graph.index?.labelToId;
  const labelEntries = [];
  if (rawLabelToId && typeof rawLabelToId === 'object') {
    for (const labelNorm of Object.keys(rawLabelToId)) {
      const nodeId = rawLabelToId[labelNorm];
      if (typeof nodeId === 'string') labelEntries.push([labelNorm, nodeId]);
    }
    labelEntries.sort((a, b) => compareCodeUnits(a[0], b[0]));
  }

  for (const [labelNorm, nodeId] of labelEntries) {
    if (qSet.has(labelNorm)) candidateNodeIds.add(nodeId);
  }
  const candidateCap = maxExtraTerms * 4;
  if (candidateNodeIds.size < candidateCap) {
    for (const token of [...qTokens].sort(compareCodeUnits)) {
      for (const [labelNorm, nodeId] of labelEntries) {
        if (labelNorm.startsWith(token)) candidateNodeIds.add(nodeId);
        if (candidateNodeIds.size >= candidateCap) break;
      }
      if (candidateNodeIds.size >= candidateCap) break;
    }
  }

  const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
  const rawOutIdx = graph.index?.out;
  const outIdx = rawOutIdx && typeof rawOutIdx === 'object' ? rawOutIdx : null;
  const extraTerms = new Set();

  const sortedNodeIds = [...candidateNodeIds].sort(compareCodeUnits);
  for (const nodeId of sortedNodeIds) {
    const rawEdgeIds =
      outIdx !== null && hasOwn(outIdx, nodeId) ? outIdx[nodeId] : undefined;
    const edgeIds = [];
    if (Array.isArray(rawEdgeIds)) {
      for (let i = 0; i < rawEdgeIds.length; i++) {
        if (!hasOwn(rawEdgeIds, i)) continue;
        const edgeId = rawEdgeIds[i];
        if (typeof edgeId === 'string') edgeIds.push(edgeId);
      }
      edgeIds.sort(compareCodeUnits);
    }
    for (const edgeId of edgeIds) {
      const edge = edgeById.get(edgeId);
      if (!edge || !predicates.has(normalize(edge.p))) continue;
      const target = graph.nodes.find((n) => n.id === edge.to);
      if (!target) continue;
      for (const term of expandLabelToTerms(target.label)) {
        if (!qSet.has(term)) extraTerms.add(term);
        if (extraTerms.size >= maxExtraTerms) break;
      }
      if (extraTerms.size >= maxExtraTerms) break;
    }
    if (extraTerms.size >= maxExtraTerms) break;
  }

  if (extraTerms.size === 0) return queryString;
  return `${queryString} ${[...extraTerms].sort(compareCodeUnits).join(' ')}`.trim();
}

test('expandQueryWithGraph indexed lookup matches linear reference across exact, prefix, and tie-breaking cases', () => {
  const nodes = [];
  const edges = [];
  const prefixes = ['alpha', 'alp', 'beta', 'gamma', 'delta', 'zeta'];
  for (let i = 0; i < 200; i++) {
    const prefix = prefixes[i % prefixes.length];
    const id = `n_${String(i).padStart(3, '0')}`;
    const label =
      i < 6 ? prefix : `${prefix}${String(i).padStart(3, '0')} item${i % 17}`;
    nodes.push({ id, label });
  }
  const preds = ['defined_as', 'is', 'mentions', 'ref', 'unrelated'];
  for (let i = 0; i < 400; i++) {
    edges.push({
      id: `e_${String(i).padStart(3, '0')}`,
      from: nodes[i % nodes.length].id,
      p: preds[i % preds.length],
      to: nodes[(i * 29 + 7) % nodes.length].id,
      evidence: [i % 20],
    });
  }
  const graph = finalizeGraph({ version: 1, nodes, edges });
  const pack = { claimGraph: graph };

  const queries = [
    'alpha',
    'alp',
    'beta gamma',
    'gamma gamma delta',
    'z',
    'nonexistent',
    'alpha006 beta008',
    'zeta',
  ];
  const optionSets = [
    {},
    { maxExtraTerms: 1 },
    { maxExtraTerms: 4 },
    { maxExtraTerms: 20 },
    { predicates: ['is'] },
    { predicates: ['unrelated'], maxExtraTerms: 3 },
  ];

  for (const query of queries) {
    for (const opts of optionSets) {
      const actual = expandQueryWithGraph(pack, query, opts);
      const expected = referenceExpandQueryWithGraph(pack, query, opts);
      assert.equal(
        actual,
        expected,
        `Mismatch for query="${query}" opts=${JSON.stringify(opts)}`
      );
    }
  }
});

test('expandQueryWithGraph invalidates cached lookup when graph is mutated in place', () => {
  const graph = {
    version: 1,
    nodes: [
      { id: 'n_1', label: 'alpha' },
      { id: 'n_2', label: 'beta' },
    ],
    edges: [{ id: 'e_1', from: 'n_1', p: 'is', to: 'n_2', evidence: [0] }],
  };
  graph.index = buildGraphIndex(graph);
  const pack = { claimGraph: graph };

  assert.equal(expandQueryWithGraph(pack, 'alpha'), 'alpha beta');

  // Mutate nodes, edges, and replace labelToId in place.
  graph.nodes.push({ id: 'n_3', label: 'gamma' });
  graph.edges.push({
    id: 'e_2',
    from: 'n_1',
    p: 'mentions',
    to: 'n_3',
    evidence: [1],
  });
  graph.index = buildGraphIndex(graph);

  assert.equal(expandQueryWithGraph(pack, 'alpha'), 'alpha beta gamma');
});

test('expandQueryWithGraph safely ignores inherited Object.prototype keys in labelToId', () => {
  const graph = {
    version: 1,
    nodes: [
      { id: 'n_1', label: 'alpha' },
      { id: 'n_2', label: 'target' },
    ],
    edges: [{ id: 'e_1', from: 'n_1', p: 'is', to: 'n_2', evidence: [0] }],
    index: {
      labelToId: { alpha: 'n_1', badVal: 999 },
      out: { n_1: ['e_1'] },
      in: { n_2: ['e_1'] },
    },
  };
  const pack = { claimGraph: graph };

  assert.equal(expandQueryWithGraph(pack, 'toString'), 'toString');
  assert.equal(expandQueryWithGraph(pack, 'constructor'), 'constructor');
  assert.equal(expandQueryWithGraph(pack, 'alpha'), 'alpha target');
});
