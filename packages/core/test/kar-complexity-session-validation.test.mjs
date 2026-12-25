import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createKarSession, inspectKarComplexity } from '../dist/kar/index.js';
import { compileCegSource, parseCegSource } from '../dist/kar/authoring/index.js';

function makeSessionAndPlan() {
  const image = createKnowledgeImageV5({
    actor: 'test',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Annual refunds stay within 30 days.'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const parsed = parseCegSource(
    JSON.stringify({
      format: 'ceg-source-1',
      concepts: { refund: {} },
      evidence: { e1: { source: 'policy.md' } },
      relations: [],
      bindings: [{ concept: 'refund', evidence: 'e1', requirements: ['r1'] }],
      requirements: ['r1'],
    })
  );
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({ source: parsed.source, image: image.bytes });
  assert.equal(compiled.ok, true);
  const session = createKarSession({ image: image.bytes, graph: compiled.sidecar });
  const plan = {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { supports: 'F_S' },
    depth: 2,
    cardinalityBound: 3,
    coverageMode: 'requirements',
    requirements: { F_S: ['r1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-15',
    minAuthority: null,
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
  };
  return { session, plan };
}

test('inspectKarComplexity fails closed on malformed or inherited sessions while preserving valid estimates', () => {
  const { session, plan } = makeSessionAndPlan();

  // Valid session continues to produce an advisory estimate cleanly.
  const ok = inspectKarComplexity(session, plan, 'refund');
  assert.equal(ok.advisory, true);
  assert.equal(ok.code, null);
  assert.equal(ok.risk, 'low');

  // Null, array, non-object, partial, and prototype-inherited sessions return KAR_GRAPH_INVALID instead of throwing.
  for (const badSession of [
    null,
    undefined,
    [],
    'session',
    {},
    Object.create(session),
    { ...session, texts: null },
    { ...session, nodeById: {} },
  ]) {
    const res = inspectKarComplexity(badSession, plan, 'refund');
    assert.equal(res.advisory, true);
    assert.equal(res.risk, 'unknown');
    assert.equal(res.code, 'KAR_GRAPH_INVALID');
  }
});
