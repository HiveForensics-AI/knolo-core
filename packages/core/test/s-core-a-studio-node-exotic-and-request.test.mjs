import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

function makeLoader() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('studio-node-hardening'),
        meta: {},
      },
    ],
  });
  return () => ({ image: image.bytes });
}

test('createKnowledgeStudioServiceV5 rejects exotic built-ins and lone-surrogate paths while accepting cross-realm plain options', async () => {
  const load = makeLoader();

  const strippedError = Object.assign(new Error('x'), { load });
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), { load });
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const argsObj = Object.assign(
    (function () {
      return arguments;
    })(),
    { load }
  );
  const weakRefObj = Object.assign(new WeakRef({}), { load });
  Object.setPrototypeOf(weakRefObj, null);
  const dateObj = Object.assign(new Date(), { load });
  Object.setPrototypeOf(dateObj, null);

  for (const exotic of [
    strippedError,
    tagSpoofedError,
    argsObj,
    weakRefObj,
    dateObj,
  ]) {
    assert.throws(
      () => createKnowledgeStudioServiceV5(exotic),
      /plain object/i
    );
  }

  assert.throws(
    () =>
      createKnowledgeStudioServiceV5({
        load,
        path: '/studio/\uD800/v5',
      }),
    /absolute, normalized path/i
  );

  // Cross-realm plain options accepted
  const crossOpts = vm.runInNewContext('({ path: "/studio/cross" })');
  crossOpts.load = load;
  const svc = createKnowledgeStudioServiceV5(crossOpts);
  const res = await svc.handle(new Request('https://studio.test/studio/cross'));
  assert.equal(res.status, 200);
});

test('createKnowledgeStudioServiceV5 handle fails closed on throwing request getters, revoked Proxy, array requests, and invalid method/url chars', async () => {
  const svc = createKnowledgeStudioServiceV5({ load: makeLoader() });

  // Array request -> 400 invalid_request
  const arrRes = await svc.handle([]);
  assert.equal(arrRes.status, 400);
  assert.deepEqual(await arrRes.json(), { error: 'invalid_request' });

  // Throwing method getter -> 400 invalid_request_method (does not reject)
  const badMethodGetter = {
    get method() {
      throw new Error('method trap');
    },
    url: 'https://studio.test/studio/v5',
  };
  const mRes = await svc.handle(badMethodGetter);
  assert.equal(mRes.status, 400);
  assert.deepEqual(await mRes.json(), { error: 'invalid_request_method' });

  // Throwing url getter -> 400 invalid_request_url
  const badUrlGetter = {
    method: 'GET',
    get url() {
      throw new Error('url trap');
    },
  };
  const uRes = await svc.handle(badUrlGetter);
  assert.equal(uRes.status, 400);
  assert.deepEqual(await uRes.json(), { error: 'invalid_request_url' });

  // Revoked Proxy -> 400 invalid_request_method
  const { proxy, revoke } = Proxy.revocable(
    { method: 'GET', url: 'https://studio.test/studio/v5' },
    {}
  );
  revoke();
  const revRes = await svc.handle(proxy);
  assert.equal(revRes.status, 400);

  // Invalid HTTP method token / control chars -> 400
  const ctrlMethodRes = await svc.handle({
    method: 'GET\r\nX-Inject: 1',
    url: 'https://studio.test/studio/v5',
  });
  assert.equal(ctrlMethodRes.status, 400);
  assert.deepEqual(await ctrlMethodRes.json(), {
    error: 'invalid_request_method',
  });

  // Control chars / lone surrogate in URL -> 400
  const ctrlUrlRes = await svc.handle({
    method: 'GET',
    url: 'https://studio.test/studio/v5\r\n',
  });
  assert.equal(ctrlUrlRes.status, 400);
  assert.deepEqual(await ctrlUrlRes.json(), { error: 'invalid_request_url' });
});
