import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { KiteError, evaluateKite } from '../dist/kite/index.js';
import { createKnowledgeImageV5 } from '../dist/knowledge_image_v5.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'kite-obligations-exotic-brands',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('invoice approved by finance'),
        meta: { source: 'finance.txt' },
      },
    ],
  }).bytes;
}

function makeArgumentsObject(extra) {
  const args = (function () {
    return arguments;
  })();
  Object.assign(args, extra);
  return args;
}

function stripProto(value, extra) {
  Object.setPrototypeOf(value, Object.prototype);
  if (extra) Object.assign(value, extra);
  return value;
}

test('evaluateKite rejects exotic built-in input, contract, obligation, and bounds records without instanceof Error', async () => {
  const image = makeImage();
  const obligation = { id: 'approval', kind: 'evidence', term: 'approved' };
  const contract = {
    format: 'knolo-kite-contract-1',
    question: 'Was the invoice approved?',
    obligations: [obligation],
  };
  const validInput = { image, contract };
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const makeExotics = (base) => [
    Object.assign(new Date(), base),
    Object.assign(new Map(), base),
    Object.assign(new Error('boom'), base),
    Object.assign(vm.runInNewContext('new Error("cross")'), base),
    Object.assign(rejected, base),
    makeArgumentsObject(base),
    stripProto(new Map(), base),
    stripProto(new Error('stripped'), base),
    stripProto(vm.runInNewContext('new Error("stripped-cross")'), base),
    Object.defineProperty({ ...base }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exoticInput of makeExotics(validInput)) {
    await assert.rejects(
      () => evaluateKite(exoticInput),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }
  for (const exoticContract of makeExotics(contract)) {
    await assert.rejects(
      () => evaluateKite({ image, contract: exoticContract }),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }
  for (const exoticObligation of makeExotics(obligation)) {
    await assert.rejects(
      () =>
        evaluateKite({
          image,
          contract: { ...contract, obligations: [exoticObligation] },
        }),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }
  for (const exoticBounds of makeExotics({ maxRetrievals: 2 })) {
    await assert.rejects(
      () => evaluateKite({ image, contract, bounds: exoticBounds }),
      (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
    );
  }

  // Null-prototype records remain accepted.
  const nullInput = Object.assign(Object.create(null), {
    image,
    contract: Object.assign(Object.create(null), contract),
  });
  const ok = await evaluateKite(nullInput);
  assert.equal(ok.met.length, 1);
});
