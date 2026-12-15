import assert from 'node:assert/strict';
import test from 'node:test';
import { CortexError, createCortexSession } from '../dist/cortex/index.js';
import { evaluateCortexKar, planDigestOf } from '../dist/cortex/kar.js';
import { createKnowledgeImageV5 } from '../dist/knowledge_image_v5.js';
import { compileCegSource } from '../dist/experimental/kar/authoring/index.js';

async function buildBoundSession() {
  const image = createKnowledgeImageV5({
    actor: 'cortex-kar-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha supports beta'),
        meta: { source: 'doc-a.txt' },
      },
    ],
  });
  const compiled = compileCegSource({
    image: image.bytes,
    source: {
      format: 'ceg-source-1',
      concepts: { alpha: {} },
      evidence: { e1: { source: 'doc-a.txt' } },
      relations: [],
      bindings: [{ concept: 'alpha', evidence: 'e1', requirements: ['req-1'] }],
      requirements: ['req-1'],
    },
  });
  assert.equal(compiled.ok, true);
  const plan = {
    version: 1,
    profile: 'minimum-cover-v1',
    coverageMode: 'requirements',
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    requirements: { F_S: ['req-1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    cardinalityBound: 4,
    bounds: {
      maxHops: 2,
      maxVisitedNodes: 64,
      maxWitnesses: 64,
      maxCoverVisits: 64,
    },
  };
  const session = await createCortexSession({
    image: image.bytes,
    graph: compiled.sidecar,
    plan,
  });
  return { session, plan };
}

test('evaluateCortexKar validates session object, own bindings, proposition type, and planDigest integrity', async () => {
  const { session, plan } = await buildBoundSession();

  assert.throws(
    () => evaluateCortexKar(null, 'alpha'),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );
  assert.throws(
    () => evaluateCortexKar([], 'alpha'),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );
  assert.throws(
    () => evaluateCortexKar(Object.create(session), 'alpha'),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );

  // Non-string proposition must fail closed instead of returning a malformed KarResultRefV1
  assert.throws(
    () => evaluateCortexKar(session, 123),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  assert.throws(
    () => evaluateCortexKar(session, null),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );

  // Forged / stale planDigest must fail closed
  assert.throws(
    () =>
      evaluateCortexKar(
        { ...session, planDigest: 'sha256-' + '0'.repeat(64) },
        'alpha'
      ),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );

  // Valid call still succeeds and matches planDigestOf
  const res = evaluateCortexKar(session, 'alpha');
  assert.equal(res.planDigest, planDigestOf(plan));
  assert.equal(res.proposition, 'alpha');
});

test('planDigestOf rejects undefined, null, primitives, functions, symbols, arrays, and built-in non-records', () => {
  for (const bad of [
    undefined,
    null,
    'plan',
    42,
    true,
    () => {},
    Symbol('plan'),
    [],
    new Date(),
    new Map(),
  ]) {
    assert.throws(
      () => planDigestOf(bad),
      (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
    );
  }
});
