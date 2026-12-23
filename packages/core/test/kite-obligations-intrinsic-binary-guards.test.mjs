import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { KiteError, evaluateKite } from '../dist/kite/index.js';
import { createKnowledgeImageV5 } from '../dist/knowledge_image_v5.js';

function makeImageBytes() {
  return createKnowledgeImageV5({
    actor: 'kite-obligations-intrinsic-guards',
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

const CONTRACT = {
  format: 'knolo-kite-contract-1',
  question: 'Was the invoice approved?',
  obligations: [{ id: 'approval', kind: 'evidence', term: 'approved' }],
};

test('evaluateKite rejects Symbol.toStringTag-spoofed Int8Array, Uint16Array, Float32Array, and DataView', async () => {
  const bytes = makeImageBytes();
  // Pad backing buffer to a multiple of 4 so Uint16Array and Float32Array views can hold the bytes.
  const paddedLen = Math.ceil(bytes.byteLength / 4) * 4;
  const backing = new ArrayBuffer(paddedLen);
  new Uint8Array(backing).set(bytes);

  const spoofedViews = [
    new Int8Array(backing, 0, bytes.byteLength),
    new Uint16Array(backing, 0, paddedLen / 2),
    new Float32Array(backing, 0, paddedLen / 4),
    new DataView(backing, 0, bytes.byteLength),
  ];

  for (const view of spoofedViews) {
    Object.defineProperty(view, Symbol.toStringTag, {
      value: 'Uint8Array',
      configurable: true,
    });
    assert.equal(Object.prototype.toString.call(view), '[object Uint8Array]');
    await assert.rejects(
      () => evaluateKite({ image: view, contract: CONTRACT }),
      (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
    );
  }
});

test('evaluateKite reads TypedArray buffer/byteOffset/byteLength via intrinsic getters to block out-of-slice reads and getter TOCTOU', async () => {
  const bytes = makeImageBytes();

  // Case 1: Out-of-slice override — backing buffer starts with a valid V5 image,
  // but the real subview points to trailing garbage; spoofed byteOffset/byteLength
  // tries to redirect snapshotImageBytes back to offset 0.
  const combined = new ArrayBuffer(bytes.byteLength + 16);
  new Uint8Array(combined, 0, bytes.byteLength).set(bytes);
  const garbageSlice = new Uint8Array(combined, bytes.byteLength, 16);
  garbageSlice.fill(0x41);
  Object.defineProperty(garbageSlice, 'byteOffset', { value: 0 });
  Object.defineProperty(garbageSlice, 'byteLength', {
    value: bytes.byteLength,
  });

  await assert.rejects(
    () => evaluateKite({ image: garbageSlice, contract: CONTRACT }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  // Case 2: Throwing / TOCTOU own getters on buffer/byteOffset/byteLength on a valid Uint8Array
  // are completely bypassed by intrinsic getters without invoking user getters or leaking raw errors.
  let getterCalls = 0;
  const validSlice = new Uint8Array(combined, 0, bytes.byteLength);
  for (const prop of ['buffer', 'byteOffset', 'byteLength']) {
    Object.defineProperty(validSlice, prop, {
      configurable: true,
      get() {
        getterCalls += 1;
        throw new Error(`hostile ${prop} getter`);
      },
    });
  }

  const evaluation = await evaluateKite({
    image: validSlice,
    contract: CONTRACT,
  });
  assert.equal(getterCalls, 0);
  assert.equal(evaluation.met.length, 1);
});

test('evaluateKite brand-checks ArrayBuffer and SharedArrayBuffer via intrinsic getters and rejects forged prototypes or proxies', async () => {
  const bytes = makeImageBytes();

  const forgedArrayBuffer = Object.create(ArrayBuffer.prototype);
  const forgedSharedBuffer = Object.create(SharedArrayBuffer.prototype);
  const spoofedTagAb = { [Symbol.toStringTag]: 'ArrayBuffer', byteLength: 16 };
  const spoofedTagSab = {
    [Symbol.toStringTag]: 'SharedArrayBuffer',
    byteLength: 16,
  };
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  const proxiedAb = new Proxy(ab, {});
  const proxiedU8 = new Proxy(new Uint8Array(bytes), {});

  for (const badImage of [
    forgedArrayBuffer,
    forgedSharedBuffer,
    spoofedTagAb,
    spoofedTagSab,
    proxiedAb,
    proxiedU8,
  ]) {
    await assert.rejects(
      () => evaluateKite({ image: badImage, contract: CONTRACT }),
      (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
    );
  }

  // Genuine SharedArrayBuffer and cross-realm SharedArrayBuffer still succeed.
  const sab = new SharedArrayBuffer(bytes.byteLength);
  new Uint8Array(sab).set(bytes);
  assert.equal(
    (await evaluateKite({ image: sab, contract: CONTRACT })).met.length,
    1
  );

  const crossSab = vm.runInNewContext(
    '(src) => { const s = new SharedArrayBuffer(src.length); new Uint8Array(s).set(src); return s; }'
  )(bytes);
  assert.equal(crossSab instanceof SharedArrayBuffer, false);
  assert.equal(
    (await evaluateKite({ image: crossSab, contract: CONTRACT })).met.length,
    1
  );
});
