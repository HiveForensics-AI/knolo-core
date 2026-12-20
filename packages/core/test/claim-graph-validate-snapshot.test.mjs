import assert from 'node:assert/strict';
import test from 'node:test';

import { validateClaimGraph } from '../dist/index.js';

test('validateClaimGraph snapshots edge and node getters once so TOCTOU cannot leak NaN or wrong types', () => {
  let tsReads = 0;
  let actorReads = 0;
  let evidenceReads = 0;
  let nodeIdReads = 0;
  let nodesArrayReads = 0;

  const node = { label: 'Alpha' };
  Object.defineProperty(node, 'id', {
    enumerable: true,
    get() {
      nodeIdReads += 1;
      return nodeIdReads === 1 ? 'n1' : 999;
    },
  });

  const edge = { id: 'e1', from: 'n1', p: 'rel', to: 'n1' };
  Object.defineProperty(edge, 'ts', {
    enumerable: true,
    get() {
      tsReads += 1;
      return tsReads === 1 ? 100 : Number.NaN;
    },
  });
  Object.defineProperty(edge, 'actor', {
    enumerable: true,
    get() {
      actorReads += 1;
      return actorReads === 1 ? 'alice' : 12345;
    },
  });
  Object.defineProperty(edge, 'evidence', {
    enumerable: true,
    get() {
      evidenceReads += 1;
      return evidenceReads === 1 ? [2, 1] : 'not-an-array';
    },
  });

  const input = { version: 1, edges: [edge] };
  Object.defineProperty(input, 'nodes', {
    enumerable: true,
    get() {
      nodesArrayReads += 1;
      return nodesArrayReads === 1 ? [node] : null;
    },
  });

  const graph = validateClaimGraph(input);
  assert.ok(graph);
  assert.equal(nodesArrayReads, 1);
  assert.equal(nodeIdReads, 1);
  assert.equal(tsReads, 1);
  assert.equal(actorReads, 1);
  assert.equal(evidenceReads, 1);
  assert.equal(graph.nodes[0].id, 'n1');
  assert.equal(graph.edges[0].ts, 100);
  assert.equal(graph.edges[0].actor, 'alice');
  assert.deepEqual(graph.edges[0].evidence, [1, 2]);
});

test('validateClaimGraph rejects mutating array length during iteration', () => {
  const nodes = [];
  const mutating = {
    id: 'n1',
    label: 'A',
  };
  Object.defineProperty(nodes, 0, {
    enumerable: true,
    get() {
      nodes.push({ id: 'n2', label: 'B' });
      return mutating;
    },
  });
  nodes.length = 1;
  assert.equal(validateClaimGraph({ version: 1, nodes, edges: [] }), null);
});

test('validateClaimGraph rejects -0 edge timestamps', () => {
  const result = validateClaimGraph({
    version: 1,
    nodes: [{ id: 'n1', label: 'A' }],
    edges: [{ id: 'e1', from: 'n1', p: 'rel', to: 'n1', ts: -0 }],
  });
  assert.equal(result, null);
});

test('validateClaimGraph rejects prototype-stripped built-ins and arguments objects', () => {
  const strippedDate = Object.setPrototypeOf(new Date(), Object.prototype);
  const strippedError = Object.setPrototypeOf(new Error('x'), Object.prototype);
  const argsObj = (function () { return arguments; })();

  assert.equal(validateClaimGraph(strippedDate), null);
  assert.equal(validateClaimGraph(argsObj), null);
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [{ id: 'n1', label: 'A', props: strippedDate }],
      edges: [],
    }),
    null,
  );
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [{ id: 'n1', label: 'A', props: strippedError }],
      edges: [],
    }),
    null,
  );
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [{ id: 'n1', label: 'A', props: argsObj }],
      edges: [],
    }),
    null,
  );
});
