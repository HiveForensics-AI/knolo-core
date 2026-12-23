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
  const revokedPreds = Proxy.revocable(['is'], {});
  revokedPreds.revoke();
  assert.throws(
    () =>
      expandQueryWithGraph(pack, 'alpha', { predicates: revokedPreds.proxy }),
    /predicates option must be an array of strings/
  );
  assert.throws(
    () => expandQueryWithGraph(pack, 'alpha', { predicates: 'not-array' }),
    /predicates option must be an array of strings/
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

  const strippedErrOpts = Object.assign(
    Object.setPrototypeOf(new Error('opts'), null),
    { [Symbol.toStringTag]: 'Object', maxExtraTerms: 2 }
  );
  assert.throws(
    () => expandQueryWithGraph(pack, 'alpha', strippedErrOpts),
    TypeError
  );

  const definedAsPack = samplePack({
    version: 1,
    nodes: [
      { id: 'n1', label: 'knolo' },
      { id: 'n2', label: 'deterministic engine' },
    ],
    edges: [{ id: 'e1', from: 'n1', p: 'defined_as', to: 'n2', evidence: [0] }],
    index: {
      labelToId: { knolo: 'n1' },
      out: { n1: ['e1'] },
      in: { n2: ['e1'] },
    },
  });
  assert.equal(
    expandQueryWithGraph(definedAsPack, 'knolo', { maxExtraTerms: 5 }),
    'knolo deterministic engine'
  );
});
