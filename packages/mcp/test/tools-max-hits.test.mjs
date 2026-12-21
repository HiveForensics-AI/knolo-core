import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { registerKnoloTools } from '../dist/tools.js';

function fakeServer() {
  const tools = new Map();
  return {
    server: { getClientVersion: () => ({ name: 'test-client' }) },
    registerTool(name, _meta, handler) {
      tools.set(name, handler);
    },
    tools,
  };
}

test('knolo_search skips cancelled work before and after preparation', async () => {
  const server = fakeServer();
  const calls = [];
  const controller = new AbortController();
  registerKnoloTools(server, {
    service: {
      hasKiteMount: () => false,
      search: () => calls.push('search'),
    },
    agentId: 'mcp',
    maxHits: 2,
    graphs: new Map(),
    beforeRead: async () => {
      calls.push('prepare');
      controller.abort();
    },
  });
  const search = server.tools.get('knolo_search');
  const ctx = { mcpReq: { signal: controller.signal } };
  await search({ query: 'refunds' }, ctx);
  await search({ query: 'monthly' }, ctx);
  assert.deepEqual(calls, ['prepare']);
});

test('registerKnoloTools validates maxHits and enforces maxHits when knolo_search omits limit or passes null', async () => {
  const seenLimits = [];
  const fakeService = {
    hasKiteMount: () => false,
    search: async (req) => {
      seenLimits.push(req.limit);
      return { hits: [], query: req.query };
    },
  };

  // Invalid maxHits values must fail closed at registration time.
  for (const badMaxHits of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(
      () =>
        registerKnoloTools(fakeServer(), {
          service: fakeService,
          agentId: 'mcp',
          maxHits: badMaxHits,
          graphs: new Map(),
        }),
      (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
    );
  }

  // Omitted or null limit must still pass options.maxHits so service defaults cannot bypass it.
  const server = fakeServer();
  registerKnoloTools(server, {
    service: fakeService,
    agentId: 'mcp',
    maxHits: 2,
    graphs: new Map(),
  });
  const search = server.tools.get('knolo_search');
  await search({ query: 'hello' });
  await search({ query: 'hello', limit: null });
  await search({ query: 'hello', limit: 10 });
  await search({ query: 'hello', limit: 1 });

  assert.deepEqual(seenLimits, [2, 2, 2, 1]);
});
