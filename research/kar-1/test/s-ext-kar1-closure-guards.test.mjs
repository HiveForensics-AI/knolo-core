import assert from 'node:assert/strict';
import test from 'node:test';
import { closeFrontiers } from '../dist/closure.js';

function makePlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'n0' }] },
    frontierMap: { supports: 'F_S' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'nonempty',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 8,
      maxClosureEdges: 8,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 64,
    },
    lexical: null,
    ...overrides,
  };
}

test('closeFrontiers ignores Object.prototype keys in frontierMap instead of traversing toString/constructor relations', () => {
  const graph = {
    version: 1,
    knowledgeRoot: `sha256-${'0'.repeat(64)}`,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n0' }, { id: 'n1' }],
    relations: [
      { id: 'r1', from: 'n0', relation: 'toString', to: 'n1' },
      { id: 'r2', from: 'n0', relation: 'constructor', to: 'n1' },
    ],
    bindings: [
      { id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: [] },
    ],
  };

  const out = closeFrontiers(graph, makePlan(), ['n0']);
  assert.equal(out.ok, true);
  assert.equal(out.edges, 0);
  assert.deepEqual(out.frontiers.F_S, []);
});

test('closeFrontiers deduplicates anchors and fails closed on sparse anchors or NaN/negative bounds', () => {
  const graph = {
    version: 1,
    knowledgeRoot: `sha256-${'0'.repeat(64)}`,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n0' }, { id: 'n1' }],
    relations: [{ id: 'r1', from: 'n0', relation: 'supports', to: 'n1' }],
    bindings: [{ id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: [] }],
  };

  const deduped = closeFrontiers(
    graph,
    makePlan({
      bounds: {
        maxAnchorNodes: 1,
        maxClosureNodes: 2,
        maxClosureEdges: 1,
        maxFrontierEvidence: 4,
        maxRequirementsPerFrontier: 4,
        maxEvidenceBindings: 4,
        maxCoverVisits: 16,
      },
    }),
    ['n0', 'n0']
  );
  assert.equal(deduped.ok, true);
  assert.equal(deduped.edges, 1);

  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = 'n0';
  const sparseAnchors = Object.setPrototypeOf(['n0', ,], sparseProto);
  assert.equal(closeFrontiers(graph, makePlan(), sparseAnchors).ok, false);

  const { proxy: revokedAnchors, revoke: revokeAnchors } = Proxy.revocable(['n0'], {});
  revokeAnchors();
  assert.deepEqual(closeFrontiers(graph, makePlan(), revokedAnchors), { ok: false, edges: 0 });

  const { proxy: revokedPlan, revoke: revokePlan } = Proxy.revocable(makePlan(), {});
  revokePlan();
  assert.deepEqual(closeFrontiers(graph, revokedPlan, ['n0']), { ok: false, edges: 0 });

  assert.equal(
    closeFrontiers(graph, makePlan({ depth: Number.NaN }), ['n0']).ok,
    false
  );
  assert.equal(
    closeFrontiers(
      graph,
      makePlan({
        bounds: { ...makePlan().bounds, maxClosureEdges: Number.NaN },
      }),
      ['n0']
    ).ok,
    false
  );
});
