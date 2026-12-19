import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  assertToolCallAllowed,
  isToolCallV1,
  isToolResultV1,
} from '../dist/index.js';
import {
  assertToolAllowed,
  isToolAllowed,
  isToolAllowedByPolicy,
  MAX_TOOL_POLICY_ENTRIES,
  validateAgentDefinition,
} from '../dist/agent.js';

function makeRevokedProxy(target = {}) {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}

test('isToolCallV1 reads each property once (anti-TOCTOU) and never throws on throwing/revoked proxies or getters', () => {
  let typeReads = 0;
  let callIdReads = 0;
  let toolReads = 0;
  let argsReads = 0;

  const call = {
    get type() {
      typeReads += 1;
      return typeReads === 1 ? 'tool_call' : 'wrong';
    },
    get callId() {
      callIdReads += 1;
      return callIdReads === 1 ? 'c-1' : '';
    },
    get tool() {
      toolReads += 1;
      return toolReads === 1 ? 'search' : '   ';
    },
    get args() {
      argsReads += 1;
      return argsReads === 1 ? { q: 'hi' } : null;
    },
  };
  assert.equal(isToolCallV1(call), true);
  assert.equal(typeReads, 1);
  assert.equal(callIdReads, 1);
  assert.equal(toolReads, 1);
  assert.equal(argsReads, 1);

  const throwingProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('proto trap');
      },
    }
  );
  assert.equal(isToolCallV1(throwingProxy), false);
  assert.equal(isToolCallV1(makeRevokedProxy()), false);
  assert.equal(
    isToolCallV1({
      type: 'tool_call',
      callId: 'c1',
      tool: 'search',
      args: makeRevokedProxy(),
    }),
    false
  );

  const throwingGetter = {
    type: 'tool_call',
    get callId() {
      throw new Error('getter boom');
    },
    tool: 'search',
    args: {},
  };
  assert.equal(isToolCallV1(throwingGetter), false);
});

test('isToolCallV1 and isToolResultV1 accept cross-realm plain objects and reject null-proto exotic built-ins and built-in prototypes', () => {
  const crossCall = vm.runInNewContext(
    '({ type: "tool_call", callId: "c1", tool: "search", args: { k: 1 } })'
  );
  assert.equal(isToolCallV1(crossCall), true);

  const crossResultOk = vm.runInNewContext(
    '({ type: "tool_result", callId: "c1", tool: "search", ok: true, output: 1 })'
  );
  assert.equal(isToolResultV1(crossResultOk), true);

  const crossResultErr = vm.runInNewContext(
    '({ type: "tool_result", callId: "c1", tool: "search", ok: false, error: { message: "boom", code: "E1" } })'
  );
  assert.equal(isToolResultV1(crossResultErr), true);

  // Exotic built-ins with null prototype and built-in prototypes must be rejected.
  const nullProtoExotics = [
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(new SharedArrayBuffer(8), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(new String('x'), null),
    Object.setPrototypeOf(new Number(1), null),
    Object.setPrototypeOf(new Boolean(false), null),
    Object.setPrototypeOf(Object(Symbol('s')), null),
    Object.setPrototypeOf(Object(1n), null),
    Object.setPrototypeOf(new Error('boom'), null),
    Date.prototype,
    Map.prototype,
    Set.prototype,
  ];
  for (const exotic of nullProtoExotics) {
    assert.equal(
      isToolCallV1({
        type: 'tool_call',
        callId: 'c1',
        tool: 'search',
        args: exotic,
      }),
      false
    );
  }

  const nullDate = Object.setPrototypeOf(new Date(), null);
  Object.assign(nullDate, {
    type: 'tool_call',
    callId: 'c1',
    tool: 'search',
    args: {},
  });
  assert.equal(isToolCallV1(nullDate), false);
});

test('isToolResultV1 reads ok, error, message, and code once (anti-TOCTOU) and never throws on proxies or throwing error getter when ok is true', () => {
  let okReads = 0;
  let errorReads = 0;
  let msgReads = 0;
  let codeReads = 0;

  const result = {
    type: 'tool_result',
    callId: 'c-2',
    tool: 'fetch',
    get ok() {
      okReads += 1;
      return okReads === 1 ? false : true;
    },
    get error() {
      errorReads += 1;
      return errorReads === 1
        ? {
            get message() {
              msgReads += 1;
              return msgReads === 1 ? 'failed' : '';
            },
            get code() {
              codeReads += 1;
              return codeReads === 1 ? 'ERR' : '   ';
            },
          }
        : null;
    },
  };
  assert.equal(isToolResultV1(result), true);
  assert.equal(okReads, 1);
  assert.equal(errorReads, 1);
  assert.equal(msgReads, 1);
  assert.equal(codeReads, 1);

  // ok: true with a throwing error getter must return false without throwing.
  const okThrowingError = {
    type: 'tool_result',
    callId: 'c-3',
    tool: 'fetch',
    ok: true,
    get error() {
      throw new Error('error getter boom');
    },
  };
  assert.equal(isToolResultV1(okThrowingError), false);

  // Throwing and revoked proxies return false instead of throwing.
  const trapProxy = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new Error('trap');
      },
    }
  );
  assert.equal(isToolResultV1(trapProxy), false);
  assert.equal(isToolResultV1(makeRevokedProxy()), false);
  assert.equal(
    isToolResultV1({
      type: 'tool_result',
      callId: 'c-4',
      tool: 'fetch',
      ok: false,
      error: makeRevokedProxy(),
    }),
    false
  );
});

