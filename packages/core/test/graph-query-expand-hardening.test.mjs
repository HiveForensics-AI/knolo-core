import assert from 'node:assert/strict';
import test from 'node:test';
import { expandQueryWithGraph } from '../dist/graph/query_expand.js';

function samplePack(claimGraph) {
  return { claimGraph };
}

test('expandQueryWithGraph guards out-index prototype lookups', () => {
  const pack = samplePack({
    version: 1,
    nodes: [
      { id: 'toString', label: 'alpha' },
      { id: 'constructor', label: 'beta' },
      { id: 'target', label: 'gamma delta' },
    ],
    edges: [
      { id: 'e1', from: 'toString', p: 'is', to: 'target', evidence: [0] },
    ],
    index: {
      labelToId: { alpha: 'toString', beta: 'constructor' },
      out: {},
      in: {},
    },
  });
  assert.equal(expandQueryWithGraph(pack, 'alpha beta'), 'alpha beta');
});

test('expandQueryWithGraph validates options and rejects NaN or non-plain opts', () => {
  const pack = samplePack({
    version: 1,
    nodes: [
      { id: 'n1', label: 'alpha' },
      { id: 'n2', label: 'one two three' },
    ],
    edges: [{ id: 'e1', from: 'n1', p: 'is', to: 'n2', evidence: [0] }],
    index: {
      labelToId: { alpha: 'n1' },
      out: { n1: ['e1'] },
      in: { n2: ['e1'] },
    },
  });
  for (const maxExtraTerms of [NaN, Infinity, -Infinity, 1.5, -0, '2']) {
    assert.throws(
      () => expandQueryWithGraph(pack, 'alpha', { maxExtraTerms }),
      RangeError
    );
  }
  assert.throws(() => expandQueryWithGraph(pack, 'alpha', null), TypeError);
  assert.throws(() => expandQueryWithGraph(pack, 123), TypeError);
  const sparse = [];
  sparse.length = 1;
  assert.throws(
    () => expandQueryWithGraph(pack, 'alpha', { predicates: sparse }),
    TypeError
  );
  const inherited = Object.create({ maxExtraTerms: 1, predicates: ['other'] });
  assert.throws(
    () => expandQueryWithGraph(pack, 'alpha', inherited),
    TypeError
  );
  assert.equal(
    expandQueryWithGraph(pack, 'alpha', { maxExtraTerms: 0 }),
    'alpha one'
  );
  assert.equal(
    expandQueryWithGraph(pack, 'alpha', Object.create(null)),
    'alpha one three two'
  );
});
