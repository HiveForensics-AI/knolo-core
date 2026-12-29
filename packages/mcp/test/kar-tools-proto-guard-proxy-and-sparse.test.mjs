import assert from 'node:assert/strict';
import test from 'node:test';
import { McpServer } from '@modelcontextprotocol/server';
import { registerKarTools } from '../dist/kar-tools.js';

function createRegisteredTools() {
  const server = new McpServer({ name: 'kar-guard-test', version: '0.0.0' });
  registerKarTools(server, {
    service: {},
    agentId: 'mcp',
    graphs: new Map(),
  });
  return server._registeredTools;
}

test('guardProto fails closed on revoked Proxies and throwing traps instead of throwing raw TypeError', () => {
  const tools = createRegisteredTools();
  const evalSchema = tools['knolo_kar_evaluate'].inputSchema;
  const verifySchema = tools['knolo_kar_verify'].inputSchema;
  const cortexSchema = tools['knolo_cortex_verify'].inputSchema;

  const topRevoked = Proxy.revocable({}, {});
  topRevoked.revoke();

  const nestedRevoked = Proxy.revocable({}, {});
  nestedRevoked.revoke();

  const arrayRevoked = Proxy.revocable([], {});
  arrayRevoked.revoke();

  const throwingTrap = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('ownKeys trap exploded');
      },
    }
  );

  const throwingGetter = {};
  Object.defineProperty(throwingGetter, 'x', {
    enumerable: true,
    get() {
      throw new Error('getter exploded');
    },
  });

  for (const hostile of [
    topRevoked.proxy,
    { nested: nestedRevoked.proxy },
    { items: [arrayRevoked.proxy] },
    { trap: throwingTrap },
    { bad: throwingGetter },
  ]) {
    const evalRes = evalSchema.safeParse({
      mountId: 'support',
      proposition: 'customer may cancel',
      plan: hostile,
    });
    assert.equal(
      evalRes.success,
      false,
      'knolo_kar_evaluate must reject hostile plan'
    );

    const cortexRes = cortexSchema.safeParse({
      mountId: 'support',
      answer: hostile,
    });
    assert.equal(
      cortexRes.success,
      false,
      'knolo_cortex_verify must reject hostile answer'
    );

    const verifyRes = verifySchema.safeParse({
      mountId: 'support',
      proposition: 'customer may cancel',
      plan: { version: 1 },
      result: hostile,
    });
    assert.equal(
      verifyRes.success,
      false,
      'knolo_kar_verify must reject hostile result'
    );
  }
});

test('guardProto finishes in milliseconds on huge sparse arrays and still catches nested own __proto__', () => {
  const tools = createRegisteredTools();
  const evalSchema = tools['knolo_kar_evaluate'].inputSchema;

  const hugeSparse = [];
  hugeSparse[2_000_000_000] = { ok: true };

  const start = performance.now();
  const okRes = evalSchema.safeParse({
    mountId: 'support',
    proposition: 'customer may cancel',
    plan: { items: hugeSparse },
  });
  const elapsedMs = performance.now() - start;
  assert.equal(
    okRes.success,
    true,
    'valid sparse array without __proto__ should pass guardProto'
  );
  assert.ok(elapsedMs < 500, `sparse array scan took too long: ${elapsedMs}ms`);

  const hugeSparseWithProto = [];
  hugeSparseWithProto[2_000_000_000] = JSON.parse(
    '{"__proto__":{"polluted":true}}'
  );

  const startProto = performance.now();
  const protoRes = evalSchema.safeParse({
    mountId: 'support',
    proposition: 'customer may cancel',
    plan: { items: hugeSparseWithProto },
  });
  const elapsedProtoMs = performance.now() - startProto;
  assert.equal(
    protoRes.success,
    false,
    'sparse array containing own __proto__ must be rejected'
  );
  assert.ok(
    protoRes.error.issues.some((issue) => /__proto__/.test(issue.message)),
    'expected __proto__ validation error'
  );
  assert.ok(
    elapsedProtoMs < 500,
    `sparse array __proto__ scan took too long: ${elapsedProtoMs}ms`
  );
});

test('guardProto rejects own __proto__ defined directly on an array', () => {
  const tools = createRegisteredTools();
  const evalSchema = tools['knolo_kar_evaluate'].inputSchema;

  const poisonedArray = [];
  Object.defineProperty(poisonedArray, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    configurable: true,
  });

  const res = evalSchema.safeParse({
    mountId: 'support',
    proposition: 'customer may cancel',
    plan: { items: poisonedArray },
  });
  assert.equal(res.success, false);
  assert.ok(res.error.issues.some((issue) => /__proto__/.test(issue.message)));
});

test('guardProto handles cyclic object graphs and rejects excessive node counts safely', () => {
  const tools = createRegisteredTools();
  const evalSchema = tools['knolo_kar_evaluate'].inputSchema;

  const cyclic = { a: 1 };
  cyclic.self = cyclic;
  const cyclicRes = evalSchema.safeParse({
    mountId: 'support',
    proposition: 'customer may cancel',
    plan: cyclic,
  });
  assert.equal(cyclicRes.success, true);

  const hugeObj = {};
  for (let i = 0; i < 70000; i += 1) {
    hugeObj[`k${i}`] = i;
  }
  const hugeRes = evalSchema.safeParse({
    mountId: 'support',
    proposition: 'customer may cancel',
    plan: hugeObj,
  });
  assert.equal(
    hugeRes.success,
    false,
    'oversized object graph must be rejected cleanly'
  );
});
