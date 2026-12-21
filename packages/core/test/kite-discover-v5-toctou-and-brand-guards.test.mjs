import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';
import { mountCortexImage } from '../dist/cortex/retrieve.js';
import { KiteError, namedRetrieval } from '../dist/kite/index.js';
import { discoverObligation, mountKiteImage } from '../dist/kite/discover.js';

const V5_IMAGE = createKnowledgeImageV5({
  actor: 'kite-discover-v5-toctou-test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode(
        'V5-only release authorization policy record.\n'
      ),
      meta: { source: 'v5-policy.md' },
    },
  ],
});

test('mountKiteImage rejects forged ArrayBuffer/Uint8Array prototypes and uses intrinsic byteOffset', () => {
  const forgedAb = Object.create(ArrayBuffer.prototype);
  const forgedU8 = Object.create(Uint8Array.prototype);
  assert.equal(forgedAb instanceof ArrayBuffer, true);
  assert.equal(forgedU8 instanceof Uint8Array, true);

  for (const forged of [forgedAb, forgedU8]) {
    assert.throws(
      () => mountKiteImage(forged),
      (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
    );
  }

  // Out-of-slice override: backing buffer starts with valid V5 bytes,
  // but actual subview points to trailing garbage; spoofed byteOffset/byteLength must be ignored.
  const combined = new ArrayBuffer(V5_IMAGE.bytes.byteLength + 16);
  new Uint8Array(combined, 0, V5_IMAGE.bytes.byteLength).set(V5_IMAGE.bytes);
  const garbageSlice = new Uint8Array(combined, V5_IMAGE.bytes.byteLength, 16);
  garbageSlice.fill(0x58);
  Object.defineProperty(garbageSlice, 'byteOffset', { value: 0 });
  Object.defineProperty(garbageSlice, 'byteLength', {
    value: V5_IMAGE.bytes.byteLength,
  });
  assert.throws(
    () => mountKiteImage(garbageSlice),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  // Genuine subview with non-zero byteOffset and hostile own getters on buffer/byteOffset/byteLength.
  const padded = new ArrayBuffer(V5_IMAGE.bytes.byteLength + 8);
  const offsetView = new Uint8Array(padded, 4, V5_IMAGE.bytes.byteLength);
  offsetView.set(V5_IMAGE.bytes);
  let getterCalls = 0;
  for (const prop of ['buffer', 'byteOffset', 'byteLength', 'length']) {
    Object.defineProperty(offsetView, prop, {
      configurable: true,
      get() {
        getterCalls += 1;
        throw new Error(`hostile ${prop} getter`);
      },
    });
  }
  const mounted = mountKiteImage(offsetView);
  assert.equal(getterCalls, 0);
  assert.equal(mounted.v5?.stateRoot, V5_IMAGE.stateRoot);
});

test('discoverObligation snapshots mounted.v5 once and blocks V4 fallback TOCTOU and non-object v5', async () => {
  const validV5Mounted = mountKiteImage(V5_IMAGE.bytes);
  const v4PackBytes = await buildPack([
    { id: 'v4-only', text: 'exclusive v4 fallback sentinel token.' },
  ]);
  const v4Mounted = mountCortexImage(v4PackBytes);
  assert.ok(v4Mounted.pack);

  // Toggling mounted.v5 getter with a V4 pack attached must read v5 once and NEVER fall back to V4.
  let v5Reads = 0;
  const dualMounted = {
    image: validV5Mounted.image,
    bytes: validV5Mounted.bytes,
    pack: v4Mounted.pack,
    ids: validV5Mounted.ids,
    byId: validV5Mounted.byId,
  };
  Object.defineProperty(dualMounted, 'v5', {
    enumerable: true,
    get() {
      v5Reads += 1;
      return v5Reads === 1 ? validV5Mounted.v5 : undefined;
    },
  });

  const found = await discoverObligation(dualMounted, {
    id: 'v4-check',
    kind: 'evidence',
    term: 'sentinel',
  });
  assert.equal(v5Reads, 1);
  // 'sentinel' only exists in V4 pack, so V5-only retrieval must return 0 hits.
  assert.deepEqual(found.hitIds, []);

  // Valid V5 query via same single-read getter still finds V5 hits.
  let v5Reads2 = 0;
  const dualMounted2 = {
    image: validV5Mounted.image,
    bytes: validV5Mounted.bytes,
    pack: v4Mounted.pack,
    ids: validV5Mounted.ids,
    byId: validV5Mounted.byId,
  };
  Object.defineProperty(dualMounted2, 'v5', {
    enumerable: true,
    get() {
      v5Reads2 += 1;
      return v5Reads2 === 1 ? validV5Mounted.v5 : undefined;
    },
  });
  const foundV5 = await discoverObligation(dualMounted2, {
    id: 'v5-check',
    kind: 'authority',
    term: 'authorization',
  });
  assert.equal(v5Reads2, 1);
  assert.ok(foundV5.hitIds.length > 0);

  // Primitive / array / null mounted.v5 must fail closed with KITE_IMAGE_INVALID.
  for (const badV5 of [true, 1, 'v5', [], null, undefined]) {
    await assert.rejects(
      () =>
        discoverObligation(
          { ...validV5Mounted, v5: badV5 },
          { id: 'auth', kind: 'authority', term: 'authorization' }
        ),
      (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
    );
  }
});

test('namedRetrieval rejects whitespace-only hitIds and mutating hitIds array lengths', () => {
  for (const blank of ['   ', '\t', '\n  ']) {
    assert.throws(
      () => namedRetrieval('ob-1', 'policy', 'policy', [blank]),
      (err) =>
        err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
    );
  }

  const growing = ['h1', 'h2'];
  Object.defineProperty(growing, 0, {
    enumerable: true,
    configurable: true,
    get() {
      growing.push('h3');
      return 'h1';
    },
  });
  assert.throws(
    () => namedRetrieval('ob-1', 'policy', 'policy', growing),
    (err) => err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
  );

  const shrinking = ['h1', 'h2'];
  Object.defineProperty(shrinking, 0, {
    enumerable: true,
    configurable: true,
    get() {
      shrinking.length = 1;
      return 'h1';
    },
  });
  assert.throws(
    () => namedRetrieval('ob-1', 'policy', 'policy', shrinking),
    (err) => err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
  );
});
