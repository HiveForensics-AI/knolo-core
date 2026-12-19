import test from 'node:test';
import assert from 'node:assert/strict';
import { closeFrontiers } from '../dist/experimental/kar/closure.js';

function makeGraph(overrides = {}) {
  return {
    version: 1,
    knowledgeRoot: 'sha256-' + '0'.repeat(64),
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }, { id: 'n2' }],
    relations: [{ id: 'r1', from: 'n1', relation: 'supports', to: 'n2' }],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n2',
        evidenceId: 'e1',
        requirements: ['req1'],
        authority: 5,
      },
    ],
    ...overrides,
  };
}

function makePlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'n1' }] },
    frontierMap: { supports: 'F_S' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: ['req1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-12-19',
    minAuthority: 3,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 10,
      maxCoverVisits: 100,
    },
    lexical: null,
    ...overrides,
  };
}

test('closeFrontiers rejects non-array, spoofed, sparse, and mutating-Proxy graph.nodes and graph.relations', () => {
  let spoofedMapCalled = false;
  const spoofedNodes = {
    map() {
      spoofedMapCalled = true;
      return [];
    },
  };
  assert.throws(
    () =>
      closeFrontiers(makeGraph({ nodes: spoofedNodes }), makePlan(), ['n1']),
    /graph\.nodes must be an array/i
  );
  assert.equal(spoofedMapCalled, false);

  assert.throws(
    () =>
      closeFrontiers(
        makeGraph({
          relations: new Set([
            { id: 'r1', from: 'n1', relation: 'supports', to: 'n2' },
          ]),
        }),
        makePlan(),
        ['n1']
      ),
    /graph\.relations must be an array/i
  );

  const sparseNodes = [];
  sparseNodes.length = 1;
  assert.throws(
    () => closeFrontiers(makeGraph({ nodes: sparseNodes }), makePlan(), ['n1']),
    /graph\.nodes must not contain sparse holes/i
  );

  const sparseRelations = [];
  sparseRelations.length = 1;
  assert.throws(
    () =>
      closeFrontiers(makeGraph({ relations: sparseRelations }), makePlan(), [
        'n1',
      ]),
    /graph\.relations must not contain sparse holes/i
  );

  const negZeroRelations = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      closeFrontiers(makeGraph({ relations: negZeroRelations }), makePlan(), [
        'n1',
      ]),
    /graph\.relations has an invalid length/i
  );

  let nodeLenReads = 0;
  const mutatingNodes = new Proxy([{ id: 'n1' }], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        nodeLenReads += 1;
        return nodeLenReads === 1 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      closeFrontiers(makeGraph({ nodes: mutatingNodes }), makePlan(), ['n1']),
    /graph\.nodes length mutated/i
  );
});

test('closeFrontiers rejects malformed or prototype-inherited graph.nodes and graph.relations elements', () => {
  assert.throws(
    () => closeFrontiers(makeGraph({ nodes: [null] }), makePlan(), ['n1']),
    /graph\.nodes\[0\] must be a plain object/i
  );
  assert.throws(
    () =>
      closeFrontiers(makeGraph({ nodes: [{ id: 123 }] }), makePlan(), ['n1']),
    /graph\.nodes\[0\]\.id must be a string/i
  );

  const inheritedNode = Object.create({ id: 'n1' });
  assert.throws(
    () =>
      closeFrontiers(makeGraph({ nodes: [inheritedNode] }), makePlan(), ['n1']),
    /graph\.nodes\[0\] must be a plain object/i
  );

  assert.throws(
    () => closeFrontiers(makeGraph({ relations: ['bad'] }), makePlan(), ['n1']),
    /graph\.relations\[0\] must be a plain object/i
  );
  assert.throws(
    () =>
      closeFrontiers(
        makeGraph({
          relations: [{ id: 'r1', from: 'n1', relation: 'supports', to: 42 }],
        }),
        makePlan(),
        ['n1']
      ),
    /graph\.relations\[0\]\.to must be a string/i
  );
});

test('closeFrontiers reads graph.nodes, graph.relations, and relation fields once without TOCTOU', () => {
  let relationFieldReads = 0;
  const rel = { id: 'r1', from: 'n1', to: 'n2' };
  Object.defineProperty(rel, 'relation', {
    enumerable: true,
    get() {
      relationFieldReads += 1;
      return relationFieldReads === 1 ? 'supports' : 'unmapped';
    },
  });
  let relationsArrayReads = 0;
  const base = makeGraph();
  const graph = {
    version: base.version,
    knowledgeRoot: base.knowledgeRoot,
    provenance: base.provenance,
    nodes: base.nodes,
    bindings: base.bindings,
  };
  Object.defineProperty(graph, 'relations', {
    enumerable: true,
    get() {
      relationsArrayReads += 1;
      return relationsArrayReads === 1 ? [rel] : [];
    },
  });

  const outcome = closeFrontiers(graph, makePlan(), ['n1']);
  assert.equal(outcome.ok, true);
  assert.equal(relationsArrayReads, 1);
  assert.equal(relationFieldReads, 1);
  assert.deepEqual(outcome.frontiers.F_S, ['e1']);
});
