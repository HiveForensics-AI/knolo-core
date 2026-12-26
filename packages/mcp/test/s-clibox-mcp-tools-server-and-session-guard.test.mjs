import assert from 'node:assert/strict';
import test from 'node:test';
import { registerKnoloTools } from '../dist/tools.js';

function makeService() {
  return {
    search: async () => ({ version: 1, hits: [], receipts: [] }),
    get: async () => ({}),
    verify: async () => [],
    statusWithFreshness: async () => [],
    hasKiteMount: () => false,
  };
}

function makeServer() {
  const names = [];
  return {
    names,
    registerTool(name) {
      names.push(name);
    },
  };
}

test('registerKnoloTools validates server, service methods, sessionId, hasKite, and fails closed on revoked proxies and throwing getters', () => {
  const base = {
    service: makeService(),
    agentId: 'mcp',
    maxHits: 5,
    graphs: new Map(),
  };

  assert.throws(() => registerKnoloTools(null, base), /valid MCP server/);
  assert.throws(() => registerKnoloTools({}, base), /valid MCP server/);

  assert.throws(
    () => registerKnoloTools(makeServer(), { ...base, service: {} }),
    /KnoloOpenClawService/
  );
  assert.throws(
    () => registerKnoloTools(makeServer(), { ...base, sessionId: 123 }),
    /sessionId must be a string/
  );
  assert.throws(
    () => registerKnoloTools(makeServer(), { ...base, hasKite: 'yes' }),
    /hasKite must be a boolean/
  );

  const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable(base, {});
  revokeOpts();
  assert.throws(
    () => registerKnoloTools(makeServer(), revokedOpts),
    (err) =>
      err?.code === 'IMAGE_INVALID' && /must be an object/.test(err.message)
  );

  const { proxy: revokedServer, revoke: revokeServer } = Proxy.revocable(
    makeServer(),
    {}
  );
  revokeServer();
  assert.throws(
    () => registerKnoloTools(revokedServer, base),
    (err) =>
      err?.code === 'IMAGE_INVALID' && /valid MCP server/.test(err.message)
  );

  const { proxy: revokedService, revoke: revokeService } = Proxy.revocable(
    makeService(),
    {}
  );
  revokeService();
  assert.throws(
    () =>
      registerKnoloTools(makeServer(), { ...base, service: revokedService }),
    (err) =>
      err?.code === 'IMAGE_INVALID' && /KnoloOpenClawService/.test(err.message)
  );

  const throwingOpts = {
    ...base,
    get sessionId() {
      throw new TypeError('session-getter-boom');
    },
  };
  assert.throws(
    () => registerKnoloTools(makeServer(), throwingOpts),
    (err) =>
      err?.code === 'IMAGE_INVALID' && /could not be read/.test(err.message)
  );

  const server = makeServer();
  registerKnoloTools(server, { ...base, sessionId: 'sess-1', hasKite: false });
  assert.deepEqual(server.names, [
    'knolo_search',
    'knolo_get',
    'knolo_verify',
    'knolo_status',
  ]);
});
