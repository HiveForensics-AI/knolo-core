import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { KiteError, evaluateKite } from '../dist/kite/index.js';
import { createKnowledgeImageV5 } from '../dist/knowledge_image_v5.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'kite-obligations-hardening',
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

const validObligation = { id: 'approval', kind: 'evidence', term: 'approved' };

test('evaluateKite rejects sparse obligation arrays and huge sparse arrays as KITE_CONTRACT_INVALID', async () => {
  const image = makeImage();
  const sparse = [validObligation];
  sparse.length = 2;

  await assert.rejects(
    () =>
      evaluateKite({
        image,
        contract: {
          format: 'knolo-kite-contract-1',
          question: 'Was the invoice approved?',
          obligations: sparse,
        },
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_CONTRACT_INVALID' &&
      err.path === 'obligations.1'
  );

  await assert.rejects(
    () =>
      evaluateKite({
        image,
        contract: {
          format: 'knolo-kite-contract-1',
          question: 'Was the invoice approved?',
          obligations: new Array(1_000_000_000),
        },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});

test('evaluateKite snapshots contract, obligations, and bounds once to close getter TOCTOU and own __proto__', async () => {
  const image = makeImage();
  let obligationsReads = 0;
  let idReads = 0;
  let boundsReads = 0;

  const contract = {
    format: 'knolo-kite-contract-1',
    question: 'Was the invoice approved?',
    get obligations() {
      obligationsReads += 1;
      if (obligationsReads === 1) {
        return [
          {
            get id() {
              idReads += 1;
              return idReads === 1 ? 'approval' : 'BAD ID!!!';
            },
            kind: 'evidence',
            term: 'approved',
          },
        ];
      }
      return null;
    },
  };

  const bounds = {
    get maxRetrievals() {
      boundsReads += 1;
      return boundsReads === 1 ? 2 : 999999;
    },
  };

  const evaluation = await evaluateKite({ image, contract, bounds });
  assert.equal(obligationsReads, 1);
  assert.equal(idReads, 1);
  assert.equal(boundsReads, 1);
  assert.equal(evaluation.met.length, 1);

  const ownProtoContract = JSON.parse(
    '{"format":"knolo-kite-contract-1","question":"Q?","obligations":[{"id":"approval","kind":"evidence","term":"approved"}],"__proto__":{"x":1}}'
  );
  await assert.rejects(
    () => evaluateKite({ image, contract: ownProtoContract }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  for (const badBounds of [new Date(), new Map(), Object.create({ maxRetrievals: 1 })]) {
    await assert.rejects(
      () =>
        evaluateKite({
          image,
          contract: {
            format: 'knolo-kite-contract-1',
            question: 'Was the invoice approved?',
            obligations: [validObligation],
          },
          bounds: badBounds,
        }),
      (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
    );
  }
});

test('evaluateKite accepts cross-realm and SharedArrayBuffer images and rejects detached buffers with KiteError', async () => {
  const bytes = makeImage();
  const contract = {
    format: 'knolo-kite-contract-1',
    question: 'Was the invoice approved?',
    obligations: [validObligation],
  };

  const crossU8 = vm.runInNewContext(
    '(src) => { const b = new ArrayBuffer(src.length + 4); const v = new Uint8Array(b, 2, src.length); v.set(src); return v; }'
  )(bytes);
  assert.equal(crossU8 instanceof Uint8Array, false);
  assert.equal((await evaluateKite({ image: crossU8, contract })).met.length, 1);

  const crossAb = vm.runInNewContext(
    '(src) => { const b = new ArrayBuffer(src.length); new Uint8Array(b).set(src); return b; }'
  )(bytes);
  assert.equal(crossAb instanceof ArrayBuffer, false);
  assert.equal((await evaluateKite({ image: crossAb, contract })).met.length, 1);

  const sab = new SharedArrayBuffer(bytes.length);
  const sharedU8 = new Uint8Array(sab);
  sharedU8.set(bytes);
  assert.equal((await evaluateKite({ image: sab, contract })).met.length, 1);
  assert.equal((await evaluateKite({ image: sharedU8, contract })).met.length, 1);

  const detachedU8 = new Uint8Array(bytes);
  structuredClone(detachedU8.buffer, { transfer: [detachedU8.buffer] });
  await assert.rejects(
    () => evaluateKite({ image: detachedU8, contract }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  const detachedAb = new ArrayBuffer(bytes.length);
  new Uint8Array(detachedAb).set(bytes);
  structuredClone(detachedAb, { transfer: [detachedAb] });
  await assert.rejects(
    () => evaluateKite({ image: detachedAb, contract }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );
});
