import test from 'node:test';
import assert from 'node:assert/strict';
import { KiteError, verifyKiteCertificate } from '../dist/kite/index.js';

test('verifyKiteCertificate: revoked Proxy and throwing getPrototypeOf Proxy return clean object error', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const res1 = await verifyKiteCertificate(revoked);
  assert.equal(res1.ok, false);
  assert.equal(res1.code, 'KITE_CERTIFICATE_MISMATCH');
  assert.equal(res1.message, 'Verification input must be an object.');

  const throwingProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('boom proto');
      },
    }
  );
  const res2 = await verifyKiteCertificate(throwingProto);
  assert.equal(res2.ok, false);
  assert.equal(res2.code, 'KITE_CERTIFICATE_MISMATCH');
  assert.equal(res2.message, 'Verification input must be an object.');
});

test('verifyKiteCertificate: forged KiteError/Error with throwing getters never rejects promise', async () => {
  const forgedKiteError = Object.create(KiteError.prototype);
  Object.defineProperty(forgedKiteError, 'code', {
    get() {
      throw new Error('code getter exploded');
    },
  });
  Object.defineProperty(forgedKiteError, 'message', {
    get() {
      throw new Error('message getter exploded');
    },
  });

  const input1 = {
    image: new Uint8Array([1, 2, 3]),
    get certificate() {
      throw forgedKiteError;
    },
  };
  const res1 = await verifyKiteCertificate(input1);
  assert.equal(res1.ok, false);
  assert.equal(res1.code, 'KITE_CERTIFICATE_MISMATCH');
  assert.equal(res1.message, 'Certificate verification failed.');

  const nonStringKiteError = Object.create(KiteError.prototype);
  nonStringKiteError.code = 42;
  nonStringKiteError.message = { nested: true };
  const input2 = {
    image: new Uint8Array([1, 2, 3]),
    get certificate() {
      throw nonStringKiteError;
    },
  };
  const res2 = await verifyKiteCertificate(input2);
  assert.equal(res2.ok, false);
  assert.equal(typeof res2.code, 'string');
  assert.equal(typeof res2.message, 'string');
  assert.equal(res2.code, 'KITE_CERTIFICATE_MISMATCH');
});

test('verifyKiteCertificate: single-pass own descriptor reads preserve this and avoid double-trap TOCTOU', async () => {
  let descCalls = 0;
  let getCalls = 0;
  let observedThis = null;
  const target = {};
  Object.defineProperty(target, 'question', {
    enumerable: true,
    configurable: true,
    get() {
      observedThis = this;
      return 'valid question';
    },
  });
  Object.defineProperty(target, 'image', {
    enumerable: true,
    configurable: true,
    value: 'not-binary',
  });
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(t, prop) {
      if (prop === 'question') descCalls += 1;
      return Reflect.getOwnPropertyDescriptor(t, prop);
    },
    get(t, prop, receiver) {
      if (prop === 'question') getCalls += 1;
      return Reflect.get(t, prop, receiver);
    },
  });

  const res = await verifyKiteCertificate(proxy);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'KITE_IMAGE_INVALID');
  assert.equal(descCalls, 1);
  assert.equal(getCalls, 0);
  assert.equal(observedThis, proxy);
});

test('verifyKiteCertificate: out-of-bounds Uint8Array on resized ArrayBuffer is rejected as KITE_IMAGE_INVALID', async () => {
  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const view = new Uint8Array(rab, 8, 4);
  rab.resize(4);

  const res = await verifyKiteCertificate({
    image: view,
    contract: {},
    rules: {},
    certificate: {},
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'KITE_IMAGE_INVALID');
});
