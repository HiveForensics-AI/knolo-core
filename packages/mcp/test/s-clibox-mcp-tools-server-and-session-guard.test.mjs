import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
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

test('registerKnoloTools validates server, plain options, service methods, sessionId, hasKite, and rejects stripped exotic built-ins and revoked proxies', () => {
  const base = {
    service: makeService(),
    agentId: 'mcp',
    maxHits: 5,
    graphs: new Map(),
  };

  assert.throws(
    () => registerKnoloTools(null, base),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /valid MCP server/.test(err.message)
  );
  assert.throws(
    () => registerKnoloTools({}, base),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /valid MCP server/.test(err.message)
  );
  assert.throws(
    () => registerKnoloTools(makeServer(), { ...base, service: {} }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KnoloOpenClawService/.test(err.message)
  );
  assert.throws(
    () => registerKnoloTools(makeServer(), { ...base, sessionId: 123 }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /sessionId must be a string/.test(err.message)
  );
  assert.throws(
    () => registerKnoloTools(makeServer(), { ...base, hasKite: 'yes' }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /hasKite must be a boolean/.test(err.message)
  );

  // Null-prototype plain record must be accepted.
  const nullProtoOpts = Object.assign(Object.create(null), base);
  const nullProtoServer = makeServer();
  registerKnoloTools(nullProtoServer, nullProtoOpts);
  assert.deepEqual(nullProtoServer.names, [
    'knolo_search',
    'knolo_get',
    'knolo_verify',
    'knolo_status',
  ]);

  // Exotic built-ins and prototype-stripped WeakRef/Promise/FinalizationRegistry/Error/Date must be rejected.
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
  const strippedRejected = Object.setPrototypeOf(
    Promise.reject(new Error('silent')),
    null
  );
  Promise.prototype.then.call(
    strippedRejected,
    () => {},
    () => {}
  );
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const tagSpoofedError = Object.assign(
    Object.setPrototypeOf(new Error('spoofed'), null),
    { [Symbol.toStringTag]: 'Object' }
  );
  const strippedDate = Object.setPrototypeOf(new Date(), null);

  for (const exotic of [
    new Date(),
    new Map(),
    new Error('err'),
    strippedWeakRef,
    strippedPromise,
    strippedRejected,
    strippedRegistry,
    strippedError,
    tagSpoofedError,
    strippedDate,
  ]) {
    assert.throws(
      () => registerKnoloTools(makeServer(), exotic),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /plain object/.test(err.message)
    );
  }

  // Revoked Proxy inputs must fail closed with KnoloPluginError.
  const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable(base, {});
  revokeOpts();
  assert.throws(
    () => registerKnoloTools(makeServer(), revokedOpts),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /plain object/.test(err.message)
  );

  const { proxy: revokedServer, revoke: revokeServer } = Proxy.revocable(
    makeServer(),
    {}
  );
  revokeServer();
  assert.throws(
    () => registerKnoloTools(revokedServer, base),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /valid MCP server/.test(err.message)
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
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /KnoloOpenClawService/.test(err.message)
  );

  const { proxy: revokedGraphs, revoke: revokeGraphs } = Proxy.revocable(
    new Map(),
    {}
  );
  revokeGraphs();
  assert.throws(
    () => registerKnoloTools(makeServer(), { ...base, graphs: revokedGraphs }),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /graphs must be a Map/.test(err.message)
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
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /could not be read/.test(err.message)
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
