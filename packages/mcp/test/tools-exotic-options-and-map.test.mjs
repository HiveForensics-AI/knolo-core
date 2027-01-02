import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { KnoloPluginError } from '@knolo/tools';
import { registerKnoloTools } from '../dist/tools.js';

function fakeServer() {
  const registered = [];
  return {
    registered,
    registerTool(name) {
      registered.push(name);
    },
  };
}

function fakeService() {
  return {
    search: async () => ({ hits: [] }),
    get: async () => ({}),
    verify: async () => [],
    statusWithFreshness: async () => [],
    hasKiteMount: () => false,
  };
}

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('registerKnoloTools rejects prototype-stripped exotic options, forged Map prototypes, and accepts cross-realm Map', () => {
  const valid = {
    service: fakeService(),
    agentId: 'agent-1',
    maxHits: 5,
    graphs: new Map(),
  };
  const revoked = Proxy.revocable({ ...valid }, {});
  revoked.revoke();

  for (const badOpts of [
    reparent(new WeakRef({}), Object.prototype, valid),
    reparent(new FinalizationRegistry(() => {}), null, valid),
    reparent(new Date(), Object.prototype, valid),
    reparent(Promise.resolve(), null, valid),
    revoked.proxy,
  ]) {
    assert.throws(
      () => registerKnoloTools(fakeServer(), badOpts),
      (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
    );
  }

  const forgedMap = Object.create(Map.prototype);
  assert.throws(
    () => registerKnoloTools(fakeServer(), { ...valid, graphs: forgedMap }),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );

  const server = fakeServer();
  const crossRealmMap = vm.runInNewContext('new Map()');
  registerKnoloTools(server, { ...valid, graphs: crossRealmMap });
  assert.ok(server.registered.includes('knolo_search'));
});
