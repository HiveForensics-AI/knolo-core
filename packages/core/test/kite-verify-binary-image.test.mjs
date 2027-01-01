import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyKiteCertificate } from '../dist/kite/verify.js';

function makeValidCert() {
  return {
    format: 'knolo-kite-certificate-1',
    verdict: 'WARRANTED_IN_SCOPE',
    baseWorld: 'SUPPORTED_CLOSED',
    question: 'Does policy allow export?',
    asOf: null,
    stateRoot: `sha256-${'a'.repeat(64)}`,
    semanticRoot: null,
    invarianceRoot: `sha256-${'b'.repeat(64)}`,
    worldsChecked: 1,
    agrees: true,
    witness: null,
    variantsChecked: 1,
    counterfactualChanges: 0,
    met: ['ob1'],
    unmet: [],
    negativeCollections: [],
    obligationIds: ['ob1'],
    sourcePartitions: ['doc.md'],
  };
}

test('verifyKiteCertificate rejects non-binary image inputs fail-fast without executing iterators or allocating', async () => {
  let iteratorCalls = 0;
  let getterCalls = 0;
  const evilIterable = {
    [Symbol.iterator]() {
      iteratorCalls += 1;
      throw new Error('evil iterator executed');
    },
  };
  const evilArrayLike = {
    length: 1_000_000_000,
    get 0() {
      getterCalls += 1;
      return 0;
    },
  };
  const fakeUint8 = Object.create(Uint8Array.prototype);
  const detached = new ArrayBuffer(8);
  if (typeof detached.transfer === 'function') detached.transfer();

  for (const badImage of [
    1_000_000_000,
    'not-binary',
    null,
    undefined,
    evilIterable,
    evilArrayLike,
    new Uint16Array(4),
    fakeUint8,
    ...(typeof detached.transfer === 'function' ? [detached] : []),
  ]) {
    const result = await verifyKiteCertificate({
      image: badImage,
      contract: {},
      rules: {},
      certificate: makeValidCert(),
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'KITE_IMAGE_INVALID');
  }
  assert.equal(iteratorCalls, 0);
  assert.equal(getterCalls, 0);
});

test('verifyKiteCertificate rejects built-in non-plain input objects', async () => {
  const wrapped = Object.assign(new Date(), {
    image: new Uint8Array([1, 2, 3]),
    contract: {},
    rules: {},
    certificate: makeValidCert(),
  });
  const result = await verifyKiteCertificate(wrapped);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'KITE_CERTIFICATE_MISMATCH');
});
