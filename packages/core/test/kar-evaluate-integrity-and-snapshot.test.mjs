import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  evaluateKarProjection,
  verifyKarProjection,
} from '../dist/experimental/kar/index.js';
import { evaluateBound } from '../dist/experimental/kar/evaluate.js';
import {
  prepareGraph,
  prepareImage,
  semanticRootOf,
} from '../dist/experimental/kar/graph.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');

function makeFixture() {
  const prepared = prepareImage({
    version: 1,
    evidence: [{ id: 'ev1', text: 'Clause permits termination with notice.' }],
  });
  const graph = prepareGraph({
    version: 1,
    knowledgeRoot: prepared.knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }, { id: 'n2' }],
    relations: [{ id: 'r1', from: 'n1', relation: 'supports', to: 'n2' }],
    bindings: [{ id: 'b1', nodeId: 'n2', evidenceId: 'ev1', requirements: [] }],
  });
  const plan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'n1' }] },
    frontierMap: { supports: 'F_S' },
    depth: 1,
    cardinalityBound: 2,
    coverageMode: 'nonempty',
    requirements: { F_O: [], F_S: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_O: '0', F_S: '1', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-01-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 100,
      maxClosureEdges: 100,
      maxFrontierEvidence: 100,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 100,
      maxCoverVisits: 100,
    },
    lexical: null,
  };
  return { prepared, graph, plan };
}

test('evaluateKarProjection evaluates and hashes the same single-read plan snapshot so getter TOCTOU cannot forge certificates', () => {
  const { prepared, graph, plan } = makeFixture();
  let reads = 0;
  const mutPlan = { ...plan };
  Object.defineProperty(mutPlan, 'depth', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? 0 : 1;
    },
  });

  const result = evaluateKarProjection(prepared.image, graph, 'n1', mutPlan);
  assert.equal(reads, 1);
  // Both planRoot and execution must observe depth === 0, so the certificate verifies cleanly.
  const verified = verifyKarProjection(
    prepared.image,
    graph,
    'n1',
    { ...plan, depth: 0 },
    result
  );
  assert.equal(verified.ok, true);

  // Throwing getter on planInput fails closed with PLAN_INVALID instead of crashing.
  const throwingPlan = { ...plan };
  Object.defineProperty(throwingPlan, 'depth', {
    enumerable: true,
    get() {
      throw new Error('getter failed');
    },
  });
  const failed = evaluateKarProjection(
    prepared.image,
    graph,
    'n1',
    throwingPlan
  );
  assert.equal(failed.status, 'PLAN_INVALID');

  // All frozen research/kar-1 fixtures continue to match verifyKarProjection cleanly.
  const frozen = JSON.parse(
    readFileSync(
      path.join(repo, 'research/kar-1/fixtures/expected.json'),
      'utf8'
    )
  );
  for (const row of frozen) {
    const out = evaluateKarProjection(
      row.image,
      row.graph,
      row.query,
      row.plan
    );
    const check = verifyKarProjection(
      row.image,
      row.graph,
      row.query,
      row.plan,
      out
    );
    assert.equal(check.ok, true, `${row.name}: ${check.reason}`);
  }
});

