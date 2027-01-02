import assert from 'node:assert/strict';
import test from 'node:test';
import { assertToolCallAllowed } from '../dist/index.js';

function makeCall(tool) {
  return {
    type: 'tool_call',
    callId: 'call-ws-1',
    tool,
    args: {},
  };
}

const baseAgent = {
  id: 'sec.agent',
  version: 1,
  systemPrompt: ['Policy test'],
  retrievalDefaults: { namespace: ['ops'] },
};

test('assertToolCallAllowed blocks whitespace-padded tool names from bypassing a deny policy', () => {
  const denyAgent = {
    ...baseAgent,
    toolPolicy: { mode: 'deny', tools: ['delete_data'] },
  };

  for (const padded of [
    ' delete_data',
    'delete_data ',
    ' delete_data ',
    '\tdelete_data\n',
    '\u00a0delete_data\u00a0',
  ]) {
    assert.throws(
      () => assertToolCallAllowed(denyAgent, makeCall(padded)),
      /does not allow tool: delete_data/,
      `expected deny policy to block ${JSON.stringify(padded)}`
    );
  }

  assert.doesNotThrow(() =>
    assertToolCallAllowed(denyAgent, makeCall('read_data'))
  );
});

test('assertToolCallAllowed blocks exact and padded calls when deny policy entries carry whitespace', () => {
  const paddedPolicyAgent = {
    ...baseAgent,
    toolPolicy: { mode: 'deny', tools: [' delete_data '] },
  };

  for (const tool of ['delete_data', ' delete_data', 'delete_data\n']) {
    assert.throws(
      () => assertToolCallAllowed(paddedPolicyAgent, makeCall(tool)),
      /does not allow tool: delete_data/,
      `expected padded deny entry to block ${JSON.stringify(tool)}`
    );
  }
});

test('assertToolCallAllowed keeps allow policies strict for whitespace-padded tool names', () => {
  const allowAgent = {
    ...baseAgent,
    toolPolicy: { mode: 'allow', tools: ['read_data'] },
  };

  assert.doesNotThrow(() =>
    assertToolCallAllowed(allowAgent, makeCall('read_data'))
  );
  assert.throws(
    () => assertToolCallAllowed(allowAgent, makeCall(' read_data ')),
    /does not allow tool:/
  );
});

