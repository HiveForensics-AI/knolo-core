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
    actor: 's-core-b-kar-verify',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The customer may cancel under section 4.'),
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

test('verifyKar and verifyKarProjection reject prototype-stripped Errors, arguments, Promise, WeakRef, and FinalizationRegistry', () => {
  const fx = makeFixture();

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();
  const promiseObj = Promise.resolve(1);
  const weakRefObj = new WeakRef({});
  const finRegObj = new FinalizationRegistry(() => {});
  const spoofedProto = Object.create(null);
  Object.defineProperty(spoofedProto, Symbol.toStringTag, { value: 'Object' });
  const taggedSub = Object.create(spoofedProto);

  for (const exotic of [strippedError, argsObj, promiseObj, weakRefObj, finRegObj, taggedSub]) {
    const resInput = verifyKar(exotic);
    assert.equal(resInput.ok, false);
    assert.equal(resInput.code, 'KAR_INPUT_INVALID');

    // Copy certificate fields onto exotic built-in and verify both entry points reject it.
    Object.assign(exotic, fx.evaluation.certificate);

    const resClaim = verifyKar({
      image: fx.image,
      graph: fx.sidecar,
      proposition: 'cancellation',
      plan: fx.plan,
      result: exotic,
    });
    assert.equal(resClaim.ok, false);
    assert.equal(resClaim.code, 'KAR_RESULT_INVALID');

    const resProj = verifyKarProjection(
      fx.image,
      fx.sidecar.graph,
      'cancellation',
      fx.plan,
      exotic
    );
    assert.equal(resProj.ok, false);
    assert.equal(resProj.code, 'KAR_RESULT_INVALID');
  }
});

test('mismatchReason handles throwing getters on second read without uncaught throws', () => {
  const fx = makeFixture();
  const tampered = { ...fx.evaluation.certificate, status: 'blocked' };
  let statusReads = 0;
  Object.defineProperty(tampered, 'status', {
    enumerable: true,
    get() {
      statusReads += 1;
      if (statusReads <= 2) return 'blocked';
      throw new Error('boom on mismatch inspection');
    },
  });
  const res = verifyKar({
    image: fx.image,
    graph: fx.sidecar,
    proposition: 'cancellation',
    plan: fx.plan,
    result: tampered,
  });
  assert.equal(res.ok, false);
  assert.ok(res.code === 'KAR_RESULT_MISMATCH' || res.code === 'KAR_RESULT_INVALID');
});
