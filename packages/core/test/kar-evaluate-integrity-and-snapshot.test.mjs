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
