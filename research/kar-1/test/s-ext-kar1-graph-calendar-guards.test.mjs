import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareGraph, prepareImage } from '../dist/graph.js';

const ROOT = `sha256-${'a'.repeat(64)}`;

function baseGraph(bindingOverrides = {}) {
  return {
    version: 1,
    knowledgeRoot: ROOT,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }],
    relations: [],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: [],
        ...bindingOverrides,
      },
    ],
  };
}

test('prepareGraph rejects impossible calendar dates, inverted validity windows, unsafe authority, and -0', () => {
  assert.notEqual(prepareGraph(baseGraph({ validFrom: '2024-02-29', validUntil: '2025-03-01' })), null);

  for (const badDate of ['2026-02-30', '2025-02-29', '2026-13-01', '2026-00-10', '2026-04-31']) {
    assert.equal(prepareGraph(baseGraph({ validFrom: badDate })), null, badDate);
    assert.equal(prepareGraph(baseGraph({ validUntil: badDate })), null, badDate);
  }
  assert.equal(prepareGraph(baseGraph({ validFrom: '2026-06-01', validUntil: '2026-06-01' })), null);
  assert.equal(prepareGraph(baseGraph({ validFrom: '2026-07-01', validUntil: '2026-06-01' })), null);

  assert.equal(prepareGraph(baseGraph({ authority: 1e20 })), null);
  assert.equal(prepareGraph(baseGraph({ authority: -0 })), null);
});

test('prepareImage and prepareGraph reject exotic built-ins and sparse arrays', () => {
  const strippedErr = Object.assign(Object.setPrototypeOf(new Error('x'), null), {
    version: 1,
    evidence: [],
  });
  assert.equal(prepareImage(strippedErr), null);
  assert.equal(prepareImage(Object.assign(new Date(), { version: 1, evidence: [] })), null);

  const sparseProto = Object.create(Array.prototype);
  sparseProto[0] = { id: 'e1', text: 'x' };
  const sparseEv = Object.setPrototypeOf([, ], sparseProto);
  assert.equal(prepareImage({ version: 1, evidence: sparseEv }), null);

  const sparseNodesProto = Object.create(Array.prototype);
  sparseNodesProto[0] = { id: 'n1' };
  const sparseNodes = Object.setPrototypeOf([, ], sparseNodesProto);
  assert.equal(prepareGraph({ ...baseGraph(), nodes: sparseNodes }), null);

  const imageFields = { version: 1, evidence: [] };
  const graphFields = baseGraph();
  const makeStrippedExotics = (fields) => {
    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    return [
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), fields),
      Object.assign(Object.setPrototypeOf(new FinalizationRegistry(() => {}), null), fields),
      Object.assign(Object.setPrototypeOf(Promise.resolve(), null), fields),
      Object.assign(Object.setPrototypeOf(rejected, null), fields),
    ];
  };
  for (const exotic of makeStrippedExotics(imageFields)) {
    assert.equal(prepareImage(exotic), null);
  }
  for (const exotic of makeStrippedExotics(graphFields)) {
    assert.equal(prepareGraph(exotic), null);
  }

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(prepareImage(revoked.proxy), null);
  assert.equal(prepareImage({ version: 1, evidence: revoked.proxy }), null);
  assert.equal(prepareGraph(revoked.proxy), null);
  assert.equal(prepareGraph({ ...baseGraph(), nodes: revoked.proxy }), null);
});
