import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { VqfDigestTable } from '../dist/compression/vqf1/digest_table.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

const D1 = `sha256-${'1'.repeat(64)}`;
const D2 = `sha256-${'2'.repeat(64)}`;

test('VqfDigestTable.build rejects exotic options, throwing getters, inherited options, -0 bounds, string/non-iterable/revoked, and sparse/huge-sparse arrays', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const strippedError = Object.setPrototypeOf(new Error('x'), null);
    const tagSpoofedError = Object.defineProperty(
      Object.setPrototypeOf(new Error('x'), null),
      Symbol.toStringTag,
      { value: 'Object', configurable: true }
    );
    const argsObj = (function () {
      return arguments;
    })();
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;

    for (const badOpts of [
      null,
      [],
      new Date(),
      strippedError,
      tagSpoofedError,
      argsObj,
      revoked.proxy,
      Object.create({ maxEntries: 0 }),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(rejected, null),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(stickyRe, null),
      Object.setPrototypeOf(new Map().entries(), null),
      Object.setPrototypeOf(new Set().values(), null),
      Object.setPrototypeOf((function* () {})(), null),
      Object.setPrototypeOf([][Symbol.iterator](), null),
      Object.setPrototypeOf(''[Symbol.iterator](), null),
      Object.setPrototypeOf('a'.matchAll(/a/g), null),
      Object.setPrototypeOf(new DOMException('x'), null),
      ...(typeof process?.getBuiltinModule === 'function'
        ? [Object.setPrototypeOf((async function* () {})(), null)]
        : []),
    ]) {
      assert.throws(() => VqfDigestTable.build([D1], badOpts), /plain object/i);
    }
    assert.equal(stickyRe.lastIndex, 2);

    assert.throws(
      () =>
        VqfDigestTable.build([D1], {
          get maxEntries() {
            throw new Error('getter boom');
          },
        }),
      /plain object/i
    );

    // Custom prototype whose parent is null must be rejected; true null-prototype options remain accepted.
    const nullRootProto = Object.assign(Object.create(null), { maxEntries: 0 });
    const inherited = Object.create(nullRootProto);
    assert.throws(() => VqfDigestTable.build([D1], inherited), /plain object/i);
    assert.equal(VqfDigestTable.build([D1], Object.create(null)).count, 1);

    assert.throws(
      () => VqfDigestTable.build([D1], { maxEntries: -0 }),
      RangeError
    );
    assert.throws(
      () => VqfDigestTable.build([D1], { maxBytes: -0 }),
      RangeError
    );

    assert.throws(() => VqfDigestTable.build(D1), TypeError);
    assert.throws(() => VqfDigestTable.build(null), TypeError);
    assert.throws(() => VqfDigestTable.build(123), TypeError);
    const { proxy: revokedIn, revoke: revokeIn } = Proxy.revocable([], {});
    revokeIn();
    assert.throws(() => VqfDigestTable.build(revokedIn), TypeError);

    const localProto = Object.create(Array.prototype);
    localProto[1] = D2;
    const sparse = Object.setPrototypeOf([D1, , D2], localProto);
    assert.throws(() => VqfDigestTable.build(sparse), /dense/i);

    const hugeSparse = [];
    hugeSparse[10_000_000] = D1;
    assert.throws(() => VqfDigestTable.build(hugeSparse), /dense/i);

    let iterReads = 0;
    const singleIter = {};
    Object.defineProperty(singleIter, Symbol.iterator, {
      get() {
        iterReads += 1;
        return function* () {
          yield D1;
        };
      },
    });
    const iterTable = VqfDigestTable.build(singleIter);
    assert.equal(iterReads, 1);
    assert.equal(iterTable.count, 1);

    const table = VqfDigestTable.build([D1, D2]);
    assert.throws(() => table.digestAt(-0), RangeError);
    assert.equal(table.digestAt(0), D1);
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('VqfDigestTable.decode reads intrinsic Uint8Array slots, supports SharedArrayBuffer/cross-realm views, and rejects detached, OOB resizable, or exotic options', () => {
  const encoded = VqfDigestTable.build([D1, D2]).encode();
  const crossRealm = vm.runInNewContext(
    `new Uint8Array([${Array.from(encoded).join(',')}])`
  );
  const decoded = VqfDigestTable.decode(crossRealm);
  assert.equal(decoded.count, 2);
  assert.equal(decoded.digestAt(0), D1);
  assert.equal(decoded.digestAt(1), D2);

  const sab = new SharedArrayBuffer(encoded.byteLength);
  const sabView = new Uint8Array(sab);
  sabView.set(encoded);
  const sabDecoded = VqfDigestTable.decode(sabView);
  assert.equal(sabDecoded.count, 2);

  // Detached backing buffer must fail cleanly on Node 20 and Node 22.
  const ab = encoded.buffer.slice(0);
  const view = new Uint8Array(ab);
  detachArrayBuffer(ab);
  assert.throws(() => VqfDigestTable.decode(view), /detached/i);

  const rab = new ArrayBuffer(128, { maxByteLength: 256 });
  const oobView = new Uint8Array(rab, 64, 32);
  rab.resize(16);
  assert.throws(
    () => VqfDigestTable.decode(oobView),
    /detached|out of bounds/i
  );

  // Shadowed length/byteOffset cannot spoof bytes.
  const shadowed = encoded.slice();
  Object.defineProperty(shadowed, 'length', { value: 0 });
  assert.equal(VqfDigestTable.decode(shadowed).count, 2);

  // Non-Uint8Array, revoked Proxy, and exotic options must fail closed.
  const { proxy: revokedBytes, revoke: revokeBytes } = Proxy.revocable(
    encoded.slice(),
    {}
  );
  revokeBytes();
  assert.throws(() => VqfDigestTable.decode(revokedBytes), /Uint8Array/);
  assert.throws(() => VqfDigestTable.decode(new Uint16Array(4)), /Uint8Array/);
  assert.throws(
    () =>
      VqfDigestTable.decode(
        encoded,
        Object.setPrototypeOf(new Error('x'), null)
      ),
    /plain object/i
  );
  assert.throws(
    () => VqfDigestTable.decode(encoded, { maxEntries: -0 }),
    RangeError
  );
});
