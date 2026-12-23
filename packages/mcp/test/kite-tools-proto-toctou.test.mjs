import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '../dist/index.js';
import { registerKiteTools } from '../dist/kite-tools.js';

const withProto = (obj, val = { injected: true }) =>
  JSON.parse(
    `${JSON.stringify(obj).slice(0, -1)},"__proto__":${JSON.stringify(val)}}`
  );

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

test('KITE jsonObject snapshots getters once, preserves cycles, handles typed arrays fast, and defines own data descriptors cleanly', () => {
  const srv = fakeServer();
  registerKiteTools(srv, {
    service: fakeService(),
    agentId: 'mcp',
    prepare: async () => {},
  });
  const evalSchema = srv.tools.get('knolo_kite_evaluate').config.inputSchema;
  const verifySchema = srv.tools.get('knolo_kite_verify').config.inputSchema;

  // 1) Getter TOCTOU on plain object property is read only once.
  let payloadReads = 0;
  const toctouContract = {};
  Object.defineProperty(toctouContract, 'payload', {
    enumerable: true,
    get() {
      payloadReads += 1;
      return payloadReads === 1 ? { safe: true } : withProto({ safe: false });
    },
  });
  let listElemReads = 0;
  const toctouArr = [];
  Object.defineProperty(toctouArr, 0, {
    enumerable: true,
    get() {
      listElemReads += 1;
      return listElemReads === 1 ? { ok: 1 } : withProto({ ok: 0 });
    },
  });
  toctouContract.list = toctouArr;

  const parsed = evalSchema.safeParse({
    mountId: 'm1',
    contract: toctouContract,
    rules: {},
  });
  assert.equal(parsed.success, true);
  assert.equal(payloadReads, 1);
  assert.equal(listElemReads, 1);
  assert.deepEqual(parsed.data.contract.payload, { safe: true });
  assert.deepEqual(parsed.data.contract.list, [{ ok: 1 }]);
  assert.notEqual(parsed.data.contract, toctouContract);

  // 2) Getter injecting own __proto__ mid-traversal is caught.
  const lateProto = {};
  Object.defineProperty(lateProto, 'trigger', {
    enumerable: true,
    get() {
      Object.defineProperty(lateProto, '__proto__', {
        value: { injected: true },
        enumerable: true,
        configurable: true,
      });
      return 'ok';
    },
  });
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: lateProto,
      rules: {},
    }).success,
    false
  );

  // 3) Cyclic objects are preserved cleanly without infinite loops, and cyclic __proto__ fails.
  const cyc = { label: 'node' };
  cyc.self = cyc;
  const cycRes = evalSchema.safeParse({
    mountId: 'm1',
    contract: cyc,
    rules: {},
  });
  assert.equal(cycRes.success, true);
  assert.notEqual(cycRes.data.contract, cyc);
  assert.notEqual(cycRes.data.contract.self, cyc);
  assert.equal(cycRes.data.contract.self.self, cycRes.data.contract.self);
  assert.equal(cycRes.data.contract.label, 'node');

  const evilCyc = withProto({ label: 'bad' });
  evilCyc.self = evilCyc;
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: evilCyc,
      rules: {},
    }).success,
    false
  );

  // 4) Large Uint8Array / Buffer avoids key-enumeration DoS, while own __proto__ on view fails.
  const bigView = new Uint8Array(2_000_000);
  const started = performance.now();
  const viewRes = evalSchema.safeParse({
    mountId: 'm1',
    contract: { bytes: bigView },
    rules: {},
  });
  assert.equal(viewRes.success, true);
  assert.ok(performance.now() - started < 200);

  const evilView = new Uint8Array(4);
  Object.defineProperty(evilView, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    configurable: true,
  });
  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: { bytes: evilView },
      rules: {},
    }).success,
    false
  );

  // 5) Top-level own __proto__ (enumerable and non-enumerable) and top-level getter TOCTOU
  // are handled safely on both evaluate and verify schemas.
  const evalProtoRes = evalSchema.safeParse(
    withProto({ mountId: 'm1', contract: {}, rules: {} })
  );
  assert.equal(evalProtoRes.success, false);
  assert.match(evalProtoRes.error.issues[0].message, /__proto__/);

  const verifyNonEnumProto = {
    mountId: 'm1',
    contract: {},
    rules: {},
    certificate: {},
  };
  Object.defineProperty(verifyNonEnumProto, '__proto__', {
    value: { injected: true },
    enumerable: false,
    configurable: true,
  });
  const verifyProtoRes = verifySchema.safeParse(verifyNonEnumProto);
  assert.equal(verifyProtoRes.success, false);
  assert.match(verifyProtoRes.error.issues[0].message, /__proto__/);

  let topContractReads = 0;
  const topToctouArgs = { mountId: 'm1', rules: {} };
  Object.defineProperty(topToctouArgs, 'contract', {
    enumerable: true,
    get() {
      topContractReads += 1;
      return topContractReads === 1 ? { ok: true } : withProto({ ok: false });
    },
  });
  const topToctouRes = evalSchema.safeParse(topToctouArgs);
  assert.equal(topToctouRes.success, true);
  assert.equal(topContractReads, 1);
  assert.deepEqual(topToctouRes.data.contract, { ok: true });

  // 6) Nested plain objects are cloned as fresh own data descriptors and non-plain prototype setters are not invoked.
  const probeInput = {};
  Object.defineProperty(probeInput, '__knoloKiteSetterProbe__', {
    value: 'clean',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const res = evalSchema.safeParse({
    mountId: 'm1',
    contract: { nested: probeInput },
    rules: {},
  });
  assert.equal(res.success, true);
  assert.notEqual(res.data.contract.nested, probeInput);
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(
      res.data.contract.nested,
      '__knoloKiteSetterProbe__'
    ),
    {
      value: 'clean',
      enumerable: true,
      writable: true,
      configurable: true,
    }
  );
  let setterCalls = 0;
  const customProto = {};
  Object.defineProperty(customProto, '__knoloKiteSetterProbe__', {
    configurable: true,
    set() {
      setterCalls += 1;
    },
  });
  const protoInput = Object.create(customProto);
  Object.defineProperty(protoInput, '__knoloKiteSetterProbe__', {
    value: 'clean',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const protoRes = evalSchema.safeParse({
    mountId: 'm1',
    contract: { nested: protoInput },
    rules: {},
  });
  assert.equal(protoRes.success, true);
  assert.equal(setterCalls, 0);
  const protoOwnRes = evalSchema.safeParse({
    mountId: 'm1',
    contract: {
      nested: Object.defineProperty(Object.create(customProto), '__proto__', {
        value: { polluted: true },
        enumerable: true,
        configurable: true,
      }),
    },
    rules: {},
  });
  assert.equal(protoOwnRes.success, false);
  assert.equal(setterCalls, 0);
});

test('KITE MCP tools preserve valid listTools JSON schemas and round-trip evaluate/verify over MCP transport', async () => {
  const root = await mkdtemp(join(tmpdir(), 'knolo-kite-top-proto-'));
  const policy = { version: 1, default: 'allow', rules: [] };
  const bytes = new TextEncoder().encode('Annual refunds require VP approval.');
  const objects = [{ kind: 'chunk', bytes, meta: { namespace: 'policy' } }];
  const image = createKnowledgeImageV5({ policy, objects });
  const img = join(root, 'kite.v5');
  const pol = join(root, 'policy.json');
  const auditDir = join(root, 'audit');
  const base = new URL('../../../examples/kite-policy/', import.meta.url);
  const doc = async (n) => JSON.parse(await readFile(new URL(n, base), 'utf8'));
  await writeFile(img, image.bytes);
  await writeFile(pol, JSON.stringify(policy));
  const [contract, rules, completeness] = await Promise.all(
    ['contract.json', 'rules.json', 'completeness.json'].map(doc)
  );
  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  const { server } = await createKnoloMcp({
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'kite',
        path: img,
        sha256,
        stateRoot: image.stateRoot,
        policyPath: pol,
        agents: ['mcp'],
        principal: 'agent:mcp',
        kite: {},
      },
    ],
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const client = new Client({
    name: 'kite-top-proto-test',
    version: '1.0.0',
  });
  await Promise.all([server.connect(st), client.connect(ct)]);
  try {
    const { tools } = await client.listTools();
    const evalTool = tools.find((t) => t.name === 'knolo_kite_evaluate');
    const verifyTool = tools.find((t) => t.name === 'knolo_kite_verify');
    assert.equal(evalTool.inputSchema.type, 'object');
    assert.equal(evalTool.inputSchema.properties.mountId.type, 'string');
    assert.equal(evalTool.inputSchema.properties.contract.type, 'object');
    assert.equal(evalTool.inputSchema.properties.rules.type, 'object');
    assert.ok(evalTool.inputSchema.required.includes('mountId'));
    assert.ok(evalTool.inputSchema.required.includes('contract'));
    assert.ok(evalTool.inputSchema.required.includes('rules'));
    assert.equal(verifyTool.inputSchema.type, 'object');
    assert.equal(verifyTool.inputSchema.properties.certificate.type, 'object');
    assert.ok(verifyTool.inputSchema.required.includes('certificate'));

    const baseArgs = {
      mountId: 'kite',
      contract,
      rules,
      completeness,
      changes: null,
      bounds: null,
      graph: null,
      asOf: '2026-11-10',
    };
    const ev = await client.callTool({
      name: 'knolo_kite_evaluate',
      arguments: baseArgs,
    });
    assert.notEqual(ev.isError, true);
    const cert = ev.structuredContent.certificate;

    const ok = await client.callTool({
      name: 'knolo_kite_verify',
      arguments: { ...baseArgs, certificate: cert },
    });
    assert.notEqual(ok.isError, true);
    assert.equal(ok.structuredContent.ok, true);

    // Nested getter TOCTOU inside a KITE JSON object over MCP transport is read once.
    let nestedReads = 0;
    const toctouContract = structuredClone(contract);
    const firstObligation = toctouContract.obligations[0];
    Object.defineProperty(toctouContract.obligations, 0, {
      enumerable: true,
      get() {
        nestedReads += 1;
        return nestedReads === 1 ? firstObligation : withProto(firstObligation);
      },
    });
    const toctouEv = await client.callTool({
      name: 'knolo_kite_evaluate',
      arguments: { ...baseArgs, contract: toctouContract },
    });
    assert.notEqual(toctouEv.isError, true);
    assert.equal(nestedReads, 1);
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('KITE jsonObject and top-level guard reject prototype-stripped Errors and revoked or throwing proxies without raw TypeError', () => {
  const srv = fakeServer();
  registerKiteTools(srv, {
    service: fakeService(),
    agentId: 'mcp',
    prepare: async () => {},
  });
  const evalSchema = srv.tools.get('knolo_kite_evaluate').config.inputSchema;

  const strippedNullError = Object.setPrototypeOf(new Error('boom'), null);
  const strippedObjProtoError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  const spoofedTagError = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(spoofedTagError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const strippedMap = Object.setPrototypeOf(new Map([['a', 1]]), null);
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const throwingProtoProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('proto trap');
      },
    }
  );

  // Top-level tool arguments, top-level jsonObject fields, and nested values reject stripped built-ins and revoked proxies cleanly.
  for (const bad of [
    strippedNullError,
    strippedObjProtoError,
    spoofedTagError,
    strippedMap,
    strippedWeakRef,
    strippedRegistry,
    revoked,
    throwingProtoProxy,
  ]) {
    assert.equal(evalSchema.safeParse(bad).success, false);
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
    assert.equal(
      evalSchema.safeParse({
        mountId: 'm1',
        contract: { list: [bad] },
        rules: {},
      }).success,
      false
    );
  }

  // Genuine null-prototype plain records remain accepted and snapshotted cleanly.
  const nullProtoContract = Object.create(null);
  nullProtoContract.ok = true;
  const okRes = evalSchema.safeParse({
    mountId: 'm1',
    contract: nullProtoContract,
    rules: {},
  });
  assert.equal(okRes.success, true);
  assert.deepEqual(okRes.data.contract, { ok: true });
});
