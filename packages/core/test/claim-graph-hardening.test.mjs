import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGraphIndex,
  canonicalEvidence,
  validateClaimGraph,
} from '../dist/graph/claim_graph.js';

test('buildGraphIndex keeps prototype-named labels and endpoints as own data', () => {
  const keys = ['__proto__', 'constructor', 'toString', 'hasOwnProperty'];
  const graph = {
    version: 1,
    nodes: keys.map((key) => ({ id: key, label: key })),
    edges: keys.map((key, i) => ({
      id: `e_${i}`,
      from: key,
      p: 'rel',
      to: key,
      evidence: [i],
    })),
  };
  const index = buildGraphIndex(graph);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const normalized = key === '__proto__' ? 'proto' : key.toLowerCase();
    assert.equal(
      Object.prototype.hasOwnProperty.call(index.labelToId, normalized),
      true
    );
    assert.equal(index.labelToId[normalized], key);
    assert.equal(Object.prototype.hasOwnProperty.call(index.out, key), true);
    assert.deepEqual(index.out[key], [`e_${i}`]);
    assert.equal(Object.prototype.hasOwnProperty.call(index.in, key), true);
    assert.deepEqual(index.in[key], [`e_${i}`]);
  }
});

test('canonicalEvidence rejects non-arrays and skips sparse holes', () => {
  assert.deepEqual(canonicalEvidence('123'), []);
  assert.deepEqual(canonicalEvidence({ length: 2 }), []);
  const sparse = [];
  sparse[1] = 3;
  sparse[3] = 1;
  sparse[4] = -0;
  assert.deepEqual(canonicalEvidence(sparse), [0, 1, 3]);
});

test('validateClaimGraph fails closed on inherited, sparse, and malformed entries', () => {
  const inherited = Object.create({ version: 1, nodes: [], edges: [] });
  assert.equal(validateClaimGraph(inherited), null);
  assert.equal(validateClaimGraph(new Date()), null);
  assert.equal(
    validateClaimGraph({ version: 1, nodes: [null], edges: [] }),
    null
  );
  const sparseNodes = [];
  sparseNodes.length = 1;
  assert.equal(
    validateClaimGraph({ version: 1, nodes: sparseNodes, edges: [] }),
    null
  );
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [{ id: 'n1', label: 'A', props: { bad: 1 } }],
      edges: [],
    }),
    null
  );
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [],
      edges: [{ id: 'e1', from: 'a', p: 'rel', to: 'b', evidence: 'bad' }],
    }),
    null
  );
  const valid = validateClaimGraph({
    version: 1,
    nodes: [{ id: 'toString', label: '__proto__' }],
    edges: [
      {
        id: 'e1',
        from: 'toString',
        p: 'rel',
        to: 'constructor',
        evidence: [2, 0],
      },
    ],
  });
  assert.ok(valid);
  assert.deepEqual(valid.index.out.toString, ['e1']);
  assert.deepEqual(valid.index.in.constructor, ['e1']);
});
