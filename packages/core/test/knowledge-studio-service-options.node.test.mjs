import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

test('createKnowledgeStudioServiceV5 reports missing or non-plain-object options', () => {
  for (const value of [null, undefined, [], 'x', 1, () => {}]) {
    assert.throws(
      () => createKnowledgeStudioServiceV5(value),
      {
        name: 'Error',
        message: 'V5 Studio service options must be a plain object.',
      },
      String(value)
    );
  }
});

test('createKnowledgeStudioServiceV5 still creates a service from plain object options with own load', async () => {
  const service = createKnowledgeStudioServiceV5({ load: async () => ({}) });
  assert.equal(typeof service.handle, 'function');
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
    message: 'V5 Studio service options must be a plain object.',
  });
});

test('createKnowledgeStudioServiceV5 rejects throwing load, path, and authorizeRead getters with standard errors', () => {
  assert.throws(
    () =>
      createKnowledgeStudioServiceV5({
        get load() {
          throw new Error('boom load');
        },
      }),
    {
      name: 'Error',
      message: 'V5 Studio service requires an own load function.',
    }
  );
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
  assert.throws(
    () =>
      createKnowledgeStudioServiceV5({
        load: async () => ({}),
        get authorizeRead() {
          throw new Error('boom authorizeRead');
        },
      }),
    {
      name: 'Error',
      message:
        'V5 Studio service authorizeRead must be an own function when provided.',
    }
  );
});
