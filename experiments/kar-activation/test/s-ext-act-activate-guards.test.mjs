import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activateAll,
  expandedQuery,
  graphInventory,
  mirrorPrefixQuery,
  selfTestActivation,
  viewGraph,
} from '../src/activate.mjs';

const normalize = (s) => s.toLowerCase().replace(/_/g, ' ').trim();
const tokenize = (s) =>
  normalize(s)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('kar-activation validates arguments, avoids Object.prototype predicate collisions, and passes selfTestActivation', () => {
  selfTestActivation(tokenize, normalize);

  assert.throws(() => viewGraph({}, null, normalize), TypeError);
  assert.throws(() => mirrorPrefixQuery(null, {}, tokenize, normalize), TypeError);
  assert.throws(() => activateAll(null, {}, tokenize, normalize), TypeError);
  assert.throws(() => expandedQuery(null, ['a']), TypeError);

  const graph = {
    nodes: [
      null,
      { id: 'n1', label: 'customer policy' },
      { id: 'n2', label: 'binder manual' },
    ],
    edges: [
      null,
      { id: 'e1', from: 'n1', to: 'n2', p: 'toString' },
      { id: 'e2', from: 'n1', to: 'n2', p: 'constructor' },
    ],
  };

  const inv = graphInventory(graph);
  assert.equal(inv.predicates.toString, 1);
  assert.equal(inv.predicates.constructor, 1);

  const res = activateAll('customer policy', graph, tokenize, normalize);
  assert.equal(res.ceiling.predicates.tostring, 1);
  assert.equal(res.ceiling.predicates.constructor, 1);
  assert.equal(res.endpoint.predicates.tostring, 1);
});
