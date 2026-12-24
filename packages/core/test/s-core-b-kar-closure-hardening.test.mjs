import assert from 'node:assert/strict';
import test from 'node:test';
import {
  closeFrontiers,
  frontierRoot,
  frontierWitnessRoot,
} from '../dist/experimental/kar/closure.js';

function makePlan() {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { supports: 'F_S' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-01-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 8,
      maxClosureNodes: 16,
      maxClosureEdges: 16,
      maxFrontierEvidence: 16,
      maxRequirementsPerFrontier: 16,
      maxEvidenceBindings: 16,
      maxCoverVisits: 64,
    },
    lexical: null,
  };
}

function makeGraph() {
  return {
    version: 1,
    knowledgeRoot: 'sha256-' + '0'.repeat(64),
    provenance: { producer: 'test' },
    nodes: [{ id: 'a' }, { id: 'b' }],
    relations: [{ id: 'r1', from: 'a', relation: 'supports', to: 'b' }],
    bindings: [
      { id: 'b1', nodeId: 'b', evidenceId: 'ev1', requirements: [] },
    ],
  };
}

test('closeFrontiers, frontierRoot, and frontierWitnessRoot reject prototype-stripped exotic built-ins', () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  const plan = makePlan();
  const graph = makeGraph();

  for (const exotic of [
    strippedError,
    argsObj,
    new Date(),
    new Map(),
    Promise.resolve(1),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    assert.throws(() => closeFrontiers(exotic, plan, ['a']));
    assert.throws(() => closeFrontiers(graph, exotic, ['a']));
    assert.throws(() => frontierRoot(exotic));
    assert.throws(() => frontierWitnessRoot([exotic]));
  }
});

test('closeFrontiers rejects sparse graph.nodes / graph.relations and avoids NUL stateKey collisions', () => {
  const plan = makePlan();
  const sparseNodes = new Array(10_000_000);
  assert.throws(() =>
    closeFrontiers({ ...makeGraph(), nodes: sparseNodes }, plan, ['a'])
  );
  const sparseRels = new Array(10_000_000);
  assert.throws(() =>
    closeFrontiers({ ...makeGraph(), relations: sparseRels }, plan, ['a'])
  );

  // Node ids containing NUL bytes must not collide with anchor/frontier state keys.
  const nulGraph = {
    version: 1,
    knowledgeRoot: 'sha256-' + '0'.repeat(64),
    provenance: { producer: 'test' },
    nodes: [{ id: 'a' }, { id: 'a\0F_S' }],
    relations: [{ id: 'r1', from: 'a', relation: 'supports', to: 'a' }],
    bindings: [
      { id: 'b1', nodeId: 'a', evidenceId: 'ev1', requirements: [] },
      { id: 'b2', nodeId: 'a\0F_S', evidenceId: 'ev2', requirements: [] },
    ],
  };
  const out = closeFrontiers(nulGraph, plan, ['a', 'a\0F_S']);
  assert.equal(out.ok, true);
  assert.deepEqual(out.frontiers.F_S, ['ev1']);
});
