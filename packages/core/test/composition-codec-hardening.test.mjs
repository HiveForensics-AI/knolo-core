import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  asBytes,
  copyBuffer,
  decodeBase64,
  encodeBase64,
  exactKeys,
  fileSha256,
  isRecord,
  validRelativePath,
  validToken,
} from '../dist/composition/codec.js';
import { CompositionError } from '../dist/composition/errors.js';

test('isRecord accepts plain and cross-realm plain objects and rejects built-ins and revoked proxies', () => {
  assert.equal(isRecord({}), true);
  assert.equal(isRecord(Object.create(null)), true);
  assert.equal(isRecord(vm.runInNewContext('({ a: 1 })')), true);

  const strippedDate = Object.setPrototypeOf(new Date(), null);
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const bad of [
    null,
    undefined,
    'str',
    42,
    [],
    new Date(),
    new Map(),
    new Set(),
    /re/,
    new Uint8Array(2),
    new DataView(new ArrayBuffer(4)),
    new String('x'),
    new Number(1),
    new Boolean(true),
    new Error('e'),
    strippedDate,
    vm.runInNewContext('new Date()'),
    revoked,
  ]) {
    assert.equal(isRecord(bad), false);
  }
});

test('exactKeys rejects non-plain objects, throwing proxies, and excessive key counts', () => {
  exactKeys({ a: 1 }, ['a', 'b'], 'root');
  assert.throws(
    () => exactKeys(new Date(), ['a'], 'root'),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );
  const throwingProxy = new Proxy({}, { ownKeys() { throw new Error('boom'); } });
  assert.throws(
    () => exactKeys(throwingProxy, ['a'], 'root'),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );
  const huge = Object.create(null);
  for (let i = 0; i < 10_001; i++) huge[`k${i}`] = 1;
  assert.throws(
    () => exactKeys(huge, [], 'root'),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
  );
});

test('asBytes, copyBuffer, fileSha256, and encodeBase64 accept cross-realm Uint8Array and reject spoofed or detached buffers', () => {
  const crossRealm = vm.runInNewContext('new Uint8Array([1, 2, 3, 4])');
  assert.deepEqual(asBytes(crossRealm, 'buf'), Uint8Array.of(1, 2, 3, 4));
  assert.equal(copyBuffer(crossRealm).byteLength, 4);
  assert.match(fileSha256(crossRealm), /^sha256-[0-9a-f]{64}$/);
  assert.equal(encodeBase64(crossRealm), 'AQIDBA==');

  const spoofed = Object.create(Uint8Array.prototype);
  assert.throws(
    () => asBytes(spoofed, 'buf'),
    (err) => err instanceof CompositionError
  );
  assert.throws(
    () => asBytes(new Uint16Array(2), 'buf'),
    (err) => err instanceof CompositionError
  );

  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  if (typeof ab.transfer === 'function') {
    ab.transfer();
    assert.throws(() => asBytes(view, 'buf'), (err) => err instanceof CompositionError);
    assert.throws(() => copyBuffer(view), (err) => err instanceof CompositionError);
    assert.throws(() => fileSha256(view), (err) => err instanceof CompositionError);
    assert.throws(() => encodeBase64(view), (err) => err instanceof CompositionError);
  }
});

test('decodeBase64 enforces strict canonical RFC 4648 base64 and validRelativePath rejects control characters', () => {
  assert.deepEqual(decodeBase64('AQID', 'sig'), Uint8Array.of(1, 2, 3));
  assert.deepEqual(decodeBase64('AA==', 'sig'), Uint8Array.of(0));
  for (const bad of ['', 'AQID ', 'AQ', '====', 'AB==', 'A===', 'AQ-D']) {
    assert.throws(
      () => decodeBase64(bad, 'sig'),
      (err) => err instanceof CompositionError && err.code === 'ATTESTATION_INVALID'
    );
  }
  assert.equal(validRelativePath('docs/readme.md'), true);
  assert.equal(validRelativePath('docs/bad\nname.md'), false);
  assert.equal(validRelativePath('docs/bad\x7fname.md'), false);
  assert.equal(validToken('alpha', 0), false);
  assert.equal(validToken('alpha', Number.NaN), false);
});
