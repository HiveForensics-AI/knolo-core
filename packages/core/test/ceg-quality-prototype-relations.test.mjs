import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectCegQuality } from '../dist/experimental/kar/authoring/index.js';

test('inspectCegQuality keeps relationTypeDistribution off Object.prototype keys', () => {
  const graph = {
    version: 1,
    knowledgeRoot: `sha256-${'a'.repeat(64)}`,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }, { id: 'n2' }],
    relations: [
      { id: 'r1', from: 'n1', relation: 'toString', to: 'n2' },
      { id: 'r2', from: 'n1', relation: 'constructor', to: 'n2' },
      { id: 'r3', from: 'n1', relation: '__proto__', to: 'n2' },
      { id: 'r4', from: 'n1', relation: 'supports', to: 'n2' },
      { id: 'r5', from: 'n2', relation: 'supports', to: 'n1' },
    ],
    bindings: [],
  };

  const inspected = inspectCegQuality(graph);
  assert.equal(inspected.ok, true);
  const dist = inspected.quality.relationTypeDistribution;
  assert.equal(Object.prototype.hasOwnProperty.call(dist, 'toString'), true);
  assert.equal(dist.toString, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(dist, 'constructor'), true);
  assert.equal(dist.constructor, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(dist, '__proto__'), true);
  assert.equal(Object.getOwnPropertyDescriptor(dist, '__proto__')?.value, 1);
  assert.equal(dist.supports, 2);
});
