import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

test('createKnowledgeStudioServiceV5 reports missing or non-object options', () => {
  for (const value of [null, undefined, [], 'x', 1]) {
    assert.throws(
      () => createKnowledgeStudioServiceV5(value),
      {
        name: 'Error',
        message: 'V5 Studio service options must be an object.',
      },
      String(value)
    );
  }
});

test('createKnowledgeStudioServiceV5 still creates a service from object options', async () => {
  const service = createKnowledgeStudioServiceV5({ load: async () => ({}) });
  assert.equal(typeof service.handle, 'function');
  // {} is an object, so it still creates a service, as before.
  assert.equal(typeof createKnowledgeStudioServiceV5({}).handle, 'function');
  const response = await service.handle(
    new Request('https://studio.invalid/other')
  );
  assert.equal(response.status, 404);
});

test('createKnowledgeStudioServiceV5 still rejects a non-normalized path', () => {
  assert.throws(
    () =>
      createKnowledgeStudioServiceV5({
        load: async () => ({}),
        path: 'studio',
      }),
    { message: 'V5 Studio service path must be an absolute, normalized path.' }
  );
});

test('createKnowledgeStudioServiceV5 still accepts function options carrying load', async () => {
  function fnOptions() {}
  fnOptions.load = async () => ({});
  const service = createKnowledgeStudioServiceV5(fnOptions);
  const response = await service.handle(
    new Request('https://studio.invalid/other')
  );
  assert.equal(response.status, 404);
});

test('createKnowledgeStudioServiceV5 rejects a revoked Proxy options object with the standard error', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => createKnowledgeStudioServiceV5(proxy), {
    name: 'Error',
    message: 'V5 Studio service options must be an object.',
  });
});

test('createKnowledgeStudioServiceV5 rejects a throwing options.path getter with the standard path error', () => {
  assert.throws(
    () =>
      createKnowledgeStudioServiceV5({
        load: async () => ({}),
        get path() {
          throw new Error('boom path');
        },
      }),
    {
      name: 'Error',
      message: 'V5 Studio service path must be an absolute, normalized path.',
    }
  );
});
