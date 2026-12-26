import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  KITE_CONTRACT_FORMAT,
  KiteError,
  evaluateKite,
} from '../dist/kite/index.js';

const enc = new TextEncoder();
const IMAGE = createKnowledgeImageV5({
  actor: 'kite-obligations-utf16-test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: enc.encode('Invoice approved by controller.'),
      meta: { source: 'finance.md' },
    },
  ],
}).bytes;

function makeContract(question = 'Was the invoice approved?') {
  return {
    format: KITE_CONTRACT_FORMAT,
    question,
    obligations: [{ id: 'approval', kind: 'evidence', term: 'approved' }],
  };
}

test('evaluateKite fails closed with KiteError on revoked Proxy input and throwing top-level getters', async () => {
  const { proxy, revoke } = Proxy.revocable(
    { image: IMAGE, contract: makeContract() },
    {}
  );
  revoke();
  await assert.rejects(
    () => evaluateKite(proxy),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_CONTRACT_INVALID' &&
      err.path === 'input'
  );

  await assert.rejects(
    () =>
      evaluateKite({
        get contract() {
          throw new TypeError('contract-boom');
        },
        image: IMAGE,
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_CONTRACT_INVALID' &&
      err.path === 'input.contract'
  );

  await assert.rejects(
    () =>
      evaluateKite({
        contract: makeContract(),
        get bounds() {
          throw new TypeError('bounds-boom');
        },
        image: IMAGE,
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'BOUND_EXCEEDED' &&
      err.path === 'input.bounds'
  );

  await assert.rejects(
    () =>
      evaluateKite({
        contract: makeContract(),
        get image() {
          throw new TypeError('image-boom');
        },
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_IMAGE_INVALID' &&
      err.path === 'input.image'
  );
});

test('evaluateKite rejects NUL bytes and lone UTF-16 surrogates in question while accepting valid astral Unicode', async () => {
  for (const bad of [
    'bad\u0000question',
    'bad\uD800question',
    'bad\uDC00question',
  ]) {
    await assert.rejects(
      () => evaluateKite({ image: IMAGE, contract: makeContract(bad) }),
      (err) =>
        err instanceof KiteError &&
        err.code === 'KITE_CONTRACT_INVALID' &&
        err.path === 'question'
    );
  }

  const ok = await evaluateKite({
    image: IMAGE,
    contract: makeContract('Was invoice \uD83D\uDE80 approved?'),
  });
  assert.equal(ok.question, 'Was invoice \uD83D\uDE80 approved?');
  assert.equal(ok.met.length, 1);
});

test('evaluateKite rejects shrunk out-of-bounds ResizableArrayBuffer views cleanly in snapshotImageBytes', async () => {
  const rab = new ArrayBuffer(IMAGE.byteLength + 16, {
    maxByteLength: IMAGE.byteLength + 32,
  });
  const view = new Uint8Array(rab, 16, IMAGE.byteLength);
  view.set(IMAGE);
  rab.resize(8);

  await assert.rejects(
    () => evaluateKite({ image: view, contract: makeContract() }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_IMAGE_INVALID' &&
      /detached or unreadable/i.test(err.message)
  );
});
