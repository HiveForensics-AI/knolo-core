import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileDocuments,
  projectProductionGraph,
  relationCounts,
} from '../src/compile.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('compileDocuments validates arguments, guards sparse/mutating/revoked inputs, and sorts deterministically by code unit', () => {
  assert.throws(() => compileDocuments([], null), TypeError);
  assert.throws(() => compileDocuments('not-array', tokenize), TypeError);

  const hugeSparse = [];
  hugeSparse[10_000_000] = {
    id: 'x',
    heading: '',
    text: 'Cancellation is prohibited.',
  };
  const t0 = Date.now();
  assert.throws(() => compileDocuments(hugeSparse, tokenize), TypeError);
  assert.ok(Date.now() - t0 < 500, 'huge sparse documents must fail in O(1)');

  const mutatingDocs = [
    { id: 'x', heading: '', text: 'Cancellation is prohibited.' },
  ];
  Object.defineProperty(mutatingDocs, 0, {
    enumerable: true,
    get() {
      mutatingDocs.push({ id: 'y', heading: '', text: 'ok' });
      return { id: 'x', heading: '', text: 'Cancellation is prohibited.' };
    },
  });
  assert.throws(() => compileDocuments(mutatingDocs, tokenize), TypeError);

  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  assert.throws(() => compileDocuments(revoked.proxy, tokenize), TypeError);

  const sparseTokens = new Array(2);
  sparseTokens[0] = { term: 'cancel' };
  assert.throws(
    () =>
      compileDocuments(
        [{ id: 'd1', heading: '', text: 'Cancellation is prohibited.' }],
        () => sparseTokens
      ),
    TypeError
  );

  const strippedDate = Object.setPrototypeOf(new Date(0), Object.prototype);
  const out = compileDocuments(
    [
      null,
      strippedDate,
      { id: 'b', heading: '', text: 'Cancellation is prohibited.' },
      { id: 'A', heading: '', text: 'Cancellation is prohibited.' },
    ],
    tokenize
  );
  assert.equal(out.claims.length, 2);
  assert.ok(out.claims[0].id.startsWith('c:A:'));
  assert.ok(out.claims[1].id.startsWith('c:b:'));
});

test('projectProductionGraph ignores inherited docIds, guards sparse/revoked inputs, and relationCounts avoids Object.prototype collisions', () => {
  const inheritedDocIds = Object.create({ 0: 'leaked-doc' });
  const projected = projectProductionGraph(
    {
      nodes: [null, { id: 'n1', label: 'a' }, { id: 'n2', label: 'b' }],
      edges: [null, { id: 'e1', from: 'n1', to: 'n2', p: 'is', evidence: [0] }],
    },
    inheritedDocIds
  );
  assert.equal(projected.claims.length, 0);

  const hugeSparseNodes = [];
  hugeSparseNodes[10_000_000] = { id: 'n1', label: 'a' };
  const t0 = Date.now();
  assert.throws(
    () => projectProductionGraph({ nodes: hugeSparseNodes, edges: [] }, {}),
    TypeError
  );
  assert.ok(Date.now() - t0 < 500, 'huge sparse nodes must fail in O(1)');

  const hugeSparseEdges = [];
  hugeSparseEdges[10_000_000] = { relation: 'supports' };
  const t1 = Date.now();
  assert.throws(() => relationCounts({ edges: hugeSparseEdges }), TypeError);
  assert.ok(Date.now() - t1 < 500, 'huge sparse edges must fail in O(1)');

  const revokedGraph = Proxy.revocable({}, {});
  revokedGraph.revoke();
  assert.throws(
    () => projectProductionGraph(revokedGraph.proxy, {}),
    TypeError
  );
  assert.throws(() => relationCounts(revokedGraph.proxy), TypeError);

  const counts = relationCounts({
    edges: [
      { relation: 'toString' },
      { relation: 'constructor' },
      { relation: '__proto__' },
      { relation: 'toString' },
    ],
  });
  assert.equal(counts.toString, 2);
  assert.equal(counts.constructor, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(counts, '__proto__'), true);
  assert.equal(counts['__proto__'], 1);
  assert.equal(Object.getPrototypeOf(counts), Object.prototype);
});
