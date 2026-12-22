import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareGraph, prepareImage } from '../dist/experimental/kar/graph.js';

function makeGraph(overrides = {}) {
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
      },
    ],
    ...overrides,
  };
}

test('prepareImage and prepareGraph reject exotic built-ins and reparented built-ins', () => {
  const exoticImage = Object.assign(new Date(), {
    version: 1,
    evidence: [{ id: 'ev-1', text: 'ok' }],
  });
  assert.equal(prepareImage(exoticImage), null);

  const reparentedGraph = Object.assign(new Map(), makeGraph());
  Object.setPrototypeOf(reparentedGraph, Object.prototype);
  assert.equal(prepareGraph(reparentedGraph), null);

  const reparentedProv = Object.assign(new Set(), { producer: 'test' });
  Object.setPrototypeOf(reparentedProv, Object.prototype);
  assert.equal(prepareGraph(makeGraph({ provenance: reparentedProv })), null);
});

test('prepareGraph rejects sparse arrays and -0 authority', () => {
  const sparseNodes = [{ id: 'node-1' }, ,];
  assert.equal(prepareGraph(makeGraph({ nodes: sparseNodes })), null);

  const sparseReqs = ['req-1', ,];
  assert.equal(
    prepareGraph(
      makeGraph({
        bindings: [
          {
            id: 'bind-1',
            nodeId: 'node-1',
            evidenceId: 'ev-1',
            requirements: sparseReqs,
          },
        ],
      })
    ),
    null
  );

  assert.equal(
    prepareGraph(
      makeGraph({
        bindings: [
          {
            id: 'bind-1',
            nodeId: 'node-1',
            evidenceId: 'ev-1',
            requirements: ['req-1'],
            authority: -0,
          },
        ],
      })
    ),
    null
  );
});
