import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  buildReflexImageV1,
  openReflexSessionV1,
  selectReflexContextV1,
} from '../dist/index.js';

function buildSampleReflexBytes() {
  return buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'procedure',
        key: 'support.account-recovery',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { steps: ['Identify the account provider.'] },
      },
    ],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.account-recovery.default',
        namespace: 'support',
        atomKeys: ['support.account-recovery'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  }).image.bytes;
}

function detachUint8Array(bytes) {
  const ab = bytes.slice().buffer;
  const view = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  return view;
}

test('openReflexSessionV1 validates imageBytes via intrinsic Uint8Array slots and detached buffer checks', async () => {
  const validBytes = buildSampleReflexBytes();

  // Detached buffer Uint8Array must fail cleanly instead of throwing a TypeError inside .slice().
  await assert.rejects(
    () =>
      openReflexSessionV1(detachUint8Array(validBytes), {
        namespace: 'support',
      }),
    /Reflex image bytes must be a Uint8Array/
  );

  // Prototype-spoofed object must fail cleanly instead of throwing %TypedArray%.prototype.slice TypeError.
  const spoofed = Object.setPrototypeOf({}, Uint8Array.prototype);
  await assert.rejects(
    () => openReflexSessionV1(spoofed, { namespace: 'support' }),
    /Reflex image bytes must be a Uint8Array/
  );

  // Proxy wrapping a Uint8Array has no %TypedArray% internal slots and must be rejected.
  const proxied = new Proxy(validBytes, {});
  await assert.rejects(
    () => openReflexSessionV1(proxied, { namespace: 'support' }),
    /Reflex image bytes must be a Uint8Array/
  );

  // Other TypedArrays and raw ArrayBuffer must be rejected.
  for (const invalid of [
    new Int8Array(validBytes.buffer.slice(0)),
    new Uint16Array(4),
    validBytes.slice().buffer,
  ]) {
    await assert.rejects(
      () => openReflexSessionV1(invalid, { namespace: 'support' }),
      /Reflex image bytes must be a Uint8Array/
    );
  }
});

test('openReflexSessionV1 accepts cross-realm Uint8Array, subarray views, and ignores tampered .slice/.constructor', async () => {
  const validBytes = buildSampleReflexBytes();

  // Cross-realm Uint8Array must be accepted.
  const crossRealm = vm.runInNewContext('new Uint8Array(src)', {
    src: validBytes,
  });
  const crossRealmSession = await openReflexSessionV1(crossRealm, {
    namespace: 'support',
  });
  assert.equal(
    selectReflexContextV1(crossRealmSession, 'account recovery').disposition,
    'ready'
  );

  // Subarray with non-zero byteOffset and throwing .slice/.constructor must copy from internal slots.
  const padded = new Uint8Array(validBytes.length + 16);
  padded.set(validBytes, 8);
  const sub = padded.subarray(8, 8 + validBytes.length);
  Object.defineProperty(sub, 'slice', {
    get() {
      throw new Error('custom slice getter should not run');
    },
  });
  Object.defineProperty(sub, 'constructor', {
    get() {
      throw new Error('custom constructor getter should not run');
    },
  });
  const subSession = await openReflexSessionV1(sub, {
    namespace: 'support',
  });
  assert.equal(
    selectReflexContextV1(subSession, 'account recovery').disposition,
    'ready'
  );

  // Node Buffer whose Buffer.prototype.slice returns a shared view must still open cleanly.
  const buf = Buffer.from(validBytes);
  const bufSession = await openReflexSessionV1(buf, {
    namespace: 'support',
  });
  buf.fill(0);
  assert.equal(
    selectReflexContextV1(bufSession, 'account recovery').disposition,
    'ready'
  );
});
