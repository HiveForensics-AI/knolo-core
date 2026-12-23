import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { VqfDigestTable } from '../dist/compression/vqf1/digest_table.js';

const digest = (n) => `sha256-${n.toString(16).padStart(64, '0')}`;

test('VqfDigestTable.build rejects non-object iterables, bare strings, sparse arrays, and non-plain or TOCTOU options', () => {
  // Bare strings implement Symbol.iterator in JS, yielding single characters; reject as TypeError.
  for (const badInput of [
    null,
    undefined,
    42,
    true,
    digest(0),
    {},
    { [Symbol.iterator]: 123 },
    { [Symbol.iterator]: () => null },
  ]) {
    assert.throws(
      () => VqfDigestTable.build(badInput),
      (err) => err instanceof TypeError && /iterable/i.test(err.message)
    );
  }

  // Sparse array holes fail closed instead of silently skipping or misreporting.
  const sparse = [];
  sparse[1] = digest(1);
  assert.throws(() => VqfDigestTable.build(sparse), /sparse/);

  // Non-plain options (including brand-stripped built-ins and revoked proxies) fail closed.
  const strippedDate = Object.setPrototypeOf(new Date(), null);
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  for (const badOpts of [
    null,
    'opts',
    123,
    [],
    new Date(),
    new Map(),
    new Set(),
    /re/,
    new Uint8Array(4),
    new String('x'),
    strippedDate,
    vm.runInNewContext('new Date()'),
    revoked,
  ]) {
    assert.throws(
      () => VqfDigestTable.build([digest(0)], badOpts),
      (err) => err instanceof TypeError && /options/i.test(err.message)
    );
  }

  // Unknown own option keys fail closed, while null-prototype and cross-realm plain objects work.
  assert.throws(
    () => VqfDigestTable.build([digest(0)], { unknownKey: 1 }),
    (err) =>
      err instanceof TypeError &&
      /Unknown VQF digest table option/i.test(err.message)
  );
  const nullProtoOpts = Object.assign(Object.create(null), {
    maxEntries: 4,
    maxBytes: 256,
  });
  assert.equal(VqfDigestTable.build([digest(0)], nullProtoOpts).count, 1);
  const crossRealmOpts = vm.runInNewContext(
    '({ maxEntries: 4, maxBytes: 256 })'
  );
  assert.equal(VqfDigestTable.build([digest(0)], crossRealmOpts).count, 1);

  // Negative zero (-0) limits are rejected.
  assert.throws(
    () => VqfDigestTable.build([], { maxEntries: -0 }),
    (err) => err instanceof RangeError
  );
  assert.throws(
    () => VqfDigestTable.build([], { maxBytes: -0 }),
    (err) => err instanceof RangeError
  );

  // Inherited Object.prototype.maxEntries / maxBytes must be ignored, and own options read once.
  let reads = 0;
  const singleReadOpts = {
    get maxEntries() {
      reads += 1;
      return reads === 1 ? 4 : 0;
    },
  };
  const built = VqfDigestTable.build([digest(0), digest(1)], singleReadOpts);
  assert.equal(reads, 1);
  assert.equal(built.count, 2);

  // Cross-realm plain options whose realm Object.prototype defines maxEntries: 0
  // must not leak inherited limits (without mutating the host Object.prototype).
  const inheritedRealmOpts = vm.runInNewContext(
    'Object.defineProperty(Object.prototype, "maxEntries", { value: 0, configurable: true }); ({})'
  );
  assert.equal(VqfDigestTable.build([digest(0)], inheritedRealmOpts).count, 1);
});

test('VqfDigestTable.decode accepts cross-realm and SharedArrayBuffer Uint8Array views and rejects spoofed, detached, or oversized buffers before copying', () => {
  const table = VqfDigestTable.build([digest(2), digest(1)]);
  const encoded = table.encode();

  // Cross-realm Uint8Array subview with non-zero byteOffset.
  const crossView = vm.runInNewContext(
    '(src) => { const ab = new ArrayBuffer(src.length + 6); const u8 = new Uint8Array(ab, 3, src.length); u8.set(src); return u8; }'
  )(encoded);
  assert.equal(crossView instanceof Uint8Array, false);
  const fromCross = VqfDigestTable.decode(crossView);
  assert.equal(fromCross.count, 2);
  assert.equal(fromCross.digestAt(0), digest(1));
  assert.equal(fromCross.digestAt(1), digest(2));

  // SharedArrayBuffer-backed Uint8Array view.
  const sab = new SharedArrayBuffer(encoded.length + 4);
  const sabView = new Uint8Array(sab, 2, encoded.length);
  sabView.set(encoded);
  const fromSab = VqfDigestTable.decode(sabView);
  assert.equal(fromSab.count, 2);
  assert.equal(fromSab.ordinalOf(digest(2)), 1);

  // Spoofed Uint8Array prototype, wrong TypedArray, and non-Uint8Array inputs throw TypeError.
  const spoofed = Object.create(Uint8Array.prototype);
  for (const badBytes of [
    null,
    undefined,
    'bytes',
    [0],
    new Uint16Array(2),
    new DataView(new ArrayBuffer(4)),
    spoofed,
  ]) {
    assert.throws(
      () => VqfDigestTable.decode(badBytes),
      (err) => err instanceof TypeError
    );
  }

  // Detached ArrayBuffer-backed Uint8Array throws TypeError instead of decoding as 0-length.
  const ab = new ArrayBuffer(encoded.length);
  const detachable = new Uint8Array(ab);
  detachable.set(encoded);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => VqfDigestTable.decode(detachable),
    (err) => err instanceof TypeError && /detached/i.test(err.message)
  );

  // Oversized buffer fails RangeError against maxBytes before copying.
  assert.throws(
    () => VqfDigestTable.decode(encoded, { maxBytes: encoded.length - 1 }),
    (err) => err instanceof RangeError && /byte buffer limit/i.test(err.message)
  );
});

test('VqfDigestTable.digestAt rejects -0 and VqfDigestTable.ordinalOf rejects boxed or non-canonical strings', () => {
  const table = VqfDigestTable.build([digest(10), digest(20)]);
  assert.equal(table.digestAt(0), digest(10));
  assert.throws(
    () => table.digestAt(-0),
    (err) => err instanceof RangeError && /ordinal/i.test(err.message)
  );
  assert.throws(() => table.ordinalOf(new String(digest(10))), /digest/);
  assert.throws(() => table.ordinalOf(` ${digest(10)}`), /digest/);
});

function strippedWeak(extra = {}) {
  return [new WeakRef({}), new FinalizationRegistry(() => {})].map((value) =>
    Object.assign(Object.setPrototypeOf(value, Object.prototype), extra)
  );
}

function revokedProxy() {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
}

test('rejects prototype-stripped weak built-ins and revoked proxies', () => {
  for (const bad of [...strippedWeak(), revokedProxy()]) {
    assert.throws(
      () => VqfDigestTable.build([digest(0)], bad),
      (err) => err instanceof TypeError && /options/i.test(err.message)
    );
  }
});
