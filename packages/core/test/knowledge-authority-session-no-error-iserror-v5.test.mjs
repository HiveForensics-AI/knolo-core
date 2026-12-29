import assert from 'node:assert/strict';
import test from 'node:test';

// Node 20 and Node 22 do not ship Error.isError, so the authority session
// guard falls back to Object.prototype.toString. This test removes the native
// brand check before loading the module to exercise that fallback path.
test('rejects prototype-stripped errors spoofing Symbol.toStringTag without Error.isError', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Error, 'isError');
  if (!descriptor?.configurable) {
    return;
  }

  delete Error.isError;
  try {
    const { authoritySessionRootV1 } = await import('../dist/index.js');

    const strippedToNull = Object.setPrototypeOf(new Error('e'), null);
    Object.defineProperty(strippedToNull, Symbol.toStringTag, {
      value: 'Object',
      configurable: true,
    });
    const strippedToObject = Object.setPrototypeOf(new Error('e'), Object.prototype);
    Object.defineProperty(strippedToObject, Symbol.toStringTag, {
      value: 'Object',
      configurable: true,
    });

    for (const value of [strippedToNull, strippedToObject]) {
      const input = Object.assign(value, {
        stateRoot: `sha256-${'a'.repeat(64)}`,
        planRoot: `sha256-${'b'.repeat(64)}`,
        resultRoot: `sha256-${'c'.repeat(64)}`,
        authorizationRoot: `sha256-${'d'.repeat(64)}`,
        envelopeRoot: `sha256-${'e'.repeat(64)}`,
      });

      assert.equal(Object.prototype.toString.call(input), '[object Object]');
      assert.throws(
        () => authoritySessionRootV1(input),
        /Malformed V5 authority session root input/i
      );
    }
  } finally {
    Object.defineProperty(Error, 'isError', descriptor);
  }
});