test('assertToolCallAllowed accepts cross-realm plain objects and enforces allow/deny matrix equivalently to assertToolAllowed', () => {
  const allowAgent = vm.runInNewContext(
    '({ id: "agent-1", toolPolicy: { mode: "allow", tools: ["search"] } })'
  );
  const denyAgent = vm.runInNewContext(
    '({ id: "agent-2", toolPolicy: { mode: "deny", tools: ["shell"] } })'
  );
  const searchCall = vm.runInNewContext(
    '({ type: "tool_call", callId: "c1", tool: "search", args: { q: "x" } })'
  );
  const shellCall = vm.runInNewContext(
    '({ type: "tool_call", callId: "c2", tool: "shell", args: {} })'
  );

  // allow mode: listed allowed, unlisted denied
  assert.doesNotThrow(() => assertToolCallAllowed(allowAgent, searchCall));
  assert.throws(
    () => assertToolCallAllowed(allowAgent, shellCall),
    /does not allow tool: shell/
  );

  // deny mode: listed denied, unlisted allowed
  assert.throws(
    () => assertToolCallAllowed(denyAgent, shellCall),
    /does not allow tool: shell/
  );
  assert.doesNotThrow(() => assertToolCallAllowed(denyAgent, searchCall));

  // Equivalence matrix against assertToolAllowed on same-realm agents
  for (const mode of ['allow', 'deny']) {
    const agent = { id: 'eq-agent', toolPolicy: { mode, tools: ['search'] } };
    for (const tool of ['search', 'shell']) {
      const expected = isToolAllowed(agent, tool);
      const call = { type: 'tool_call', callId: 'c-eq', tool, args: {} };
      if (expected) {
        assert.doesNotThrow(() => assertToolAllowed(agent, tool));
        assert.doesNotThrow(() => assertToolCallAllowed(agent, call));
      } else {
        assert.throws(
          () => assertToolAllowed(agent, tool),
          /does not allow tool/
        );
        assert.throws(
          () => assertToolCallAllowed(agent, call),
          /does not allow tool/
        );
      }
    }
  }
});

test('MAX_TOOL_POLICY_ENTRIES (10,000) is enforced consistently across validateAgentDefinition, isToolAllowed, assertToolAllowed, and assertToolCallAllowed (v5 C1)', () => {
  assert.equal(MAX_TOOL_POLICY_ENTRIES, 10_000);
  const makeCompleteAgent = (count) => ({
    version: 1,
    id: 'full-agent',
    name: 'Full Agent',
    systemPrompt: { format: 'markdown', template: 'You are a test agent.' },
    retrievalDefaults: { namespace: ['default'] },
    toolPolicy: {
      mode: 'allow',
      tools: Array.from({ length: count }, (_, i) =>
        i === 0 ? 'search' : `tool-${i}`
      ),
    },
  });
  const call = { type: 'tool_call', callId: 'c1', tool: 'search', args: {} };

  const agent10k = makeCompleteAgent(10_000);
  assert.doesNotThrow(() => validateAgentDefinition(agent10k));
  assert.equal(isToolAllowed(agent10k, 'search'), true);
  assert.doesNotThrow(() => assertToolAllowed(agent10k, 'search'));
  assert.doesNotThrow(() => assertToolCallAllowed(agent10k, call));

  const agent10k1 = makeCompleteAgent(10_001);
  assert.throws(
    () => validateAgentDefinition(agent10k1),
    /must not exceed 10000 entries/
  );
  assert.equal(isToolAllowed(agent10k1, 'search'), false);
  assert.throws(
    () => assertToolAllowed(agent10k1, 'search'),
    /does not allow tool/
  );
  assert.throws(
    () => assertToolCallAllowed(agent10k1, call),
    /must not exceed 10000 entries/
  );
});

