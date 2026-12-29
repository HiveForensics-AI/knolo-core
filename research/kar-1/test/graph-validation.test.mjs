import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareGraph } from '../dist/graph.js';

const ROOT = 'sha256-' + 'a'.repeat(64);

function makeGraph(binding) {
  return {
    version: 1,
    knowledgeRoot: ROOT,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n' }],
    relations: [],
    bindings: [binding],
  };
}

test('prepareGraph rejects an unsafe integer authority', () => {
  const graph = makeGraph({
    id: 'b',
    nodeId: 'n',
    evidenceId: 'e',
    requirements: [],
    authority: 9007199254740993,
  });
  assert.equal(prepareGraph(graph), null);
});

test('prepareGraph rejects impossible calendar dates', () => {
  for (const validFrom of ['2024-13-45', '2024-02-30', '2023-02-29']) {
    const graph = makeGraph({
      id: 'b',
      nodeId: 'n',
      evidenceId: 'e',
      requirements: [],
      validFrom,
    });
    assert.equal(prepareGraph(graph), null);
  }
});

test('prepareGraph accepts a safe authority and a real date', () => {
  const graph = makeGraph({
    id: 'b',
    nodeId: 'n',
    evidenceId: 'e',
    requirements: [],
    authority: 5,
    validFrom: '2024-02-29',
  });
  const prepared = prepareGraph(graph);
  assert.ok(prepared);
  assert.equal(prepared.bindings[0].authority, 5);
  assert.equal(prepared.bindings[0].validFrom, '2024-02-29');
});
