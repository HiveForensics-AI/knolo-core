import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createKarSession,
  evaluateKar,
  verifyKar,
  verifyKarProjection,
} from '../dist/experimental/kar/index.js';
import { compileCegSource, parseCegSource } from '../dist/experimental/kar/authoring/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-verify-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The customer may cancel. This sentence is evidence for the plan.'),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const parsed = parseCegSource(`format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: supports
    to: cancellation
bindings:
  - concept: customer
    evidence: policy
  - concept: cancellation
    evidence: policy
`);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({ source: parsed.source, image: image.bytes });
  assert.equal(compiled.ok, true);
  const plan = { maxDepth: 2 };
  const session = createKarSession({ image: image.bytes, graph: compiled.sidecar });
  const evaluation = evaluateKar(session, { proposition: 'cancellation', plan });
  return { image: image.bytes, sidecar: compiled.sidecar, plan, evaluation };
}

test('verifyKar fails closed on non-plain inputs and throwing getters', () => {
  for (const bad of [null, undefined, 42, [], new Date()]) {
    const res = verifyKar(bad);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'KAR_INPUT_INVALID');
  }
  const throwingInput = {
    get image() { throw new Error('getter boom'); },
  };
  const res = verifyKar(throwingInput);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'KAR_INPUT_INVALID');
});

test('verifyKar rejects non-string proposition mismatch, circular envelope fields, and certificate TOCTOU proxies', () => {
  const fx = makeFixture();
  assert.equal(
    verifyKar({
      image: fx.image,
      graph: fx.sidecar,
      proposition: 'cancellation',
      plan: fx.plan,
      result: fx.evaluation,
    }).ok,
    true
  );

  // Non-string proposition in envelope must NOT be silently ignored
  const badProp = verifyKar({
    image: fx.image,
    graph: fx.sidecar,
    proposition: 'cancellation',
    plan: fx.plan,
    result: { ...fx.evaluation, proposition: 123 },
  });
  assert.equal(badProp.ok, false);
  assert.equal(badProp.code, 'KAR_RESULT_MISMATCH');

  // Circular envelope field fails closed instead of crashing
  const cyclic = {};
  cyclic.self = cyclic;
  const badPlan = verifyKar({
    image: fx.image,
    graph: fx.sidecar,
    proposition: 'cancellation',
    plan: fx.plan,
    result: { ...fx.evaluation, plan: cyclic },
  });
  assert.equal(badPlan.ok, false);
  assert.equal(badPlan.code, 'KAR_RESULT_INVALID');

  // TOCTOU Proxy on certificate must only read certificate once
  let certReads = 0;
  const toctouEnvelope = {
    experimental: false,
    get certificate() {
      certReads += 1;
      return certReads === 1 ? fx.evaluation.certificate : undefined;
    },
  };
  const toctouRes = verifyKar({
    image: fx.image,
    graph: fx.sidecar,
    proposition: 'cancellation',
    plan: fx.plan,
    result: toctouEnvelope,
  });
  assert.equal(certReads, 1);
  assert.equal(toctouRes.ok, false);
  assert.equal(toctouRes.code, 'KAR_RESULT_MISMATCH');
});

test('verifyKarProjection fails closed on throwing result proxies', () => {
  const fx = makeFixture();
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const res = verifyKarProjection(fx.image, fx.sidecar.graph, 'cancellation', fx.plan, revoked);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'KAR_RESULT_INVALID');
});
