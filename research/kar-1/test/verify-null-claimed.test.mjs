import assert from 'node:assert/strict';
import test from 'node:test';
import { verify } from '../dist/index.js';
import { makeImage, makeGraph, makePlan, bind } from './support.mjs';

test('verify returns ok:false for a null claimed result instead of throwing', () => {
  const image = makeImage([{ id: 'e1', text: 'the booking stays committed' }]);
  const graph = makeGraph(image.knowledgeRoot, {
    nodes: ['anchor'],
    relations: [],
    bindings: [bind('b1', 'anchor', 'e1', [])],
  });
  const plan = makePlan();
  const result = verify(image, graph, 'booking', plan, null);
  assert.equal(result.ok, false);
});
