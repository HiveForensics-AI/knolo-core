import assert from 'node:assert/strict';
import test from 'node:test';
import { registerKarTools } from '../dist/kar-tools.js';

function captureSchemas() {
  const schemas = new Map();
  const fakeServer = {
    registerTool(name, meta) {
      schemas.set(name, meta.inputSchema);
    },
  };
  registerKarTools(fakeServer, {
    service: {},
    agentId: 'mcp',
    graphs: new Map(),
  });
  return schemas;
}

test('KAR and Cortex MCP schemas reject blank, NUL-byte, and lone-surrogate string inputs', () => {
  const schemas = captureSchemas();
  const evalSchema = schemas.get('knolo_kar_evaluate');
  const verifySchema = schemas.get('knolo_kar_verify');
  const cortexSchema = schemas.get('knolo_cortex_verify');

  for (const bad of ['   ', 'm\0id', 'bad\ud800id']) {
    assert.equal(
      evalSchema.safeParse({ mountId: bad, proposition: 'p', plan: {} })
        .success,
      false
    );
    assert.equal(
      evalSchema.safeParse({ mountId: 'm1', proposition: bad, plan: {} })
        .success,
      false
    );
    assert.equal(
      verifySchema.safeParse({
        mountId: bad,
        proposition: 'p',
        plan: {},
        result: {},
      }).success,
      false
    );
    assert.equal(
      cortexSchema.safeParse({ mountId: 'm1', question: bad, answer: {} })
        .success,
      false
    );
  }

  assert.equal(
    evalSchema.safeParse({ mountId: 'm1', proposition: 'valid prop', plan: {} })
      .success,
    true
  );
});

test('KAR proto guard fails closed on huge sparse arrays without hanging', () => {
  const schemas = captureSchemas();
  const evalSchema = schemas.get('knolo_kar_evaluate');
  const hugeSparse = new Array(10_000_000);
  hugeSparse[0] = 'x';
  const parsed = evalSchema.safeParse({
    mountId: 'm1',
    proposition: 'p',
    plan: { items: hugeSparse },
  });
  assert.equal(parsed.success, false);
});
