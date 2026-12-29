import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { KiteError, evaluateKite } from '../dist/kite/index.js';

function makeImageBytes() {
  return createKnowledgeImageV5({
    actor: 's-core-b-kite-obligations',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Policy obligation verified.'),
        meta: { source: 'policy.txt' },
      },
    ],
  }).bytes;
}

function validContract() {
  return {
    format: 'knolo-kite-contract-1',
    question: 'Is policy verified?',
    obligations: [{ id: 'policy', kind: 'evidence', term: 'policy' }],
  };
}

test('evaluateKite fails closed with KiteError on throwing contract/obligation/bounds getters, huge sparse obligations, and -0 Proxy length', async () => {
  const image = makeImageBytes();

  // Throwing getter on contract fails closed with KITE_CONTRACT_INVALID
  const throwingContract = { ...validContract() };
  Object.defineProperty(throwingContract, 'question', {
    enumerable: true,
    get() {
      throw new Error('contract boom');
    },
  });
  await assert.rejects(
    () => evaluateKite({ image, contract: throwingContract }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Throwing getter on obligation item fails closed with KITE_CONTRACT_INVALID
  const throwingOb = { id: 'policy', kind: 'evidence' };
  Object.defineProperty(throwingOb, 'term', {
    enumerable: true,
    get() {
      throw new Error('ob boom');
    },
  });
  await assert.rejects(
    () =>
      evaluateKite({
        image,
        contract: { ...validContract(), obligations: [throwingOb] },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Throwing getter on bounds fails closed with BOUND_EXCEEDED
  const throwingBounds = {};
  Object.defineProperty(throwingBounds, 'maxRetrievals', {
    enumerable: true,
    get() {
      throw new Error('bounds boom');
    },
  });
  await assert.rejects(
    () =>
      evaluateKite({
        image,
        contract: validContract(),
        bounds: throwingBounds,
      }),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );

  // Huge sparse obligations array fails instantaneously
  await assert.rejects(
    () =>
      evaluateKite({
        image,
        contract: { ...validContract(), obligations: new Array(10_000_000) },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // -0 Proxy length rejected
  const negZeroObs = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () =>
      evaluateKite({
        image,
        contract: { ...validContract(), obligations: negZeroObs },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});