test('evaluateBound refuses forged root overrides and handles partial indexes or malformed graph elements safely', () => {
  const { prepared, graph, plan } = makeFixture();

  // Non-sha256 root overrides must not forge certificate roots.
  const forged = evaluateBound({
    prepared,
    graph,
    indexes: null,
    imageInput: prepared.image,
    graphInput: graph,
    query: 'n1',
    planInput: plan,
    knowledgeRoot: 'forged-root',
    semanticRoot: 'forged-semantic',
  });
  assert.equal(forged.status, 'SATISFIED');
  assert.equal(forged.roots.knowledgeRoot, prepared.knowledgeRoot);
  assert.equal(forged.roots.semanticRoot, semanticRootOf(graph));

  // Mismatched sha256 knowledgeRoot must not override prepared.knowledgeRoot.
  const mismatchedKr = evaluateBound({
    prepared,
    graph,
    indexes: null,
    imageInput: prepared.image,
    graphInput: graph,
    query: 'n1',
    planInput: plan,
    knowledgeRoot: 'sha256-' + 'f'.repeat(64),
  });
  assert.equal(mismatchedKr.roots.knowledgeRoot, prepared.knowledgeRoot);

  // Partial indexes missing bindingsByNode/bindingsByEvidence must fall back cleanly instead of throwing TypeError in closeFrontiers.
  const partialIndexes = evaluateBound({
    prepared,
    graph,
    indexes: {
      nodeById: new Map([['n1', { id: 'n1' }]]),
      relationsByFrom: new Map(),
    },
    imageInput: prepared.image,
    graphInput: graph,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(partialIndexes.status, 'SATISFIED');

  // Malformed graph with null node/binding elements must fail closed with GRAPH_INVALID instead of throwing TypeError.
  const badGraph = evaluateBound({
    prepared,
    graph: {
      knowledgeRoot: prepared.knowledgeRoot,
      nodes: [null],
      relations: [],
      bindings: [null],
    },
    indexes: null,
    imageInput: prepared.image,
    graphInput: null,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(badGraph.status, 'GRAPH_INVALID');
});

test('evaluateBound fails closed with GRAPH_INVALID on revoked Proxy nodes, bindings, requirements, prepared, and indexes', () => {
  const { prepared, graph, plan } = makeFixture();
  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();

  const rNodes = evaluateBound({
    prepared,
    graph: {
      knowledgeRoot: prepared.knowledgeRoot,
      nodes: revokedArr,
      relations: [],
      bindings: [],
    },
    indexes: null,
    imageInput: prepared.image,
    graphInput: null,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(rNodes.status, 'GRAPH_INVALID');

  const rNodeElem = evaluateBound({
    prepared,
    graph: {
      knowledgeRoot: prepared.knowledgeRoot,
      nodes: [revokedObj],
      relations: [],
      bindings: [],
    },
    indexes: null,
    imageInput: prepared.image,
    graphInput: null,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(rNodeElem.status, 'GRAPH_INVALID');

  const rBindings = evaluateBound({
    prepared,
    graph: {
      knowledgeRoot: prepared.knowledgeRoot,
      nodes: [],
      relations: [],
      bindings: revokedArr,
    },
    indexes: null,
    imageInput: prepared.image,
    graphInput: null,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(rBindings.status, 'GRAPH_INVALID');

  const rReqs = evaluateBound({
    prepared,
    graph: {
      knowledgeRoot: prepared.knowledgeRoot,
      nodes: [{ id: 'n1' }],
      relations: [],
      bindings: [
        { id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: revokedArr },
      ],
    },
    indexes: null,
    imageInput: prepared.image,
    graphInput: null,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(rReqs.status, 'GRAPH_INVALID');

  const throwingPrepared = {
    get knowledgeRoot() {
      throw new TypeError('prepared-boom');
    },
    texts: new Map(),
  };
  const rPrep = evaluateBound({
    prepared: throwingPrepared,
    graph,
    indexes: null,
    imageInput: null,
    graphInput: graph,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(rPrep.status, 'GRAPH_INVALID');

  const throwingIndexes = {
    get nodeById() {
      throw new TypeError('indexes-boom');
    },
  };
  const rIdx = evaluateBound({
    prepared,
    graph,
    indexes: throwingIndexes,
    imageInput: prepared.image,
    graphInput: graph,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(rIdx.status, 'SATISFIED');
});

test('evaluateBound rejects prototype-stripped Errors, exotic built-ins, and throwing Proxy traps in graph elements', () => {
  const { prepared, plan } = makeFixture();

  const strippedErrNode = Object.assign(
    Object.setPrototypeOf(new Error('node-err'), null),
    { id: 'n1' }
  );
  const strippedTaggedErrNode = Object.assign(
    Object.setPrototypeOf(new Error('node-err-tag'), null),
    { id: 'n1' }
  );
  Object.defineProperty(strippedTaggedErrNode, Symbol.toStringTag, {
    value: 'Object',
  });
  const dateNode = Object.assign(new Date(), { id: 'n1' });
  const strippedMapNode = Object.assign(
    Object.setPrototypeOf(new Map(), null),
    { id: 'n1' }
  );

  for (const exoticNode of [
    strippedErrNode,
    strippedTaggedErrNode,
    dateNode,
    strippedMapNode,
  ]) {
    const res = evaluateBound({
      prepared,
      graph: {
        knowledgeRoot: prepared.knowledgeRoot,
        nodes: [exoticNode],
        relations: [],
        bindings: [],
      },
      indexes: null,
      imageInput: prepared.image,
      graphInput: null,
      query: 'n1',
      planInput: plan,
    });
    assert.equal(res.status, 'GRAPH_INVALID');
  }

  const strippedErrRel = Object.assign(
    Object.setPrototypeOf(new Error('rel-err'), null),
    { id: 'r1', from: 'n1', relation: 'supports', to: 'n1' }
  );
  const resRel = evaluateBound({
    prepared,
    graph: {
      knowledgeRoot: prepared.knowledgeRoot,
      nodes: [{ id: 'n1' }],
      relations: [strippedErrRel],
      bindings: [],
    },
    indexes: null,
    imageInput: prepared.image,
    graphInput: null,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(resRel.status, 'GRAPH_INVALID');

  const strippedErrBinding = Object.assign(
    Object.setPrototypeOf(new Error('bind-err'), null),
    { id: 'b1', nodeId: 'n1', evidenceId: 'ev1', requirements: [] }
  );
  const resBind = evaluateBound({
    prepared,
    graph: {
      knowledgeRoot: prepared.knowledgeRoot,
      nodes: [{ id: 'n1' }],
      relations: [],
      bindings: [strippedErrBinding],
    },
    indexes: null,
    imageInput: prepared.image,
    graphInput: null,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(resBind.status, 'GRAPH_INVALID');

  const throwingTrapNode = new Proxy(
    { id: 'n1' },
    {
      getOwnPropertyDescriptor() {
        throw new TypeError('node-descriptor-boom');
      },
    }
  );
  const resProxy = evaluateBound({
    prepared,
    graph: {
      knowledgeRoot: prepared.knowledgeRoot,
      nodes: [throwingTrapNode],
      relations: [],
      bindings: [],
    },
    indexes: null,
    imageInput: prepared.image,
    graphInput: null,
    query: 'n1',
    planInput: plan,
  });
  assert.equal(resProxy.status, 'GRAPH_INVALID');
});
