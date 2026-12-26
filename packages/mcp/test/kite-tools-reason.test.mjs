import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { registerKiteTools } from '../dist/kite-tools.js';

function fakeServer() {
  const tools = new Map();
  return {
    tools,
    registerTool(name, spec, handler) {
      tools.set(name, { spec, handler });
    },
  };
}

function validOptions() {
  return {
    service: {
      evaluateKite: async () => ({}),
      verifyKite: async () => ({}),
    },
    agentId: 'agent-1',
    prepare: async () => {},
  };
}

test('registerKiteTools names the missing method, offending option field, and received type', () => {
  assert.throws(
    () => registerKiteTools(null, validOptions()),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KITE tool registration requires an MCP server\. server must be an object, got null\./.test(
        err.message
      )
  );
  assert.throws(
    () => registerKiteTools({}, validOptions()),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KITE tool registration requires an MCP server\. server\.registerTool must be a function, got undefined\./.test(
        err.message
      )
  );
  assert.throws(
    () => registerKiteTools(fakeServer(), []),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KITE tool registration options must be an object\. Got array\./.test(
        err.message
      )
  );
  assert.throws(
    () =>
      registerKiteTools(fakeServer(), { ...validOptions(), service: 'bad' }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KITE tool registration requires a valid service\. options\.service must be an object, got string\./.test(
        err.message
      )
  );
  assert.throws(
    () =>
      registerKiteTools(fakeServer(), {
        ...validOptions(),
        service: { verifyKite: async () => ({}) },
      }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KITE tool registration requires a valid service\. options\.service\.evaluateKite must be a function, got undefined\./.test(
        err.message
      )
  );
  assert.throws(
    () =>
      registerKiteTools(fakeServer(), {
        ...validOptions(),
        service: { evaluateKite: async () => ({}) },
      }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KITE tool registration requires a valid service\. options\.service\.verifyKite must be a function, got undefined\./.test(
        err.message
      )
  );
  assert.throws(
    () => registerKiteTools(fakeServer(), { ...validOptions(), agentId: 42 }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KITE tool registration requires a non-empty agentId\. options\.agentId must be a string, got number\./.test(
        err.message
      )
  );
  assert.throws(
    () =>
      registerKiteTools(fakeServer(), { ...validOptions(), agentId: '   ' }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KITE tool registration requires a non-empty agentId\. options\.agentId must not be blank\./.test(
        err.message
      )
  );
  assert.throws(
    () => registerKiteTools(fakeServer(), { ...validOptions(), sessionId: 99 }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KITE tool registration sessionId must be a string when present\. Got number\./.test(
        err.message
      )
  );
  assert.throws(
    () =>
      registerKiteTools(fakeServer(), { ...validOptions(), prepare: 'nope' }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KITE tool registration requires a prepare function\. options\.prepare must be a function, got string\./.test(
        err.message
      )
  );
});

test('KITE JSON schema reports the exact nested path of an own __proto__ property and sanitizes hostile keys', () => {
  const server = fakeServer();
  registerKiteTools(server, validOptions());
  const schema = server.tools.get('knolo_kite_evaluate').spec.inputSchema;

  const badNested = JSON.parse(
    '{"clauses":[{"ok":true},{"__proto__":{"admin":true}}]}'
  );
  const parsed = schema.safeParse({
    mountId: 'm1',
    contract: {},
    rules: badNested,
  });
  assert.equal(parsed.success, false);
  const messages = parsed.error.issues.map((issue) => issue.message).join(' ');
  assert.match(
    messages,
    /KITE JSON objects must not contain an own __proto__ property\. Found at clauses\[1\]\.__proto__\./
  );

  const hostileKey = `\n\x1b[31mINJECT\x1b[0m${'k'.repeat(50000)}`;
  const inner = Object.defineProperty({}, '__proto__', {
    value: { bad: true },
    enumerable: true,
    configurable: true,
    writable: true,
  });
  const hostileContract = { [hostileKey]: inner };
  const hostileRes = schema.safeParse({
    mountId: 'm1',
    contract: hostileContract,
    rules: {},
  });
  assert.equal(hostileRes.success, false);
  const hostileMsg = hostileRes.error.issues
    .map((issue) => issue.message)
    .join(' ');
  assert.match(
    hostileMsg,
    /KITE JSON objects must not contain an own __proto__ property\. Found at /
  );
  assert.match(hostileMsg, /\.__proto__\./);
  assert.equal(hostileMsg.includes('\n'), false);
  assert.equal(hostileMsg.includes('\x1b'), false);
  assert.ok(hostileMsg.length < 300);
});

test('registerKiteTools and KITE JSON schema fail closed on revoked Proxy inputs without throwing TypeError', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  const isImageInvalid = (pattern) => (err) =>
    err instanceof KnoloPluginError &&
    err.code === 'IMAGE_INVALID' &&
    pattern.test(err.message);

  assert.throws(
    () => registerKiteTools(revoked, validOptions()),
    isImageInvalid(/server must be an object, got object\./)
  );
  assert.throws(
    () =>
      registerKiteTools(
        {
          get registerTool() {
            throw new Error('boom');
          },
        },
        validOptions()
      ),
    isImageInvalid(/server\.registerTool must be a function, got undefined\./)
  );
  assert.throws(
    () => registerKiteTools(fakeServer(), revoked),
    isImageInvalid(
      /KITE tool registration options must be an object\. Got object\./
    )
  );
  assert.throws(
    () =>
      registerKiteTools(fakeServer(), {
        ...validOptions(),
        service: revoked,
      }),
    isImageInvalid(/options\.service must be an object, got object\./)
  );
  assert.throws(
    () =>
      registerKiteTools(fakeServer(), {
        ...validOptions(),
        agentId: revoked,
      }),
    isImageInvalid(/options\.agentId must be a string, got object\./)
  );
  assert.throws(
    () =>
      registerKiteTools(fakeServer(), {
        ...validOptions(),
        sessionId: revoked,
      }),
    isImageInvalid(
      /KITE tool registration sessionId must be a string when present\. Got object\./
    )
  );
  assert.throws(
    () =>
      registerKiteTools(fakeServer(), {
        ...validOptions(),
        prepare: revoked,
      }),
    isImageInvalid(/options\.prepare must be a function, got object\./)
  );

  const server = fakeServer();
  registerKiteTools(server, validOptions());
  const schema = server.tools.get('knolo_kite_evaluate').spec.inputSchema;
  const topRes = schema.safeParse({
    mountId: 'm1',
    contract: revoked,
    rules: {},
  });
  assert.equal(topRes.success, false);
  assert.doesNotThrow(() =>
    schema.safeParse({
      mountId: 'm1',
      contract: { nested: revoked },
      rules: {},
    })
  );
});
