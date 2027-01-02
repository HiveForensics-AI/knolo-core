import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createKarSession,
  evaluateKar,
  verifyKar,
  verifyKarProjection,
} from '../dist/experimental/kar/index.js';
import {
  compileCegSource,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-verify-toctou-test',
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
  const altStatus =
    evaluation.certificate.status === 'SATISFIED'
      ? 'UNSATISFIED_EVIDENCE_REQUIREMENTS'
      : 'SATISFIED';
  return {
    image: image.bytes,
    sidecar: compiled.sidecar,
    plan,
    evaluation,
    altStatus,
  };
}

test('verifyKar and verifyKarProjection snapshot claimed.status once and do not crash on null-proto or Symbol payloads', () => {
  const fx = makeFixture();

  for (const hostileThird of [
    Object.create(null),
    Symbol('hostile-status'),
    {
      toString() {
        throw new Error('toString boom');
      },
      valueOf() {
        throw new Error('valueOf boom');
      },
    },
  ]) {
    let readsKar = 0;
    const claimedForKar = {
      ...fx.evaluation.certificate,
      decision: {
        ...fx.evaluation.certificate.decision,
        status: fx.altStatus,
      },
    };
    Object.defineProperty(claimedForKar, 'status', {
      enumerable: true,
      configurable: true,
      get() {
        readsKar += 1;
        return readsKar <= 2 ? fx.altStatus : hostileThird;
      },
    });
    const resKar = verifyKar({
      image: fx.image,
      graph: fx.sidecar,
      proposition: 'cancellation',
      plan: fx.plan,
      result: claimedForKar,
    });
    assert.equal(readsKar, 1);
    assert.equal(resKar.ok, false);
    assert.equal(resKar.code, 'KAR_RESULT_MISMATCH');
    assert.match(resKar.reason, new RegExp(fx.altStatus));

    let readsProj = 0;
    const claimedForProj = {
      ...fx.evaluation.certificate,
      decision: {
        ...fx.evaluation.certificate.decision,
        status: fx.altStatus,
      },
    };
    Object.defineProperty(claimedForProj, 'status', {
      enumerable: true,
      configurable: true,
      get() {
        readsProj += 1;
        return readsProj <= 2 ? fx.altStatus : hostileThird;
      },
    });
    const resProj = verifyKarProjection(
      fx.image,
      fx.sidecar.graph,
      'cancellation',
      fx.plan,
      claimedForProj
    );
    assert.equal(readsProj, 1);
    assert.equal(resProj.ok, false);
    assert.equal(resProj.code, 'KAR_RESULT_MISMATCH');
  }

  for (const directHostile of [Object.create(null), Symbol('direct')]) {
    let readsDirect = 0;
    const claimedDirect = { ...fx.evaluation.certificate };
    Object.defineProperty(claimedDirect, 'status', {
      enumerable: true,
      configurable: true,
      get() {
        readsDirect += 1;
        return directHostile;
      },
    });
    const res = verifyKar({
      image: fx.image,
      graph: fx.sidecar,
      proposition: 'cancellation',
      plan: fx.plan,
      result: claimedDirect,
    });
    assert.equal(readsDirect, 1);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'KAR_RESULT_INVALID');
  }
});