test('assertToolCallAllowed bounds toolPolicy.tools length (DoS prevention) and rejects length-mutating, sparse, or forged-error arrays', () => {
  const call = { type: 'tool_call', callId: 'c1', tool: 'search', args: {} };

  // Oversized array (10,001 entries) must fail fast without iterating 10,001+ items.
  const giant = new Array(10_001);
  giant[0] = 'search';
  assert.throws(
    () =>
      assertToolCallAllowed(
        { id: 'a1', toolPolicy: { mode: 'allow', tools: giant } },
        call
      ),
    /must not exceed 10000 entries/
  );

  // Exact boundary (10,000 entries) is accepted (positive control).
  const atLimit = Array.from({ length: 10_000 }, (_, i) =>
    i === 0 ? 'search' : `tool-${i}`
  );
  assert.doesNotThrow(() =>
    assertToolCallAllowed(
      { id: 'a1', toolPolicy: { mode: 'allow', tools: atLimit } },
      call
    )
  );

  // Length mutation mid-iteration must be rejected.
  const mutating = ['search', 'other'];
  Object.defineProperty(mutating, 0, {
    configurable: true,
    enumerable: true,
    get() {
      mutating.length = 1;
      return 'search';
    },
  });
  assert.throws(
    () =>
      assertToolCallAllowed(
        { id: 'a1', toolPolicy: { mode: 'allow', tools: mutating } },
        call
      ),
    /length changed during validation/
  );

  // Forged error message from a throwing getter on tools[0] must NOT be rethrown verbatim.
  const forged = ['search'];
  Object.defineProperty(forged, 0, {
    configurable: true,
    enumerable: true,
    get() {
      throw new Error('agent a1 toolPolicy.tools FORGED INJECTED MESSAGE');
    },
  });
  assert.throws(
    () =>
      assertToolCallAllowed(
        { id: 'a1', toolPolicy: { mode: 'allow', tools: forged } },
        call
      ),
    (err) =>
      err instanceof Error &&
      err.message ===
        'agent a1 toolPolicy.tools must contain only non-empty strings.'
  );

  // Sparse hole must be rejected.
  const sparse = ['search'];
  sparse.length = 2;
  assert.throws(
    () =>
      assertToolCallAllowed(
        { id: 'a1', toolPolicy: { mode: 'allow', tools: sparse } },
        call
      ),
    /must contain only non-empty strings/
  );
});

