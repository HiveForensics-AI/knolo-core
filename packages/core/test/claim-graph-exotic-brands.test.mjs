import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { validateClaimGraph } from '../dist/graph/claim_graph.js';

test('validateClaimGraph rejects prototype-stripped exotic built-ins for graph, nodes, edges, and props', () => {
  const strippedDate = Object.assign(
    Object.setPrototypeOf(new Date(0), Object.prototype),
    { version: 1, nodes: [], edges: [] }
  );
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    { version: 1, nodes: [], edges: [] }
  );
  const crossReg = Object.assign(
    vm.runInNewContext(
      'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
    ),
    { version: 1, nodes: [], edges: [] }
  );

  for (const exotic of [strippedDate, strippedWeakRef, crossReg]) {
    assert.equal(validateClaimGraph(exotic), null);
    assert.equal(
      validateClaimGraph({
        version: 1,
        nodes: [Object.assign(exotic, { id: 'n1', label: 'A' })],
        edges: [],
      }),
      null
    );
    assert.equal(
      validateClaimGraph({
        version: 1,
        nodes: [{ id: 'n1', label: 'A', props: exotic }],
        edges: [],
      }),
      null
    );
  }

  const valid = validateClaimGraph({
    version: 1,
    nodes: [{ id: 'n1', label: 'A', props: { kind: 'claim' } }],
    edges: [],
  });
  assert.ok(valid);
  assert.equal(valid.nodes.length, 1);
});
