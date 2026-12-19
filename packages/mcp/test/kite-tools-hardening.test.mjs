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
    async evaluateKite(req) {
      return { ok: true, req };
    },
    async verifyKite(req) {
      return { ok: true, req };
    },
  };
}

test('registerKiteTools captures server.registerTool and service methods once (anti-TOCTOU)', async () => {
  const tools = new Map();
  let registerReads = 0;
  const server = {
    get registerTool() {
      registerReads += 1;
      if (registerReads > 1) {
        throw new Error('registerTool re-read');
      }
      return (name, config, handler) => {
        tools.set(name, { config, handler });
      };
    },
  };

  let evalReads = 0;
  let verifyReads = 0;
  const service = {
    get evaluateKite() {
      evalReads += 1;
      if (evalReads > 1) {
        return async () => ({ hijacked: true });
      }
      return async (req) => ({ evaluated: true, mountId: req.mountId });
    },
    get verifyKite() {
      verifyReads += 1;
      if (verifyReads > 1) {
        return async () => ({ hijacked: true });
      }
      return async (req) => ({ verified: true, mountId: req.mountId });
    },
  };

  registerKiteTools(server, {
    service,
    agentId: 'mcp',
    prepare: async () => {},
  });

  assert.equal(registerReads, 1);
  assert.equal(evalReads, 1);
  assert.equal(verifyReads, 1);

  const evalRes = await tools.get('knolo_kite_evaluate').handler({
    mountId: 'm1',
    contract: {},
    rules: {},
  });
  const evalPayload = JSON.parse(evalRes.content[0].text);
  assert.equal(evalPayload.evaluated, true);
  assert.equal(evalReads, 1);

  const verifyRes = await tools.get('knolo_kite_verify').handler({
    mountId: 'm1',
    contract: {},
    rules: {},
    certificate: {},
  });
  const verifyPayload = JSON.parse(verifyRes.content[0].text);
  assert.equal(verifyPayload.verified, true);
  assert.equal(verifyReads, 1);
});

test('registerKiteTools fails closed with IMAGE_INVALID on revoked Proxy server, options, and service', () => {
  const srv = fakeServer();
  const svc = fakeService();
  const isImageInvalid = (err) =>
    err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID';

  const revServer = Proxy.revocable(srv, {});
  revServer.revoke();
  assert.throws(
    () =>
      registerKiteTools(revServer.proxy, {
        service: svc,
        agentId: 'mcp',
        prepare: async () => {},
      }),
    isImageInvalid
  );

  const revOptions = Proxy.revocable({}, {});
  revOptions.revoke();
  assert.throws(() => registerKiteTools(srv, revOptions.proxy), isImageInvalid);

  const revService = Proxy.revocable(svc, {});
  revService.revoke();
  assert.throws(
    () =>
      registerKiteTools(srv, {
        service: revService.proxy,
        agentId: 'mcp',
        prepare: async () => {},
      }),
    isImageInvalid
  );
});

test('KITE tool schemas snapshot JSON objects once to block getter TOCTOU __proto__ bypass', () => {
  const srv = fakeServer();
  registerKiteTools(srv, {
    service: fakeService(),
    agentId: 'mcp',
    prepare: async () => {},
  });
  const evalSchema = srv.tools.get('knolo_kite_evaluate').config.inputSchema;

  let reads = 0;
  const contract = {};
  Object.defineProperty(contract, 'nested', {
    enumerable: true,
    get() {
      reads += 1;
      if (reads === 1) return { safe: true };
      return JSON.parse('{"__proto__":{"polluted":true}}');
    },
  });

  const parsed = evalSchema.safeParse({
    mountId: 'm1',
    contract,
    rules: {},
  });
  assert.equal(parsed.success, true);
  assert.equal(reads, 1);
  assert.deepEqual(parsed.data.contract.nested, { safe: true });
});