test('assertToolCallAllowed and isToolResultV1 resist Object.prototype pollution, throwing Proxies, and revoked Proxies', () => {
  const call = { type: 'tool_call', callId: 'c1', tool: 'search', args: {} };
  const agent = {
    id: 'a1',
    toolPolicy: { mode: 'allow', tools: ['search'] },
  };

  let setterCalls = 0;
  Object.defineProperty(Object.prototype, '0', {
    configurable: true,
    set() {
      setterCalls += 1;
    },
  });
  Object.defineProperty(Object.prototype, 'toolPolicy', {
    configurable: true,
    value: { mode: 'deny', tools: ['search'] },
  });
  Object.defineProperty(Object.prototype, 'mode', {
    configurable: true,
    value: 'allow',
  });
  Object.defineProperty(Object.prototype, 'tools', {
    configurable: true,
    value: ['search'],
  });
  Object.defineProperty(Object.prototype, 'error', {
    configurable: true,
    value: { message: 'inherited-error' },
  });
  Object.defineProperty(Object.prototype, 'code', {
    configurable: true,
    value: '   ',
  });
  Object.defineProperty(Object.prototype, 'get', {
    configurable: true,
    value() {
      return 'polluted';
    },
  });
  try {
    assert.doesNotThrow(() => assertToolCallAllowed(agent, call));
    assert.equal(setterCalls, 0);
    // Agent without own toolPolicy must ignore inherited Object.prototype.toolPolicy.
    assert.doesNotThrow(() => assertToolCallAllowed({ id: 'a2' }, call));
    // Policy missing own mode/tools must reject despite Object.prototype.mode/tools.
    assert.throws(
      () => assertToolCallAllowed({ id: 'a3', toolPolicy: {} }, call),
      /toolPolicy.mode must be 'allow' or 'deny'/
    );
    assert.throws(
      () =>
        assertToolCallAllowed(
          { id: 'a4', toolPolicy: { mode: 'allow' } },
          call
        ),
      /toolPolicy.tools must be an array/
    );
    // isToolResultV1 must ignore inherited Object.prototype.error and Object.prototype.code.
    assert.equal(
      isToolResultV1({
        type: 'tool_result',
        callId: 'c1',
        tool: 'search',
        ok: true,
      }),
      true
    );
    assert.equal(
      isToolResultV1({
        type: 'tool_result',
        callId: 'c1',
        tool: 'search',
        ok: false,
        error: { message: 'real failure' },
      }),
      true
    );
  } finally {
    delete Object.prototype['0'];
    delete Object.prototype.get;
    delete Object.prototype.toolPolicy;
    delete Object.prototype.mode;
    delete Object.prototype.tools;
    delete Object.prototype.error;
    delete Object.prototype.code;
  }

  // Throwing and revoked Proxy traps map cleanly to domain errors (no raw V8/proxy leak).
  const badProxy = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new Error('raw trap');
      },
    }
  );
  assert.throws(
    () => assertToolCallAllowed(agent, badProxy),
    /tool call must be a valid ToolCallV1 object/
  );
  assert.throws(
    () => assertToolCallAllowed(badProxy, call),
    /agent must be a valid AgentDefinitionV1 object/
  );
  assert.throws(
    () => assertToolCallAllowed(agent, makeRevokedProxy()),
    /tool call must be a valid ToolCallV1 object/
  );
  assert.throws(
    () => assertToolCallAllowed(makeRevokedProxy(), call),
    /agent must be a valid AgentDefinitionV1 object/
  );
  assert.throws(
    () =>
      assertToolCallAllowed({ id: 'a1', toolPolicy: makeRevokedProxy() }, call),
    /agent a1 toolPolicy must be a plain object/
  );
  assert.throws(
    () =>
      assertToolCallAllowed(
        {
          id: 'a1',
          toolPolicy: { mode: 'allow', tools: makeRevokedProxy([]) },
        },
        call
      ),
    /agent a1 toolPolicy.tools must be an array of non-empty strings/
  );
});

test('isToolCallV1 rejects prototype-stripped DataView args over detached or out-of-bounds resizable buffers', () => {
  const detached = new ArrayBuffer(8);
  const detachedView = new DataView(detached);
  Object.setPrototypeOf(detachedView, null);
  structuredClone(detached, { transfer: [detached] });
  assert.equal(detached.byteLength, 0);
  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const oobView = new DataView(rab, 8, 8);
  Object.setPrototypeOf(oobView, null);
  rab.resize(4);
  for (const view of [detachedView, oobView]) {
    assert.equal(
      isToolCallV1({
        type: 'tool_call',
        callId: 'c1',
        tool: 'search',
        args: view,
      }),
      false
    );
    assert.equal(isToolCallV1(view), false);
    assert.throws(
      () =>
        assertToolCallAllowed(
          { id: 'a1' },
          {
            type: 'tool_call',
            callId: 'c1',
            tool: 'search',
            args: view,
          }
        ),
      /tool call must be a valid ToolCallV1 object/
    );
  }
});

