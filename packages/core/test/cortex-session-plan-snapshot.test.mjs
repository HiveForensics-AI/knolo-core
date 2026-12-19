import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  CortexError,
  askCortex,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';
import {
  compileCegSource,
  createCegSource,
} from '../dist/experimental/kar/authoring/index.js';

const encoder = new TextEncoder();

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 'cortex-session-plan-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Enterprise customers may not cancel without notice.'),
        meta: { source: 'contract.md', namespace: 'legal' },
      },
    ],
  });
  const built = createCegSource()
    .concept('contract', { label: 'Enterprise contract' })
    .concept('cancel', { label: 'Cancellation' })
    .evidence('clause', { source: 'contract.md', namespace: 'legal' })
    .relation('contract', 'prohibits', 'cancel')
    .bind('cancel', { evidence: 'clause', requirements: ['cancel-barred'] })
    .requirement('cancel-barred')
    .build();
  const compiled = compileCegSource({ source: built.source, image: image.bytes });
  assert.equal(compiled.ok, true);
  const plan = {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { prohibits: 'F_O' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: [], F_O: ['cancel-barred'], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '1', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 8,
      maxClosureNodes: 32,
      maxClosureEdges: 32,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 16,
    },
    lexical: null,
  };
  return { image, graph: compiled.bytes, plan };
}

test('createCortexSession snapshots plan so caller mutation cannot diverge plan and planDigest', async () => {
  const { image, graph, plan } = makeFixture();
  const session = await createCortexSession({
    image: image.bytes,
    graph,
    plan,
  });

  // Mutate the caller's plan object after session creation.
  plan.depth = 5;
  plan.requirements.F_O.push('mutated-requirement');

  const answer = await askCortex(session, {
    question: 'Does the contract prohibit cancel?',
    mode: 'prove_or_abstain',
  });
  const verified = await verifyCortexAnswer({
    image: image.bytes,
    graph,
    question: answer.question,
    result: answer,
  });
  assert.equal(verified.ok, true, verified.message);
  assert.equal(session.plan.depth, 2);
  assert.deepEqual(session.plan.requirements.F_O, ['cancel-barred']);
});

test('createCortexSession rejects circular, BigInt, function, and symbol plans with CortexError', async () => {
  const { image } = makeFixture();
  const cyclic = {};
  cyclic.self = cyclic;

  for (const [label, badPlan] of [
    ['circular object', cyclic],
    ['BigInt value', { depth: 1n }],
    ['function plan', () => {}],
    ['symbol plan', Symbol('plan')],
    ['nested function', { nested: () => {} }],
  ]) {
    await assert.rejects(
      () => createCortexSession({ image: image.bytes, plan: badPlan }),
      (error) => {
        assert.ok(error instanceof CortexError, `${label}: expected CortexError`);
        assert.equal(error.code, 'CORTEX_KAR_UNBOUND', label);
        assert.equal(error.path, 'plan', label);
        return true;
      }
    );
  }
});