test('KITE tool schemas reject non-plain objects, bigint, symbol, non-finite numbers, cycles, and excessive depth', () => {
  const srv = fakeServer();
  registerKiteTools(srv, {
    service: fakeService(),
    agentId: 'mcp',
    prepare: async () => {},
  });
  const evalSchema = srv.tools.get('knolo_kite_evaluate').config.inputSchema;

  // Non-plain objects must not be silently coerced to {} by z.record().
  for (const bad of [new Date(0), new Map(), new RegExp('a')]) {
    assert.equal(
      evalSchema.safeParse({ mountId: 'm1', contract: bad, rules: {} }).success,
      false
    );
    assert.equal(
      evalSchema.safeParse({
        mountId: 'm1',
        contract: { nested: bad },
        rules: {},
      }).success,
      false
    );
  }

  // BigInt, Symbol, non-finite number
  assert.equal(
    evalSchema.safeParse({ mountId: 'm1', contract: { n: 1n }, rules: {} })
      .success,
    false
  );
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: { s: Symbol('x') },
      rules: {},
    }).success,
    false
  );
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: { n: Number.NaN },
      rules: {},
    }).success,
    false
  );

  // Cycle
  const cyclic = { a: 1 };
  cyclic.self = cyclic;
  assert.equal(
    evalSchema.safeParse({ mountId: 'm1', contract: cyclic, rules: {} })
      .success,
    false
  );

  // Excessive depth (> 64)
  let deep = { leaf: 1 };
  for (let i = 0; i < 70; i += 1) deep = { next: deep };
  assert.equal(
    evalSchema.safeParse({ mountId: 'm1', contract: deep, rules: {} }).success,
    false
  );
});

test('KITE tool schemas fail closed on throwing getters and revoked Proxies without throwing uncaught errors', () => {
  const srv = fakeServer();
  registerKiteTools(srv, {
    service: fakeService(),
    agentId: 'mcp',
    prepare: async () => {},
  });
  const evalSchema = srv.tools.get('knolo_kite_evaluate').config.inputSchema;

  const throwing = {};
  Object.defineProperty(throwing, 'boom', {
    enumerable: true,
    get() {
      throw new Error('getter explosion');
    },
  });
  const throwRes = evalSchema.safeParse({
    mountId: 'm1',
    contract: throwing,
    rules: {},
  });
  assert.equal(throwRes.success, false);

  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const revRes = evalSchema.safeParse({
    mountId: 'm1',
    contract: rev.proxy,
    rules: {},
  });
  assert.equal(revRes.success, false);
});

test('KITE tool schemas fail closed on invalid array lengths, exposed length keys, and Proxy-grafted __proto__ keys', () => {
  const srv = fakeServer();
  registerKiteTools(srv, {
    service: fakeService(),
    agentId: 'mcp',
    prepare: async () => {},
  });
  const evalSchema = srv.tools.get('knolo_kite_evaluate').config.inputSchema;
  const parse = (nested) =>
    evalSchema.safeParse({ mountId: 'm1', contract: { nested }, rules: {} });

  for (const len of [-1, 1.5, NaN, 'bad', 2 ** 32, Symbol('len')]) {
    const arr = new Proxy([], {
      get(t, prop, receiver) {
        if (prop === 'length') return len;
        return Reflect.get(t, prop, receiver);
      },
    });
    let res;
    assert.doesNotThrow(() => {
      res = parse(arr);
    });
    assert.equal(res.success, false);
  }

  const lengthKey = new Proxy([], {
    ownKeys() {
      return ['length'];
    },
    getOwnPropertyDescriptor(t, prop) {
      if (prop === 'length') {
        return {
          value: 0,
          writable: true,
          enumerable: true,
          configurable: false,
        };
      }
      return Reflect.getOwnPropertyDescriptor(t, prop);
    },
  });
  let lenRes;
  assert.doesNotThrow(() => {
    lenRes = parse(lengthKey);
  });
  assert.equal(lenRes.success, false);

  const protoTrap = (target) => {
    let protoChecks = 0;
    return new Proxy(target, {
      ownKeys(t) {
        return [...Reflect.ownKeys(t), '__proto__'];
      },
      getOwnPropertyDescriptor(t, prop) {
        if (prop === '__proto__') {
          protoChecks += 1;
          if (protoChecks === 1) return undefined;
          return {
            value: { polluted: true },
            writable: true,
            enumerable: true,
            configurable: true,
          };
        }
        return Reflect.getOwnPropertyDescriptor(t, prop);
      },
      get(t, prop, receiver) {
        if (prop === '__proto__') return { polluted: true };
        return Reflect.get(t, prop, receiver);
      },
    });
  };
  for (const target of [{ safe: true }, [1]]) {
    let res;
    assert.doesNotThrow(() => {
      res = parse(protoTrap(target));
    });
    if (res.success) {
      const nested = res.data.contract.nested;
      assert.equal(
        Object.prototype.hasOwnProperty.call(nested, '__proto__'),
        false
      );
    }
  }
});
