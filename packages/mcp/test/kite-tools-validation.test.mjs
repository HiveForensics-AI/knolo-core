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

test('KITE tool schemas snapshot getter inputs once and reject exotics, custom toJSON, cycles, non-finite numbers, and excessive depth', () => {
  const srv = fakeServer();
  registerKiteTools(srv, {
    service: fakeService(),
    agentId: 'mcp',
    prepare: async () => {},
  });
  const evalSchema = srv.tools.get('knolo_kite_evaluate').config.inputSchema;

  // TOCTOU getter must be read exactly once during parsing.
  let reads = 0;
  const toctouContract = {};
  Object.defineProperty(toctouContract, 'safe', {
    enumerable: true,
    get() {
      reads += 1;
      if (reads > 1) {
        throw new Error('TOCTOU second read');
      }
      return 'v1';
    },
  });
  const parsed = evalSchema.safeParse({
    mountId: 'm1',
    contract: toctouContract,
    rules: {},
  });
  assert.equal(parsed.success, true);
  assert.equal(reads, 1);
  assert.equal(parsed.data.contract.safe, 'v1');

  // Custom toJSON method or getter must be rejected.
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: { toJSON: () => ({ spoofed: true }) },
      rules: {},
    }).success,
    false
  );
  const getterToJson = {};
  Object.defineProperty(getterToJson, 'toJSON', {
    enumerable: true,
    get: () => () => ({}),
  });
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: getterToJson,
      rules: {},
    }).success,
    false
  );

  // Exotic / builtin objects (including prototype-stripped ones) and revoked proxies must be rejected.
  const strippedMap = new Map([['a', 1]]);
  Object.setPrototypeOf(strippedMap, null);
  const strippedPromise = Promise.resolve(1);
  Object.setPrototypeOf(strippedPromise, null);
  const strippedError = new Error('stripped');
  Object.setPrototypeOf(strippedError, null);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const exotic of [
    new Date(),
    new Map([['a', 1]]),
    new Uint8Array([1, 2, 3]),
    new Error('boom'),
    { [Symbol.toStringTag]: 'Spoofed' },
    strippedMap,
    strippedPromise,
    strippedError,
    revoked.proxy,
  ]) {
    assert.equal(
      evalSchema.safeParse({
        mountId: 'm1',
        contract: { nested: exotic },
        rules: {},
      }).success,
      false
    );
  }

  // Circular references and non-finite numbers must be rejected.
  const cyc = {};
  cyc.self = cyc;
  assert.equal(
    evalSchema.safeParse({ mountId: 'm1', contract: cyc, rules: {} }).success,
    false
  );
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: { x: Number.NaN },
      rules: {},
    }).success,
    false
  );

  // Excessive depth (> 64) must be rejected.
  let deep = { leaf: 1 };
  for (let i = 0; i < 70; i += 1) deep = { next: deep };
  assert.equal(
    evalSchema.safeParse({ mountId: 'm1', contract: deep, rules: {} }).success,
    false
  );
});
