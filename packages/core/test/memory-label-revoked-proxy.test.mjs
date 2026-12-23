import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesMemoryLabels, validateMemoryLabels } from '../dist/index.js';

test('validateMemoryLabels and matchesMemoryLabels fail closed on revoked Proxy without leaking raw engine errors', () => {
  const { proxy, revoke } = Proxy.revocable(['alpha'], {});
  revoke();

  assert.throws(
    () => validateMemoryLabels(proxy),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      /must be a string or an array of strings/.test(error.message)
  );
  assert.throws(
    () => matchesMemoryLabels(proxy, ['alpha']),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      /must be a string or an array of strings/.test(error.message)
  );
  assert.throws(
    () => matchesMemoryLabels(['alpha'], proxy),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      /must be a string or an array of strings/.test(error.message)
  );
});

test('validateMemoryLabels rejects Proxy arrays with non-integer or negative-zero length', () => {
  for (const badLen of [-0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    const proxied = new Proxy(['alpha'], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(() => validateMemoryLabels(proxied), /invalid length/);
  }
});
