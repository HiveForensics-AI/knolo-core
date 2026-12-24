import test from 'node:test';
import assert from 'node:assert/strict';

test('forged Object.create(Uint8Array.prototype) lacks intrinsic TypedArray slot', () => {
  const fake = Object.create(Uint8Array.prototype);
  const getter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(Uint8Array.prototype),
    Symbol.toStringTag
  )?.get;
  assert.equal(typeof getter, 'function');
  assert.equal(getter.call(fake), undefined);
  assert.equal(getter.call(new Uint8Array(1)), 'Uint8Array');
});
