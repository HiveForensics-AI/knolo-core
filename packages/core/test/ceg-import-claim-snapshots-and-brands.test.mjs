import assert from 'node:assert/strict';
import test from 'node:test';

import { importClaimGraph } from '../dist/experimental/kar/authoring/import-claim.js';

function attachProps(target, props, proto = null) {
  Object.setPrototypeOf(target, proto);
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

const VALID_GRAPH = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
  ],
  edges: [{ from: 'a', p: 'rel', to: 'b', evidence: ['0'] }],
};

test('importClaimGraph rejects exotic built-ins for input, options, nodes, edges, and selectors', () => {
  const exoticGraph = attachProps(new Map(), VALID_GRAPH);
  assert.equal(importClaimGraph(exoticGraph).ok, false);

  const exoticOptions = attachProps(new Date(), {});
  assert.equal(importClaimGraph(VALID_GRAPH, exoticOptions).ok, false);

  const exoticNode = attachProps(
    new Error('boom'),
    { id: 'a', label: 'A' },
    Object.prototype
  );
  Object.defineProperty(exoticNode, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });
  assert.equal(
    importClaimGraph({ ...VALID_GRAPH, nodes: [exoticNode] }).ok,
    false
  );

  const exoticSelector = attachProps(new Set(), { objectId: 'obj-1' });
  assert.equal(
    importClaimGraph(VALID_GRAPH, { blockEvidence: { 0: exoticSelector } }).ok,
    false
  );
});

test('importClaimGraph reads fields once and rejects sparse or length-mutating arrays', () => {
  let idReads = 0;
  const node = {
    get id() {
      idReads += 1;
      return 'a';
    },
    label: 'A',
  };
  const ok = importClaimGraph({ version: 1, nodes: [node], edges: [] });
  assert.equal(ok.ok, true);
  assert.equal(idReads, 1);

  // eslint-disable-next-line no-sparse-arrays
  const sparseNodes = [{ id: 'a' }, ,];
  assert.equal(
    importClaimGraph({ version: 1, nodes: sparseNodes, edges: [] }).ok,
    false
  );

  const mutatingEdges = [
    { from: 'a', p: 'rel', to: 'b' },
    { from: 'b', p: 'rel', to: 'a' },
  ];
  Object.defineProperty(mutatingEdges, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutatingEdges.length = 1;
      return { from: 'a', p: 'rel', to: 'b' };
    },
  });
  assert.equal(
    importClaimGraph({
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: mutatingEdges,
    }).ok,
    false
  );
});
