import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareGraph, prepareImage } from '../dist/experimental/kar/graph.js';

function makeGraph(bindingPatch) {
  const image = prepareImage({
    version: 1,
    evidence: [{ id: 'ev-1', text: 'Refunds are available within 30 days.' }],
  });
  assert.ok(image);
  return {
    version: 1,
    knowledgeRoot: image.knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'node-1' }],
    relations: [],
    bindings: [
      {
        id: 'bind-1',
        nodeId: 'node-1',
        evidenceId: 'ev-1',
        requirements: ['req-1'],
        ...bindingPatch,
      },
    ],
  };
}

test('prepareGraph rejects unsafe integer authority and impossible calendar dates', () => {
  assert.equal(prepareGraph(makeGraph({ authority: Number.MAX_SAFE_INTEGER + 2 })), null);
  assert.equal(prepareGraph(makeGraph({ validFrom: '2026-02-30' })), null);
  assert.equal(prepareGraph(makeGraph({ validUntil: '2025-02-29' })), null);
  assert.equal(prepareGraph(makeGraph({ validUntil: '2026-04-31' })), null);
  assert.ok(prepareGraph(makeGraph({ authority: 10, validFrom: '2024-02-29', validUntil: '2026-03-31' })));
});

test('prepareGraph accepts real dates in years below 100', () => {
  // Date.UTC maps 0-99 to 1900-1999, which made these look impossible.
  assert.ok(prepareGraph(makeGraph({ validFrom: '0050-01-31' })));
  assert.ok(prepareGraph(makeGraph({ validUntil: '0099-12-31' })));
  assert.equal(prepareGraph(makeGraph({ validFrom: '0050-02-30' })), null);
});