test('verifyKar and verifyKarProjection fail closed on revoked Proxies, sparse 100M arrays, -0 mutations, and stripped exotics', async () => {
  const fx = makeFixture();
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const { proxy: revObj, revoke: revokeObj } = Proxy.revocable({}, {});
    revokeObj();
    const { proxy: revArr, revoke: revokeArr } = Proxy.revocable([], {});
    revokeArr();

    const rInput = verifyKar(revObj);
    assert.equal(rInput.ok, false);
    assert.equal(rInput.code, 'KAR_INPUT_INVALID');

    let negZeroReads = 0;
    const negZeroLenProxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          negZeroReads += 1;
          return negZeroReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    for (const badResult of [
      revObj,
      { ...fx.evaluation, certificate: revObj },
      { ...fx.evaluation.certificate, roots: revObj },
      { ...fx.evaluation.certificate, choices: revArr },
      { ...fx.evaluation.certificate, choices: negZeroLenProxy },
      { ...fx.evaluation, plan: revObj },
      { ...fx.evaluation, selectedEvidence: revArr },
    ]) {
      const r = verifyKar({
        image: fx.image,
        graph: fx.sidecar,
        proposition: 'cancellation',
        plan: fx.plan,
        result: badResult,
      });
      assert.equal(r.ok, false);
      assert.equal(r.code, 'KAR_RESULT_INVALID');
    }

    const sparse = new Array(100_000_000);
    const start = Date.now();
    const rSparseCert = verifyKar({
      image: fx.image,
      graph: fx.sidecar,
      proposition: 'cancellation',
      plan: fx.plan,
      result: { ...fx.evaluation.certificate, choices: sparse },
    });
    const rSparseEnv = verifyKar({
      image: fx.image,
      graph: fx.sidecar,
      proposition: 'cancellation',
      plan: fx.plan,
      result: { ...fx.evaluation, selectedEvidence: sparse },
    });
    assert.ok(Date.now() - start < 2000);
    assert.equal(rSparseCert.ok, false);
    assert.equal(rSparseCert.code, 'KAR_RESULT_INVALID');
    assert.equal(rSparseEnv.ok, false);
    assert.equal(rSparseEnv.code, 'KAR_RESULT_INVALID');

    const strippedUrl = Object.setPrototypeOf(
      new URL('https://example.com'),
      null
    );
    const strippedUsp = Object.setPrototypeOf(new URLSearchParams('a=1'), null);
    const strippedDomErr = Object.setPrototypeOf(
      new DOMException('boom'),
      null
    );
    const strippedDomErrObj = Object.setPrototypeOf(
      new DOMException('boom'),
      Object.prototype
    );
    const strippedAbort = Object.setPrototypeOf(
      new AbortController().signal,
      null
    );
    const strippedBlob = Object.setPrototypeOf(new Blob(['a']), null);
    const strippedEnc = Object.setPrototypeOf(new TextEncoder(), null);
    const strippedDec = Object.setPrototypeOf(new TextDecoder(), null);
    const strippedAsyncGen = Object.setPrototypeOf(
      (async function* () {})(),
      null
    );
    const strippedGen = Object.setPrototypeOf((function* () {})(), null);
    const customProtoObj = Object.create(Object.create(null));
    const rejected = Promise.reject(new Error('expected-probe-rejection'));
    rejected.catch(() => {});
    Object.setPrototypeOf(rejected, null);

    for (const exotic of [
      strippedUrl,
      strippedUsp,
      strippedDomErr,
      strippedDomErrObj,
      strippedAbort,
      strippedBlob,
      strippedEnc,
      strippedDec,
      strippedAsyncGen,
      strippedGen,
      customProtoObj,
      rejected,
    ]) {
      Object.assign(exotic, fx.evaluation.certificate);
      const r1 = verifyKar(exotic);
      assert.equal(r1.ok, false);
      assert.equal(r1.code, 'KAR_INPUT_INVALID');
      const r2 = verifyKar({
        image: fx.image,
        graph: fx.sidecar,
        proposition: 'cancellation',
        plan: fx.plan,
        result: exotic,
      });
      assert.equal(r2.ok, false);
      assert.equal(r2.code, 'KAR_RESULT_INVALID');
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('verifyKar accepts valid bare certificate, null-prototype input/certificate, envelope, and shared-reference DAG', () => {
  const fx = makeFixture();
  const nullProtoCert = Object.assign(
    Object.create(null),
    fx.evaluation.certificate
  );
  const nullProtoInput = Object.assign(Object.create(null), {
    image: fx.image,
    graph: fx.sidecar,
    proposition: 'cancellation',
    plan: fx.plan,
    result: nullProtoCert,
  });
  assert.equal(verifyKar(nullProtoInput).ok, true);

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

  const sharedEmpty = [];
  const dagCert = {
    ...fx.evaluation.certificate,
    frontiers: {
      F_S:
        fx.evaluation.certificate.frontiers.F_S.length === 0
          ? sharedEmpty
          : fx.evaluation.certificate.frontiers.F_S,
      F_O:
        fx.evaluation.certificate.frontiers.F_O.length === 0
          ? sharedEmpty
          : fx.evaluation.certificate.frontiers.F_O,
      F_Q:
        fx.evaluation.certificate.frontiers.F_Q.length === 0
          ? sharedEmpty
          : fx.evaluation.certificate.frontiers.F_Q,
      F_T:
        fx.evaluation.certificate.frontiers.F_T.length === 0
          ? sharedEmpty
          : fx.evaluation.certificate.frontiers.F_T,
      F_A:
        fx.evaluation.certificate.frontiers.F_A.length === 0
          ? sharedEmpty
          : fx.evaluation.certificate.frontiers.F_A,
    },
  };
  assert.equal(
    verifyKar({
      image: fx.image,
      graph: fx.sidecar,
      proposition: 'cancellation',
      plan: fx.plan,
      result: dagCert,
    }).ok,
    true
  );
});
