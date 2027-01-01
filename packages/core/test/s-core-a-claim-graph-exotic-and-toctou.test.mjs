import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalEvidence,
  validateClaimGraph,
} from '../dist/graph/claim_graph.js';

function makeExotics(fields) {
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), fields);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const customProto = Object.create(null, {
    [Symbol.toStringTag]: { value: 'Object', configurable: true },
  });
  const protoTagSpoofedError = Object.assign(
    Object.setPrototypeOf(new Error('x'), customProto),
    fields
  );
  const argsObj = (function () {
    return Object.assign(arguments, fields);
  })();
  const strippedMap = Object.assign(Object.setPrototypeOf(new Map(), null), fields);
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    fields
  );
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  return [
    strippedError,
    tagSpoofedError,
    protoTagSpoofedError,
    argsObj,
    strippedMap,
    strippedWeakRef,
    revoked.proxy,
  ];
}

test('validateClaimGraph rejects prototype-stripped Errors, tag-spoofed Errors, arguments, exotic built-ins, and revoked proxies', () => {
  const validGraph = {
    version: 1,
    nodes: [{ id: 'n1', label: 'alpha' }],
    edges: [{ id: 'e1', from: 'n1', p: 'is', to: 'n1' }],
  };

  for (const bad of makeExotics(validGraph)) {
    assert.equal(validateClaimGraph(bad), null);
  }
  for (const badNode of makeExotics({ id: 'n1', label: 'alpha' })) {
    assert.equal(
      validateClaimGraph({ version: 1, nodes: [badNode], edges: [] }),
      null
    );
  }
  for (const badProps of makeExotics({ k: 'v' })) {
    assert.equal(
      validateClaimGraph({
        version: 1,
        nodes: [{ id: 'n1', label: 'alpha', props: badProps }],
        edges: [],
      }),
      null
    );
  }
  for (const badEdge of makeExotics({ id: 'e1', from: 'n1', p: 'is', to: 'n1' })) {
    assert.equal(
      validateClaimGraph({ version: 1, nodes: [], edges: [badEdge] }),
      null
    );
  }
});

test('validateClaimGraph snapshots each own property once, rejects -0 ts, and aborts on mid-iteration array length mutation', () => {
  let nodesReads = 0;
  let idReads = 0;
  let tsReads = 0;

  const node = {};
  Object.defineProperties(node, {
    id: {
      enumerable: true,
      get() {
        idReads += 1;
        return idReads === 1 ? 'n1' : { forged: true };
      },
    },
    label: { enumerable: true, value: 'Alpha' },
  });

  const edge = {};
  Object.defineProperties(edge, {
    id: { enumerable: true, value: 'e1' },
    from: { enumerable: true, value: 'n1' },
    p: { enumerable: true, value: 'rel' },
    to: { enumerable: true, value: 'n1' },
    ts: {
      enumerable: true,
      get() {
        tsReads += 1;
        return tsReads === 1 ? 100 : 'bad';
      },
    },
  });

  const graph = { version: 1, edges: [edge] };
  Object.defineProperty(graph, 'nodes', {
    enumerable: true,
    get() {
      nodesReads += 1;
      return nodesReads === 1 ? [node] : 'corrupted';
    },
  });

  const parsed = validateClaimGraph(graph);
  assert.ok(parsed);
  assert.equal(nodesReads, 1);
  assert.equal(idReads, 1);
  assert.equal(tsReads, 1);
  assert.equal(parsed.nodes[0].id, 'n1');
  assert.equal(parsed.edges[0].ts, 100);

  // -0 timestamp must be rejected.
  assert.equal(
    validateClaimGraph({
      version: 1,
      nodes: [],
      edges: [{ id: 'e1', from: 'a', p: 'rel', to: 'b', ts: -0 }],
    }),
    null
  );

  // Mid-iteration length mutation of nodes array must fail closed.
  const mutNodes = [{ id: 'n1', label: 'a' }, { id: 'n2', label: 'b' }];
  Object.defineProperty(mutNodes, 1, {
    enumerable: true,
    get() {
      mutNodes.length = 1;
      return { id: 'n2', label: 'b' };
    },
  });
  assert.equal(
    validateClaimGraph({ version: 1, nodes: mutNodes, edges: [] }),
    null
  );

  // Unsafe integers are ignored by canonicalEvidence and revoked proxies return [].
  assert.deepEqual(canonicalEvidence([1, Number.MAX_SAFE_INTEGER + 1, 2]), [1, 2]);
  const revokedArr = Proxy.revocable([1, 2], {});
  revokedArr.revoke();
  assert.deepEqual(canonicalEvidence(revokedArr.proxy), []);
});
