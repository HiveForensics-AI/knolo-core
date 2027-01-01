import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { registerKnoloTools } from '../dist/tools.js';

function fakeServer() {
  return {
    registerTool() {},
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

test('an older service cannot silently skip a requested object review', async () => {
  let get;
  registerKnoloTools(
    {
      registerTool(name, _meta, handler) {
        if (name === 'knolo_get') get = handler;
      },
    },
    {
      service: fakeService(),
      agentId: 'reader',
      maxHits: 1,
      graphs: new Map(),
    }
  );
  const args = { imageId: 'support', objectId: 'a', stateRoot: 'b' };
  assert.deepEqual((await get(args)).structuredContent, {});
  const result = await get({ ...args, reviewAsOf: '2028-02-29' });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /updated @knolo\/tools/);
});

test('registerKnoloTools rejects unsafe integer maxHits and validates own options fields fail-fast', () => {
  const validOptions = {
    service: fakeService(),
    agentId: 'agent-1',
    maxHits: 5,
    graphs: new Map(),
  };

  for (const badMaxHits of [
    Number.MAX_SAFE_INTEGER + 1,
    1e20,
    Infinity,
    NaN,
    0,
    -0,
    -1,
  ]) {
    assert.throws(
      () =>
        registerKnoloTools(fakeServer(), {
          ...validOptions,
          maxHits: badMaxHits,
        }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );
  }

  for (const badOptions of [null, undefined, [], 'bad']) {
    assert.throws(
      () => registerKnoloTools(fakeServer(), badOptions),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );
  }

  // Inherited options properties must not satisfy required fields.
  const inherited = Object.create(validOptions);
  assert.throws(
    () => registerKnoloTools(fakeServer(), inherited),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );

  // Blank agentId, non-Map graphs, or non-function hooks must fail fast.
  assert.throws(
    () =>
      registerKnoloTools(fakeServer(), {
        ...validOptions,
        agentId: '   ',
      }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );
  assert.throws(
    () =>
      registerKnoloTools(fakeServer(), {
        ...validOptions,
        graphs: {},
      }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );
  assert.throws(
    () =>
      registerKnoloTools(fakeServer(), {
        ...validOptions,
        beforeRead: 'not-a-function',
      }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );
  assert.throws(
    () =>
      registerKnoloTools(fakeServer(), {
        ...validOptions,
        refresh: 123,
      }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );
});
