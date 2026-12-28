import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createKarSession,
  evaluateKar,
  verifyKar,
} from '../dist/experimental/kar/index.js';
import {
  compileCegSource,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-verify-envelope-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'The customer may cancel. This sentence is evidence for the plan.'
        ),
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
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const plan = { maxDepth: 2 };
  const session = createKarSession({
    image: image.bytes,
    graph: compiled.sidecar,
  });
  const evaluation = evaluateKar(session, {
    proposition: 'cancellation',
    plan,
  });
  return { image: image.bytes, sidecar: compiled.sidecar, plan, evaluation };
}

test('verifyKar rejects envelopes whose certificate wrapper bypasses isEnvelope checks', () => {
  const fx = makeFixture();

  // Control: valid envelope and valid bare certificate both verify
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
  assert.equal(
    verifyKar({
      image: fx.image,
      graph: fx.sidecar,
      proposition: 'cancellation',
      plan: fx.plan,
      result: fx.evaluation.certificate,
    }).ok,
    true
  );

  // 1. Non-plain wrapper inside own `certificate` field
  for (const nonPlainWrapper of [
    Object.assign(new Map(), { certificate: fx.evaluation.certificate }),
    Object.assign(Object.create({}), {
      certificate: fx.evaluation.certificate,
    }),
  ]) {
    const forged = {
      experimental: false,
      proposition: 'forged-proposition',
      status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
      code: 'FORGED',
      selectedEvidence: [],
      certificate: nonPlainWrapper,
    };
    const res = verifyKar({
      image: fx.image,
      graph: fx.sidecar,
      proposition: 'cancellation',
      plan: fx.plan,
      result: forged,
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'KAR_RESULT_INVALID');
  }

  // 2. Prototype-inherited `certificate` on a null-prototype chain
  const proto = Object.assign(Object.create(null), {
    certificate: fx.evaluation.certificate,
  });
  const inheritedEnvelope = Object.assign(Object.create(proto), {
    experimental: false,
    proposition: 'forged-proposition',
    status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
    code: 'FORGED',
    selectedEvidence: [],
  });
  const inheritedRes = verifyKar({
    image: fx.image,
    graph: fx.sidecar,
    proposition: 'cancellation',
    plan: fx.plan,
    result: inheritedEnvelope,
  });
  assert.equal(inheritedRes.ok, false);
  assert.equal(inheritedRes.code, 'KAR_RESULT_INVALID');

  // 3. Double-wrapped plain `certificate` inside `certificate`
  const nestedRes = verifyKar({
    image: fx.image,
    graph: fx.sidecar,
    proposition: 'cancellation',
    plan: fx.plan,
    result: {
      ...fx.evaluation,
      certificate: {
        status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
        certificate: fx.evaluation.certificate,
      },
    },
  });
  assert.equal(nestedRes.ok, false);
  assert.equal(nestedRes.code, 'KAR_RESULT_INVALID');
});
