import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareGraph, prepareImage } from '../dist/graph.js';

const ROOT = 'sha256-' + 'a'.repeat(64);
function validGraph(bindingOverrides = {}) {
  return {
    version: 1,
    knowledgeRoot: ROOT,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }],
    relations: [],
    bindings: [{ id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: ['req-1'], ...bindingOverrides }],
  };
}

test('prepareImage and prepareGraph reject non-plain objects, sparse arrays, -0/unsafe authority, and invalid dates', () => {
  assert.notEqual(prepareImage({ version: 1, evidence: [{ id: 'e1', text: 'hello' }] }), null);
  assert.equal(prepareImage(new Date()), null);
  assert.equal(prepareImage({ version: 1, evidence: new Array(1) }), null);
  assert.notEqual(prepareGraph(validGraph({ authority: 10, validFrom: '2026-01-01', validUntil: '2026-12-31' })), null);
  assert.equal(prepareGraph(new Map()), null);
  assert.equal(prepareGraph(validGraph({ authority: -0 })), null);
  assert.equal(prepareGraph(validGraph({ authority: Number.MAX_SAFE_INTEGER + 1 })), null);
  assert.equal(prepareGraph(validGraph({ validFrom: '2026-02-30' })), null);
  assert.equal(prepareGraph(validGraph({ validUntil: '2026-04-31' })), null);
  assert.equal(prepareGraph(validGraph({ requirements: new Array(1) })), null);
});
