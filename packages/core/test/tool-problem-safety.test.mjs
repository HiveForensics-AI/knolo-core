import assert from 'node:assert/strict';
import test from 'node:test';
import {
  toolCallProblem,
  toolResultProblem,
} from '../dist/utils/tool_problem.js';

const validCall = {
  type: 'tool_call',
  callId: 'call-1',
  tool: 'search',
  args: { q: 'alpha' },
};

test('toolCallProblem rejects arrays, primitives, exotic objects, and revoked Proxies as non-plain objects', () => {
  const revoked = Proxy.revocable({ ...validCall }, {});
  revoked.revoke();

  const protoStrippedError = new Error('boom');
  Object.setPrototypeOf(protoStrippedError, null);
  const protoSpoofedError = new Error('boom2');
  Object.setPrototypeOf(protoSpoofedError, Object.prototype);
  const tagSpoofed = { ...validCall };
  Object.defineProperty(tagSpoofed, Symbol.toStringTag, { value: 'Custom' });

  const nonPlainValues = [
    null,
    undefined,
    42,
    'tool_call',
    true,
    [],
    ['tool_call'],
    new Date(),
    new Map(),
    new Set(),
    new RegExp('a'),
    new Uint8Array(2),
    new Error('err'),
    protoStrippedError,
    protoSpoofedError,
    tagSpoofed,
    Object.create({ ...validCall }),
    revoked.proxy,
  ];
  for (const input of nonPlainValues) {
    assert.equal(toolCallProblem(input), 'It must be a plain object.');
  }
});

test('toolCallProblem handles throwing getters, revoked Proxy traps, and null-prototype calls cleanly', () => {
  const throwingType = Object.defineProperty({ ...validCall }, 'type', {
    enumerable: true,
    get() {
      throw new Error('type boom');
    },
  });
  assert.equal(toolCallProblem(throwingType), 'type must be "tool_call".');

  const throwingCallId = Object.defineProperty({ ...validCall }, 'callId', {
    enumerable: true,
    get() {
      throw new Error('callId boom');
    },
  });
  assert.equal(
    toolCallProblem(throwingCallId),
    'callId must be a string that is not blank.'
  );

  const throwingTool = Object.defineProperty({ ...validCall }, 'tool', {
    enumerable: true,
    get() {
      throw new Error('tool boom');
    },
  });
  assert.equal(
    toolCallProblem(throwingTool),
    'tool must be a string that is not blank.'
  );

  const throwingArgs = Object.defineProperty({ ...validCall }, 'args', {
    enumerable: true,
    get() {
      throw new Error('args boom');
    },
  });
  assert.equal(toolCallProblem(throwingArgs), 'args must be a plain object.');

  const nullProto = Object.assign(Object.create(null), {
    type: 'tool_call',
    callId: 'c1',
    tool: 'search',
    args: '{"q":"alpha"}',
  });
  assert.equal(
    toolCallProblem(nullProto),
    'args must be a plain object, not a string. Parse the JSON of the model first.'
  );
});

test('toolResultProblem fails closed on revoked Proxies, arrays, exotic objects, and hostile call arguments', () => {
  const revokedResult = Proxy.revocable({}, {});
  revokedResult.revoke();

  for (const badResult of [
    null,
    undefined,
    7,
    [],
    new Date(),
    new Map(),
    revokedResult.proxy,
  ]) {
    assert.equal(
      toolResultProblem(badResult, validCall),
      'It must be an object with type, callId, tool, ok and output.'
    );
  }

  const revokedCall = Proxy.revocable({ callId: 'call-1', tool: 'search' }, {});
  revokedCall.revoke();
  assert.equal(
    toolResultProblem(
      { type: 'tool_result', callId: 'call-1', tool: 'search', ok: true },
      revokedCall.proxy
    ),
    'callId must be the callId of the call.'
  );

  // Missing callId on both result and malformed call must NOT match via undefined === undefined
  assert.equal(
    toolResultProblem({ type: 'tool_result', ok: true }, null),
    'callId must be the callId of the call.'
  );
  assert.equal(
    toolResultProblem(
      { type: 'tool_result', ok: true },
      Object.create({ callId: 'call-1', tool: 'search' })
    ),
    'callId must be the callId of the call.'
  );

  const throwingCall = {
    get callId() {
      throw new Error('call boom');
    },
    tool: 'search',
  };
  assert.equal(
    toolResultProblem(
      { type: 'tool_result', callId: 'call-1', tool: 'search', ok: true },
      throwingCall
    ),
    'callId must be the callId of the call.'
  );

  const throwingResultOk = Object.defineProperty(
    { type: 'tool_result', callId: 'call-1', tool: 'search' },
    'ok',
    {
      enumerable: true,
      get() {
        throw new Error('ok boom');
      },
    }
  );
  assert.equal(
    toolResultProblem(throwingResultOk, validCall),
    'ok must be true or false.'
  );

  const nullProtoResult = Object.assign(Object.create(null), {
    type: 'tool_result',
    callId: 'call-1',
    tool: 'search',
    ok: true,
  });
  const nullProtoCall = Object.assign(Object.create(null), {
    callId: 'call-1',
    tool: 'search',
  });
  assert.equal(
    toolResultProblem(nullProtoResult, nullProtoCall),
    'error must be left out when ok is true.'
  );
});
