import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalEvidence,
  validateClaimGraph,
} from '../dist/graph/claim_graph.js';

test('canonicalEvidence handles huge sparse arrays in O(populated) time and catches mid-loop Proxy revocation', () => {
  const hugeSparse = [];
  hugeSparse[20_000_000] = 7;

  const start = performance.now();
  const result = canonicalEvidence(hugeSparse);
  const elapsedMs = performance.now() - start;

  assert.deepEqual(result, [7]);
  assert.ok(
    elapsedMs < 150,
    `expected O(1) sparse canonicalEvidence, took ${elapsedMs.toFixed(1)}ms`
  );

  const emptyHuge = new Array(20_000_000);
  const startEmpty = performance.now();
  assert.deepEqual(canonicalEvidence(emptyHuge), []);
  assert.ok(performance.now() - startEmpty < 150);

  let revokeMidLoop;
  const revocable = Proxy.revocable([1, 2, 3], {
    get(target, prop, receiver) {
      if (prop === '1') {
        revokeMidLoop();
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  revokeMidLoop = revocable.revoke;
  assert.deepEqual(canonicalEvidence(revocable.proxy), []);

  let lenReads = 0;
  const mutatingLen = new Proxy([1, 2], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads > 2 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.deepEqual(canonicalEvidence(mutatingLen), []);
});

test('validateClaimGraph rejects sparse edge evidence in O(1), -0 evidence, non-integer evidence, and mid-loop Proxy revocation', () => {
  const hugeSparseEvidence = [];
  hugeSparseEvidence[20_000_000] = 1;

  const start = performance.now();
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [],
      edges: [
        {
          id: 'e1',
          from: 'n1',
          p: 'supports',
          to: 'n2',
          evidence: hugeSparseEvidence,
        },
      ],
    }),
    null
  );
  const elapsedMs = performance.now() - start;
  assert.ok(
    elapsedMs < 150,
    `expected O(1) sparse edge evidence rejection, took ${elapsedMs.toFixed(1)}ms`
  );

  const holeyEvidence = [1, , 3];
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [],
      edges: [
        {
          id: 'e1',
          from: 'n1',
          p: 'supports',
          to: 'n2',
          evidence: holeyEvidence,
        },
      ],
    }),
    null
  );

  for (const badEvidence of [
    [-0],
    [0, -0],
    [-1],
    [1.5],
    [Number.NaN],
    [Number.POSITIVE_INFINITY],
    [Number.MAX_SAFE_INTEGER + 1],
    ['1'],
  ]) {
    assert.equal(
      validateClaimGraph({
        version: 1,
        nodes: [],
        edges: [
          {
            id: 'e1',
            from: 'n1',
            p: 'supports',
            to: 'n2',
            evidence: badEvidence,
          },
        ],
      }),
      null,
      `expected rejection for evidence ${JSON.stringify(badEvidence)}`
    );
  }

  let revokeEvidence;
  const midLoopEvidence = Proxy.revocable([1, 2], {
    get(target, prop, receiver) {
      if (prop === '1') {
        revokeEvidence();
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  revokeEvidence = midLoopEvidence.revoke;
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [],
      edges: [
        {
          id: 'e1',
          from: 'n1',
          p: 'supports',
          to: 'n2',
          evidence: midLoopEvidence.proxy,
        },
      ],
    }),
    null
  );

  let evLenReads = 0;
  const negZeroLenEvidence = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        evLenReads += 1;
        return evLenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [],
      edges: [
        {
          id: 'e1',
          from: 'n1',
          p: 'supports',
          to: 'n2',
          evidence: negZeroLenEvidence,
        },
      ],
    }),
    null
  );

  const valid = validateClaimGraph({
    version: 1,
    nodes: [{ id: 'n1', label: 'A' }],
    edges: [
      { id: 'e1', from: 'n1', p: 'supports', to: 'n1', evidence: [2, 0, 2] },
    ],
  });
  assert.ok(valid);
  assert.deepEqual(valid.edges[0].evidence, [0, 2]);
});

test('validateClaimGraph rejects prototype-stripped URL and URLSearchParams nodes/edges', () => {
  const strippedUrl = Object.assign(
    Object.setPrototypeOf(new URL('https://example.test'), null),
    { id: 'n1', label: 'alpha' }
  );
  const strippedParams = Object.assign(
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    { id: 'n1', label: 'alpha' }
  );
  for (const exotic of [strippedUrl, strippedParams]) {
    assert.equal(
      validateClaimGraph({ version: 1, nodes: [exotic], edges: [] }),
      null
    );
  }
});
