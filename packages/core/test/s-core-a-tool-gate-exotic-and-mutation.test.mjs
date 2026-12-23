import assert from 'node:assert/strict';
import test from 'node:test';
import { assertToolCallAllowed } from '../dist/index.js';

const validCall = {
  type: 'tool_call',
  callId: 'c1',
  tool: 'search',
  args: { q: 'test' },
};
const validAgent = {
  id: 'agent-1',
  toolPolicy: { mode: 'allow', tools: ['search'] },
};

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
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  return [strippedError, tagSpoofedError, argsObj, strippedWeakRef, revoked.proxy];
}

test('assertToolCallAllowed rejects prototype-stripped Errors, exotic built-ins, and revoked proxies across call, args, agent, and toolPolicy', () => {
  assert.doesNotThrow(() => assertToolCallAllowed(validAgent, validCall));

  for (const badCall of makeExotics(validCall)) {
    assert.throws(() => assertToolCallAllowed(validAgent, badCall), /ToolCallV1/i);
  }
  for (const badArgs of makeExotics({ q: 'test' })) {
    assert.throws(
      () => assertToolCallAllowed(validAgent, { ...validCall, args: badArgs }),
      /ToolCallV1/i
    );
  }
  for (const badAgent of makeExotics(validAgent)) {
    assert.throws(() => assertToolCallAllowed(badAgent, validCall), /AgentDefinitionV1/i);
  }
  for (const badPolicy of makeExotics(validAgent.toolPolicy)) {
    assert.throws(
      () => assertToolCallAllowed({ id: 'agent-1', toolPolicy: badPolicy }, validCall),
      /toolPolicy must be a plain object/i
    );
  }
});

test('assertToolCallAllowed aborts on mid-check toolPolicy.tools length mutation and revoked tools arrays', () => {
  const mutTools = ['search', 'read'];
  Object.defineProperty(mutTools, 1, {
    enumerable: true,
    get() {
      mutTools.length = 1;
      return 'read';
    },
  });
  assert.throws(
    () =>
      assertToolCallAllowed(
        { id: 'agent-1', toolPolicy: { mode: 'allow', tools: mutTools } },
        validCall
      ),
    /mutated/i
  );

  const revokedTools = Proxy.revocable(['search'], {});
  revokedTools.revoke();
  assert.throws(
    () =>
      assertToolCallAllowed(
        { id: 'agent-1', toolPolicy: { mode: 'allow', tools: revokedTools.proxy } },
        validCall
      ),
    /must be an array/i
  );
});
