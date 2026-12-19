import assert from 'node:assert/strict';
import test from 'node:test';
import { finalizeGraph } from '../dist/graph/claim_graph.js';

test('finalizeGraph orders nodes and edges bytewise, not by locale collation', () => {
  const ids = ['a', 'A', 'z', '\u00e9'];
  const bytewise = [...ids].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0
  );
  // Sanity: locale collation and byte order disagree for this set, so the
  // assertion below is meaningful on any host locale.
  assert.notDeepEqual([...ids].sort((l, r) => l.localeCompare(r)), bytewise);

  const graph = {
    version: 1,
    nodes: ids.map((id) => ({ id, label: id })),
    edges: ids.map((id) => ({ id, from: id, p: 'rel', to: id, evidence: [] })),
  };
  const finalized = finalizeGraph(graph);
  assert.deepEqual(finalized.nodes.map((node) => node.id), bytewise);
  assert.deepEqual(finalized.edges.map((edge) => edge.id), bytewise);
});