import assert from 'node:assert/strict';
import test from 'node:test';
import { registerKiteTools } from '../dist/kite-tools.js';

function makeBase() {
  const schemas = new Map();
  const server = {
    registerTool(name, meta) {
      schemas.set(name, meta.inputSchema);
    },
  };
  const service = {
    evaluateKite: async () => ({}),
    verifyKite: async () => ({}),
  };
  return { server, schemas, service };
}

test('registerKiteTools rejects control chars and lone surrogates in agentId, sessionId, and schema string fields', () => {
  const { server, schemas, service } = makeBase();
  const prepare = async () => {};

  for (const bad of ['agent\0id', 'agent\nid', 'bad\ud800id']) {
    assert.throws(
      () => registerKiteTools(server, { service, agentId: bad, prepare }),
      /valid non-empty agentId/
    );
    assert.throws(
      () =>
        registerKiteTools(server, {
          service,
          agentId: 'mcp',
          sessionId: bad,
          prepare,
        }),
      /valid string/
    );
  }

  registerKiteTools(server, {
    service,
    agentId: 'mcp',
    sessionId: 'sess-ok',
    prepare,
  });
  const evalSchema = schemas.get('knolo_kite_evaluate');
  for (const bad of ['m\0id', 'm\nid', 'm\udc00id']) {
    assert.equal(
      evalSchema.safeParse({ mountId: bad, contract: {}, rules: {} }).success,
      false
    );
    assert.equal(
      evalSchema.safeParse({
        mountId: 'm1',
        contract: {},
        rules: {},
        asOf: bad,
      }).success,
      false
    );
    assert.equal(
      evalSchema.safeParse({
        mountId: 'm1',
        contract: {},
        rules: {},
        question: bad,
      }).success,
      false
    );
  }

  assert.equal(
    evalSchema.safeParse({
      mountId: 'm1',
      contract: {},
      rules: {},
      question: 'ok?',
      asOf: '2026-01-01',
    }).success,
    true
  );
});
