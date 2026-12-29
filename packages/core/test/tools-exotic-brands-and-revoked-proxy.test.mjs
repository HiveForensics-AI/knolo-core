import assert from 'node:assert/strict';
import test from 'node:test';

import { isToolCallV1, isToolResultV1 } from '../dist/index.js';

function attachProps(target, props, proto = null) {
  Object.setPrototypeOf(target, proto);
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

const VALID_CALL = {
  type: 'tool_call',
  callId: 'c1',
  tool: 'search',
  args: { q: 'knolo' },
};

const VALID_ERR_RESULT = {
  type: 'tool_result',
  callId: 'c1',
  tool: 'search',
  ok: false,
  error: { message: 'failed' },
};

test('isToolCallV1 and isToolResultV1 reject prototype-stripped exotic built-ins', () => {
  const exoticCall = attachProps(new Map(), VALID_CALL);
  assert.equal(isToolCallV1(exoticCall), false);

  const exoticArgs = attachProps(new Date(), { q: 'knolo' });
  assert.equal(isToolCallV1({ ...VALID_CALL, args: exoticArgs }), false);

  const exoticError = attachProps(
    new Error('boom'),
    { message: 'failed' },
    Object.prototype
  );
  Object.defineProperty(exoticError, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });
  assert.equal(
    isToolResultV1({ ...VALID_ERR_RESULT, error: exoticError }),
    false
  );

  const exoticResult = attachProps(new Set(), VALID_ERR_RESULT);
  assert.equal(isToolResultV1(exoticResult), false);
});

test('isToolCallV1 and isToolResultV1 return false for revoked proxies instead of throwing', () => {
  const revokedCall = Proxy.revocable(VALID_CALL, {});
  revokedCall.revoke();
  assert.equal(isToolCallV1(revokedCall.proxy), false);

  const revokedArgs = Proxy.revocable({ q: 'knolo' }, {});
  revokedArgs.revoke();
  assert.equal(isToolCallV1({ ...VALID_CALL, args: revokedArgs.proxy }), false);

  const revokedResult = Proxy.revocable(VALID_ERR_RESULT, {});
  revokedResult.revoke();
  assert.equal(isToolResultV1(revokedResult.proxy), false);

  const revokedErr = Proxy.revocable({ message: 'failed' }, {});
  revokedErr.revoke();
  assert.equal(
    isToolResultV1({ ...VALID_ERR_RESULT, error: revokedErr.proxy }),
    false
  );
});

test('isToolCallV1 and isToolResultV1 still accept valid plain and null-prototype objects', () => {
  const nullCall = Object.assign(Object.create(null), {
    ...VALID_CALL,
    args: Object.assign(Object.create(null), { q: 'knolo' }),
  });
  assert.equal(isToolCallV1(nullCall), true);

  const nullResult = Object.assign(Object.create(null), {
    ...VALID_ERR_RESULT,
    error: Object.assign(Object.create(null), {
      message: 'failed',
      code: 'E1',
    }),
  });
  assert.equal(isToolResultV1(nullResult), true);
});