test('assertToolCallAllowed rejects revoked Proxies without leaking raw proxy TypeError', () => {
  const allowAgent = {
    ...baseAgent,
    toolPolicy: { mode: 'allow', tools: ['read_data'] },
  };

  const revokedCall = Proxy.revocable(makeCall('read_data'), {});
  revokedCall.revoke();
  assert.throws(
    () => assertToolCallAllowed(allowAgent, revokedCall.proxy),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /tool call must be a valid ToolCallV1 object/.test(err.message)
  );

  const revokedAgent = Proxy.revocable(allowAgent, {});
  revokedAgent.revoke();
  assert.throws(
    () => assertToolCallAllowed(revokedAgent.proxy, makeCall('read_data')),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /agent must be a valid AgentDefinitionV1 object/.test(err.message)
  );

  const revokedPolicy = Proxy.revocable(
    { mode: 'allow', tools: ['read_data'] },
    {}
  );
  revokedPolicy.revoke();
  assert.throws(
    () =>
      assertToolCallAllowed(
        { ...baseAgent, toolPolicy: revokedPolicy.proxy },
        makeCall('read_data')
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /toolPolicy must be a plain object/.test(err.message)
  );

  const revokedTools = Proxy.revocable(['read_data'], {});
  revokedTools.revoke();
  assert.throws(
    () =>
      assertToolCallAllowed(
        {
          ...baseAgent,
          toolPolicy: { mode: 'allow', tools: revokedTools.proxy },
        },
        makeCall('read_data')
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /toolPolicy\.tools must be an array of non-empty strings/.test(
        err.message
      )
  );

  const revokedArgs = Proxy.revocable({}, {});
  revokedArgs.revoke();
  assert.throws(
    () =>
      assertToolCallAllowed(allowAgent, {
        type: 'tool_call',
        callId: 'call-revoked-args',
        tool: 'read_data',
        args: revokedArgs.proxy,
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /tool call must be a valid ToolCallV1 object/.test(err.message)
  );
});

test('assertToolCallAllowed handles mid-loop Proxy revocation and throwing getters cleanly', () => {
  const allowAgent = {
    ...baseAgent,
    toolPolicy: { mode: 'allow', tools: ['read_data'] },
  };

  let revokeMidLoop;
  const midLoopTools = Proxy.revocable(['read_data', 'write_data'], {
    get(target, prop, receiver) {
      if (prop === '1') {
        revokeMidLoop();
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  revokeMidLoop = midLoopTools.revoke;

  assert.throws(
    () =>
      assertToolCallAllowed(
        {
          ...baseAgent,
          toolPolicy: { mode: 'allow', tools: midLoopTools.proxy },
        },
        makeCall('read_data')
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /toolPolicy\.tools/.test(err.message)
  );

  const throwingCallGetter = {
    type: 'tool_call',
    callId: 'call-throw',
    get tool() {
      throw Object.create(null);
    },
    args: {},
  };
  assert.throws(
    () => assertToolCallAllowed(allowAgent, throwingCallGetter),
    (err) =>
      err instanceof Error &&
      /tool call must be a valid ToolCallV1 object/.test(err.message)
  );

  const throwingHasOwnProxy = new Proxy(makeCall('read_data'), {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'tool') {
        throw new RangeError('trap exploded');
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(
    () => assertToolCallAllowed(allowAgent, throwingHasOwnProxy),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /tool call must be a valid ToolCallV1 object/.test(err.message)
  );

  const throwingPolicyGetter = {
    ...baseAgent,
    get toolPolicy() {
      throw new RangeError('policy getter failed');
    },
  };
  assert.throws(
    () => assertToolCallAllowed(throwingPolicyGetter, makeCall('read_data')),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /toolPolicy must be a plain object/.test(err.message)
  );

  const throwingToolEntry = ['read_data'];
  Object.defineProperty(throwingToolEntry, 0, {
    enumerable: true,
    configurable: true,
    get() {
      throw new RangeError('entry getter failed');
    },
  });
  assert.throws(
    () =>
      assertToolCallAllowed(
        {
          ...baseAgent,
          toolPolicy: { mode: 'deny', tools: throwingToolEntry },
        },
        makeCall('read_data')
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /toolPolicy\.tools must contain only non-empty strings/.test(err.message)
  );
});

test('assertToolCallAllowed rejects prototype-stripped URL, URLSearchParams, Error, and huge sparse tool lists in O(1)', () => {
  const allowAgent = {
    ...baseAgent,
    toolPolicy: { mode: 'allow', tools: ['read_data'] },
  };

  const strippedUrl = Object.assign(
    Object.setPrototypeOf(new URL('https://example.test'), null),
    makeCall('read_data')
  );
  const strippedParams = Object.assign(
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    makeCall('read_data')
  );
  const spoofedProto = Object.create(null, {
    [Symbol.toStringTag]: { value: 'Object', configurable: true },
  });
  const inheritedTagError = Object.assign(
    Object.setPrototypeOf(new Error('boom'), spoofedProto),
    makeCall('read_data')
  );
  const uncloneableTagError = Object.defineProperty(
    Object.assign(
      Object.setPrototypeOf(new Error('boom', { cause: () => {} }), null),
      makeCall('read_data')
    ),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );

  for (const exoticCall of [
    strippedUrl,
    strippedParams,
    inheritedTagError,
    uncloneableTagError,
  ]) {
    assert.throws(
      () => assertToolCallAllowed(allowAgent, exoticCall),
      /tool call must be a valid ToolCallV1 object/
    );
  }

  const strippedUrlObj = Object.setPrototypeOf(
    new URL('https://example.test'),
    Object.prototype
  );
  const strippedParamsObj = Object.setPrototypeOf(
    new URLSearchParams('a=1'),
    Object.prototype
  );
  const strippedGen = Object.setPrototypeOf((function* () {})(), null);

  for (const exoticArgs of [
    strippedUrl,
    strippedUrlObj,
    strippedParams,
    strippedParamsObj,
    inheritedTagError,
    uncloneableTagError,
    strippedGen,
  ]) {
    assert.throws(
      () =>
        assertToolCallAllowed(allowAgent, {
          type: 'tool_call',
          callId: 'call-exotic-args',
          tool: 'read_data',
          args: exoticArgs,
        }),
      /tool call must be a valid ToolCallV1 object\. args must be a plain object\./
    );
  }

  const sparseTools = [];
  sparseTools[10_000_000] = 'delete_data';
  const start = performance.now();
  assert.throws(
    () =>
      assertToolCallAllowed(
        { ...baseAgent, toolPolicy: { mode: 'deny', tools: sparseTools } },
        makeCall('delete_data')
      ),
    /toolPolicy\.tools must contain only non-empty strings/
  );
  const elapsedMs = performance.now() - start;
  assert.ok(
    elapsedMs < 200,
    `expected O(1) sparse rejection, took ${elapsedMs}ms`
  );

  let lenReads = 0;
  const negZeroLenTools = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      assertToolCallAllowed(
        { ...baseAgent, toolPolicy: { mode: 'allow', tools: negZeroLenTools } },
        makeCall('read_data')
      ),
    /length changed during validation/
  );
});
