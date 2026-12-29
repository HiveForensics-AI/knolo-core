import assert from 'node:assert/strict';
import test from 'node:test';
import { closeFrontiers } from '../dist/experimental/kar/closure.js';

test('closeFrontiers rejects forged Map prototypes and Proxy-trapped indexes with TypeError', () => {
  const graph = {
    version: 1,
    knowledgeRoot: 'sha256-' + 'a'.repeat(64),
    provenance: { kind: 'test' },
    nodes: [{ id: 'n1', label: 'N1', kind: 'concept' }],
    relations: [],
    bindings: [],
  };
  const plan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'n1' }] },
    frontierMap: { supports: 'F_S' },
    depth: 1,
    cardinalityBound: 2,
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 8,
      maxClosureEdges: 8,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 100,
    },
    lexical: null,
  };

  const forgedMap = Object.create(Map.prototype);
  assert.equal(forgedMap instanceof Map, true);
  assert.throws(
    () =>
      closeFrontiers(graph, ['n1'], plan, {
        relationsByFrom: forgedMap,
        bindingsByNode: forgedMap,
        bindingsByEvidence: forgedMap,
      }),
    TypeError
  );

  const trappingProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('getPrototypeOf trap');
      },
    }
  );
  assert.throws(
    () =>
      closeFrontiers(graph, ['n1'], plan, {
        relationsByFrom: trappingProxy,
        bindingsByNode: trappingProxy,
        bindingsByEvidence: trappingProxy,
      }),
    TypeError
  );
});
