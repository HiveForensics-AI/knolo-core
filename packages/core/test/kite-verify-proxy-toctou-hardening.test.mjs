import test from 'node:test';
import assert from 'node:assert/strict';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  KiteError,
  createKiteSession,
  evaluateKiteSession,
  verifyKiteCertificate,
} from '../dist/kite/index.js';

const SNAPSHOT_DIGEST = 'sha256-' + 'ab'.repeat(32);

async function snapshotFixture() {
  const packed = createKnowledgeImageV5({
    actor: 'kite-snapshot',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(
          'The contractor exception allows restricted access.\n'
        ),
        meta: { source: 'exception.md' },
      },
      {
        kind: 'chunk',
        bytes: Buffer.from('The contractor approval was granted.\n'),
        meta: { source: 'approval.md' },
      },
    ],
  });
  const inputs = {
    image: packed.bytes,
    graph: { semanticRoot: SNAPSHOT_DIGEST },
    contract: {
      format: 'knolo-kite-contract-1',
      question: 'Can contractor A access production?',
      obligations: [
        { id: 'policy', kind: 'authority', term: 'security policy' },
        {
          id: 'exception',
          kind: 'qualification',
          term: 'contractor exception',
        },
        { id: 'approval', kind: 'evidence', term: 'contractor approval' },
      ],
    },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'contractor access',
      support: ['exception'],
      oppose: ['policy'],
      require: ['approval'],
      conflicts: [{ left: 'exception', right: 'policy' }],
      completeness: [
        { id: 'register', collection: 'approvals', obligationId: 'approval' },
      ],
    },
    completeness: {
      format: 'knolo-kite-completeness-1',
      declarations: [{ id: 'register', collection: 'approvals', signed: true }],
    },
    asOf: '2026-11-10',
  };
  const fresh = await evaluateKiteSession(createKiteSession(inputs), {
    asOf: inputs.asOf,
  });
  return { inputs, certificate: fresh.certificate, bytes: packed.bytes };
}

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

test('verifyKiteCertificate: image snapshot is isolated from caller mutation inside a later getter', async () => {
  const { inputs, certificate, bytes } = await snapshotFixture();
  const baseline = await verifyKiteCertificate({ ...inputs, certificate });
  assert.equal(baseline.ok, true);

  const callerView = new Uint8Array(bytes);
  const res1 = await verifyKiteCertificate({
    ...inputs,
    image: callerView,
    get certificate() {
      callerView.fill(0);
      return certificate;
    },
  });
  assert.equal(res1.ok, true);

  const callerBuffer = new Uint8Array(bytes).buffer;
  const res2 = await verifyKiteCertificate({
    ...inputs,
    image: callerBuffer,
    get certificate() {
      new Uint8Array(callerBuffer).fill(0);
      return certificate;
    },
  });
  assert.equal(res2.ok, true);
});

test('verifyKiteCertificate: detached ArrayBuffer and views over it are rejected cleanly', async (t) => {
  if (typeof ArrayBuffer.prototype.transfer !== 'function') {
    t.skip('ArrayBuffer.prototype.transfer unavailable');
    return;
  }
  const buffer = new ArrayBuffer(8);
  const view = new Uint8Array(buffer);
  buffer.transfer();
  for (const image of [buffer, view]) {
    const res = await verifyKiteCertificate({
      image,
      contract: {},
      rules: {},
      certificate: {},
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'KITE_IMAGE_INVALID');
  }
});

test('verifyKiteCertificate: Uint8Array view over SharedArrayBuffer is accepted and snapshotted', async (t) => {
  if (typeof SharedArrayBuffer !== 'function') {
    t.skip('SharedArrayBuffer unavailable');
    return;
  }
  const { inputs, certificate, bytes } = await snapshotFixture();
  const shared = new SharedArrayBuffer(bytes.byteLength + 8);
  const sharedView = new Uint8Array(shared, 4, bytes.byteLength);
  sharedView.set(bytes);
  const res = await verifyKiteCertificate({
    ...inputs,
    image: sharedView,
    get certificate() {
      sharedView.fill(0);
      return certificate;
    },
  });
  assert.equal(res.ok, true);
});

test('verifyKiteCertificate: accepts real zero byteOffset Uint8Array and ArrayBuffer snapshots', async () => {
  const { inputs, certificate, bytes } = await snapshotFixture();
  const rawBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const zeroOffsetView = new Uint8Array(rawBuffer, 0, bytes.byteLength);
  const viewRes = await verifyKiteCertificate({
    ...inputs,
    image: zeroOffsetView,
    certificate,
  });
  assert.equal(viewRes.ok, true);

  const bufRes = await verifyKiteCertificate({
    ...inputs,
    image: rawBuffer,
    certificate,
  });
  assert.equal(bufRes.ok, true);
});
