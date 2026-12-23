import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { isToolCallV1, isToolResultV1 } from '../dist/index.js';

function makeExotics(fields) {
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), fields);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, fields);
  })();
  const strippedWeakRef = Object.assign(Object.setPrototypeOf(new WeakRef({}), null), fields);
  const strippedFR = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    fields
  );
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  const throwingDesc = new Proxy({ ...fields }, {
    getOwnPropertyDescriptor() {
      throw new Error('descriptor trap');
    },
  });
  return [
    strippedError,
    tagSpoofedError,
    argsObj,
    strippedWeakRef,
    strippedFR,
    revoked.proxy,
    throwingDesc,
  ];
}

test('isToolCallV1 and isToolResultV1 reject exotic built-ins, revoked proxies, and throwing descriptor proxies without throwing', () => {
  const validCall = { type: 'tool_call', callId: 'c1', tool: 'search', args: { q: 'hi' } };
  const validRes = {
    type: 'tool_result',
    callId: 'c1',
    tool: 'search',
    ok: false,
    error: { message: 'failed' },
  };

  assert.equal(isToolCallV1(validCall), true);
  assert.equal(isToolResultV1(validRes), true);

  for (const bad of makeExotics(validCall)) {
    assert.equal(isToolCallV1(bad), false);
  }
  for (const badArgs of makeExotics({ q: 'hi' })) {
    assert.equal(isToolCallV1({ ...validCall, args: badArgs }), false);
  }
  for (const bad of makeExotics(validRes)) {
    assert.equal(isToolResultV1(bad), false);
  }
  for (const badErr of makeExotics({ message: 'failed' })) {
    assert.equal(isToolResultV1({ ...validRes, error: badErr }), false);
  }

  // Cross-realm plain objects continue to pass.
  const crossCall = vm.runInNewContext(
    '({ type: "tool_call", callId: "c1", tool: "search", args: { q: "hi" } })'
  );
  assert.equal(isToolCallV1(crossCall), true);
});
