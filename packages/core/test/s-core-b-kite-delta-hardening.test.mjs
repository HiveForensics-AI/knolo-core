import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  KiteError,
  createKiteSession,
  evaluateKiteSession,
  reviewKiteDelta,
} from '../dist/kite/index.js';

async function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 's-core-b-kite-delta',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Security policy approved.'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const session = await createKiteSession({
    image: image.bytes,
    contract: {
      format: 'knolo-kite-contract-1',
      question: 'Approve release?',
      obligations: [{ id: 'policy', kind: 'evidence', term: 'security policy' }],
    },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'approve release',
      support: ['policy'],
      oppose: [],
      require: ['policy'],
      conflicts: [],
      completeness: [],
    },
  });
  const evaluated = await evaluateKiteSession(session);
  const delta = {
    format: 'knolo-kite-delta-1',
    fromStateRoot: evaluated.stateRoot,
    toStateRoot: evaluated.stateRoot,
    retractedSources: [],
    insertedCollections: [],
    changedObligationIds: [],
  };
  return { certificate: evaluated.certificate, delta, next: evaluated };
}

test('reviewKiteDelta fails closed with KiteError on throwing getters, huge sparse arrays, -0 Proxy lengths, and NUL/lone surrogates', async () => {
  const { certificate, delta, next } = await makeFixture();
  const ok = reviewKiteDelta({ certificate, delta, next });
  assert.equal(ok.same, true);

  // Throwing getter on input fails closed as KiteError
  const throwingInput = { certificate, delta };
  Object.defineProperty(throwingInput, 'next', {
    enumerable: true,
    get() {
      throw new Error('input boom');
    },
  });
  assert.throws(
    () => reviewKiteDelta(throwingInput),
    (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
  );

  // Throwing getter on next.stateRoot fails closed as KiteError
  const throwingNext = { ...next };
  Object.defineProperty(throwingNext, 'stateRoot', {
    enumerable: true,
    get() {
      throw new Error('next boom');
    },
  });
  assert.throws(
    () => reviewKiteDelta({ certificate, delta, next: throwingNext }),
    (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
  );

  // Huge sparse obligationIds array rejected instantaneously
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate,
        delta,
        next: {
          ...next,
          dependencies: {
            obligationIds: new Array(10_000_000),
            negativeCollections: [],
          },
        },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
  );

  // -0 Proxy length rejected
  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate,
        delta,
        next: {
          ...next,
          dependencies: {
            obligationIds: negZeroArr,
            negativeCollections: [],
          },
        },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
  );

  // NUL bytes and lone UTF-16 surrogates in next fields rejected
  for (const bad of ['bad\u0000str', 'bad\ud800str', 'bad\udc00str']) {
    assert.throws(
      () =>
        reviewKiteDelta({
          certificate,
          delta,
          next: { ...next, question: bad },
        }),
      (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
    );
    assert.throws(
      () =>
        reviewKiteDelta({
          certificate,
          delta,
          next: {
            ...next,
            dependencies: { obligationIds: [bad], negativeCollections: [] },
          },
        }),
      (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
    );
  }
});