test('tool guards never run Promise constructor / Symbol.species user code', () => {
  let calls = 0;
  const getterCtor = Object.setPrototypeOf(Promise.resolve(), null);
  Object.defineProperty(getterCtor, 'constructor', {
    get() {
      calls += 1;
      return Promise;
    },
  });
  const speciesCtor = Object.setPrototypeOf(Promise.resolve(), null);
  speciesCtor.constructor = {
    get [Symbol.species]() {
      calls += 1;
      return Promise;
    },
  };
  const fnCtor = Object.setPrototypeOf(Promise.resolve(), null);
  fnCtor.constructor = function Evil() {
    calls += 1;
  };
  const numericCtor = Object.setPrototypeOf(Promise.resolve(), null);
  numericCtor.constructor = 1;
  const bare = Object.setPrototypeOf(Promise.resolve(), null);
  const call = (args) => ({
    type: 'tool_call',
    callId: 'c1',
    tool: 'search',
    args,
  });

  // Accessor / function-valued constructor and bare Promises are rejected as args.
  for (const p of [getterCtor, fnCtor, bare]) {
    assert.equal(isToolCallV1(call(p)), false);
    assert.throws(() => assertToolCallAllowed({ id: 'a1' }, call(p)));
  }
  // Object-valued / primitive own constructor: probe skipped (documented pure-ES
  // limit for args), so no user code runs and the guard does not throw.
  assert.equal(isToolCallV1(call(speciesCtor)), true);
  assert.equal(isToolCallV1(call(numericCtor)), true);

  // Structured envelopes (call / agent / toolPolicy) reject any own constructor.
  for (const p of [getterCtor, speciesCtor, fnCtor, numericCtor]) {
    const envelope = Object.assign(p, call({}));
    assert.throws(
      () => assertToolCallAllowed({ id: 'a1' }, envelope),
      /tool call must be a valid ToolCallV1 object/
    );
    assert.equal(isToolCallV1(envelope), false);
  }
  for (const p of [getterCtor, speciesCtor, fnCtor, numericCtor]) {
    const resultEnvelope = Object.assign(p, {
      type: 'tool_result',
      callId: 'c1',
      tool: 'search',
      ok: true,
      output: null,
    });
    assert.equal(isToolResultV1(resultEnvelope), false);
  }
  for (const make of [
    () => {
      const p = Object.setPrototypeOf(Promise.resolve(), null);
      Object.defineProperty(p, 'constructor', {
        get() {
          calls += 1;
          return Promise;
        },
      });
      return p;
    },
    () => {
      const p = Object.setPrototypeOf(Promise.resolve(), null);
      p.constructor = {
        get [Symbol.species]() {
          calls += 1;
          return Promise;
        },
      };
      return p;
    },
    () => {
      const p = Object.setPrototypeOf(Promise.resolve(), null);
      p.constructor = function Evil() {
        calls += 1;
      };
      return p;
    },
    () => {
      const p = Object.setPrototypeOf(Promise.resolve(), null);
      p.constructor = 1;
      return p;
    },
  ]) {
    const error = make();
    error.message = 'boom';
    assert.equal(
      isToolResultV1({
        type: 'tool_result',
        callId: 'c1',
        tool: 'search',
        ok: false,
        error,
      }),
      false
    );
  }
  assert.equal(calls, 0);
  const policyPromise = Object.setPrototypeOf(Promise.resolve(), null);
  policyPromise.constructor = 1;
  policyPromise.mode = 'allow';
  policyPromise.tools = ['search'];
  assert.throws(
    () =>
      assertToolCallAllowed({ id: 'a1', toolPolicy: policyPromise }, call({})),
    /toolPolicy must be a plain object/
  );

  // Polluted Object[Symbol.species]: the probe is skipped instead of running it.
  Object.defineProperty(Object, Symbol.species, {
    configurable: true,
    get() {
      calls += 1;
      return Promise;
    },
  });
  try {
    isToolCallV1(
      call(Object.setPrototypeOf(Promise.resolve(), Object.prototype))
    );
    assert.equal(isToolCallV1(call({ q: 1 })), true);
  } finally {
    delete Object[Symbol.species];
  }
  assert.equal(calls, 0);

  // JSON-shaped args with an own data constructor stay valid (compatibility).
  assert.equal(isToolCallV1(call({ constructor: 'x' })), true);
  assert.equal(isToolCallV1(call(JSON.parse('{"constructor":{"a":1}}'))), true);
});

test('tool guards reject cross-realm Date/Error/RegExp prototypes and keep cross-realm plain args', () => {
  const call = (args) => ({
    type: 'tool_call',
    callId: 'c1',
    tool: 'search',
    args,
  });
  for (const expr of [
    'Date.prototype',
    'Error.prototype',
    'RegExp.prototype',
  ]) {
    const foreign = vm.runInNewContext(expr);
    assert.equal(isToolCallV1(call(foreign)), false);
    assert.equal(
      isToolResultV1({
        type: 'tool_result',
        callId: 'c1',
        tool: 'search',
        ok: false,
        error: foreign,
      }),
      false
    );
  }
  assert.equal(isToolCallV1(call(vm.runInNewContext('({ q: 1 })'))), true);
});

