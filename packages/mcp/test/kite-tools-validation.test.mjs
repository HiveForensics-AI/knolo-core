import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { registerKiteTools } from '../dist/kite-tools.js';

function fakeServer() {
  const tools = new Map();
  return {
    tools,
    registerTool(name, config, handler) {
      tools.set(name, { config, handler });
    },
  };
}

function fakeService() {
  return {
    async evaluateKite() {
      return { ok: true };
    },
    async verifyKite() {
      return { ok: true };
    },
  };
}

test('registerKiteTools validates server, plain own options, service, agentId, sessionId, and prepare fail-fast', () => {
  const srv = fakeServer();
  const svc = fakeService();
  const isImageInvalid = (err) =>
    err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID';

  assert.throws(
    () =>
      registerKiteTools(null, {
        service: svc,
        agentId: 'mcp',
        prepare: async () => {},
      }),
    isImageInvalid
  );
  assert.throws(() => registerKiteTools(srv, null), isImageInvalid);
  assert.throws(
    () =>
      registerKiteTools(
        srv,
        Object.create({
          service: svc,
          agentId: 'mcp',
          prepare: async () => {},
        })
      ),
    isImageInvalid
  );
  assert.throws(
    () =>
      registerKiteTools(srv, {
        service: {},
        agentId: 'mcp',
        prepare: async () => {},
      }),
    isImageInvalid
  );
  assert.throws(
    () =>
      registerKiteTools(srv, {
        service: svc,
        agentId: '   ',
        prepare: async () => {},
      }),
    isImageInvalid
  );
  assert.throws(
    () =>
      registerKiteTools(srv, {
        service: svc,
        agentId: 'mcp',
        sessionId: 123,
        prepare: async () => {},
      }),
    isImageInvalid
  );
  assert.throws(
    () =>
      registerKiteTools(srv, {
        service: svc,
        agentId: 'mcp',
        prepare: 'not-a-fn',
      }),
    isImageInvalid
  );
  assert.equal(srv.tools.size, 0);
});

test('KITE tool schemas reject array own __proto__, handle huge sparse arrays without linear DoS, and reject blank strings', () => {
  const srv = fakeServer();
  registerKiteTools(srv, {
    service: fakeService(),
    agentId: 'mcp',
    prepare: async () => {},
  });
  const evalSchema = srv.tools.get('knolo_kite_evaluate').config.inputSchema;

  // Own __proto__ defined on an array must be rejected.
  const evilArr = [];
  Object.defineProperty(evilArr, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    configurable: true,
  });
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: { list: evilArr },
      rules: {},
    }).success,
    false
  );

  // Huge sparse array must not trigger linear index scan.
  const hugeSparse = [];
  hugeSparse[10_000_000] = { ok: true };
  const started = performance.now();
  const sparseRes = evalSchema.safeParse({
    mountId: 'm1',
    contract: { list: hugeSparse },
    rules: {},
  });
  assert.equal(sparseRes.success, true);
  assert.ok(performance.now() - started < 500);

  // Whitespace-only mountId, question, and asOf are rejected.
  assert.equal(
    evalSchema.safeParse({ mountId: '   ', contract: {}, rules: {} }).success,
    false
  );
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: {},
      rules: {},
      question: '   ',
    }).success,
    false
  );
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: {},
      rules: {},
      asOf: '   ',
    }).success,
    false
  );
});