test('assertToolCallAllowed reports invalid toolPolicy.tools lengths separately from the 10000-entry bound', () => {
  const call = { type: 'tool_call', callId: 'c1', tool: 'search', args: {} };
  for (const badLength of [-1, Number.NaN, '3', 1.5, 2 ** 53]) {
    const tools = new Proxy(['search'], {
      get(target, key, receiver) {
        if (key === 'length') return badLength;
        return Reflect.get(target, key, receiver);
      },
    });
    assert.throws(
      () =>
        assertToolCallAllowed(
          { id: 'a1', toolPolicy: { mode: 'allow', tools } },
          call
        ),
      (error) =>
        /toolPolicy.tools must be an array of non-empty strings/.test(
          error.message
        ) && !/must not exceed/.test(error.message)
    );
  }
  const giant = new Array(10_001);
  assert.throws(
    () =>
      assertToolCallAllowed(
        { id: 'a1', toolPolicy: { mode: 'allow', tools: giant } },
        call
      ),
    /must not exceed 10000 entries/
  );
});

test('agent toolPolicy resists Proxy TOCTOU length flips, revoked Proxies, throwing length, and unknown modes fail-closed', () => {
  const makeAgent = (tools) => ({
    id: 'agent-1',
    version: 1,
    systemPrompt: ['hello'],
    retrievalDefaults: { namespace: ['default'] },
    toolPolicy: { mode: 'allow', tools },
  });

  // 1. Proxy TOCTOU: returns 1 on first length read, then 100_000 on subsequent reads
  const makeToctouTools = () => {
    let reads = 0;
    return new Proxy(['search'], {
      get(target, key, receiver) {
        if (key === 'length') {
          reads += 1;
          return reads === 1 ? 1 : 100_000;
        }
        return Reflect.get(target, key, receiver);
      },
    });
  };
  assert.equal(isToolAllowed(makeAgent(makeToctouTools()), 'search'), false);
  assert.throws(
    () => assertToolAllowed(makeAgent(makeToctouTools()), 'search'),
    /does not allow tool/
  );
  assert.throws(
    () => validateAgentDefinition(makeAgent(makeToctouTools())),
    /toolPolicy.tools must be a string array/
  );

  // 2. Revoked Proxy as rawTools, policy, or agent fails closed in isToolAllowed without raw TypeError
  const revTools = Proxy.revocable(['search'], {});
  revTools.revoke();
  assert.equal(isToolAllowed(makeAgent(revTools.proxy), 'search'), false);
  assert.throws(
    () => validateAgentDefinition(makeAgent(revTools.proxy)),
    /toolPolicy.tools must be a string array/
  );

  const revAgent = Proxy.revocable(makeAgent(['search']), {});
  revAgent.revoke();
  assert.equal(isToolAllowed(revAgent.proxy, 'search'), false);

  // 3. Throwing length getter and Symbol length fail closed in isToolAllowed and normalize in validateAgentDefinition
  const throwingLenTools = new Proxy(['search'], {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('length boom');
      return Reflect.get(target, key, receiver);
    },
  });
  assert.equal(isToolAllowed(makeAgent(throwingLenTools), 'search'), false);
  assert.throws(
    () => validateAgentDefinition(makeAgent(throwingLenTools)),
    /toolPolicy.tools must be a string array/
  );

  const symbolLenTools = new Proxy(['search'], {
    get(target, key, receiver) {
      if (key === 'length') return Symbol('len');
      return Reflect.get(target, key, receiver);
    },
  });
  assert.equal(isToolAllowed(makeAgent(symbolLenTools), 'search'), false);
  assert.throws(
    () => validateAgentDefinition(makeAgent(symbolLenTools)),
    /toolPolicy.tools must be a string array/
  );

  // 4. isToolAllowedByPolicy fails closed on any runtime mode outside 'allow' | 'deny'
  for (const badMode of ['unknown', '', null, undefined, 123, 'ALLOW']) {
    assert.equal(isToolAllowedByPolicy(badMode, ['other'], 'search'), false);
    assert.equal(isToolAllowedByPolicy(badMode, ['search'], 'search'), false);
  }
});
