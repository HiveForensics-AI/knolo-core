import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

const service = () =>
  createKnowledgeStudioServiceV5({ load: async () => ({}) });

test('handle answers a request whose method is not a string with 400', async () => {
  const s = service();
  for (const method of [undefined, null, 1, {}, [], true, Symbol('m')]) {
    for (const url of [
      'https://studio.invalid/studio/v5',
      'https://studio.invalid/other',
    ]) {
      const response = await s.handle({ url, method });
      assert.equal(response.status, 400, `${String(method)} ${url}`);
      assert.deepEqual(await response.json(), {
        error: 'invalid_request_method',
      });
    }
  }
});

test('handle reads request.method only once', async () => {
  let reads = 0;
  const response = await service().handle({
    url: 'https://studio.invalid/other',
    get method() {
      reads += 1;
      return 'GET';
    },
  });
  assert.equal(reads, 1);
  assert.equal(response.status, 404);
});

test('handle returns 400 when request.method throws or is refused by a Proxy without calling load or authorizeRead', async () => {
  let loadCalls = 0;
  let authCalls = 0;
  const s = createKnowledgeStudioServiceV5({
    load: () => {
      loadCalls += 1;
      return {};
    },
    authorizeRead: () => {
      authCalls += 1;
      return true;
    },
  });
  const throwingMethodReq = {
    url: 'https://studio.invalid/studio/v5',
    get method() {
      throw new Error('boom method');
    },
  };
  const res1 = await s.handle(throwingMethodReq);
  assert.equal(res1.status, 400);
  assert.deepEqual(await res1.json(), { error: 'invalid_request_method' });

  const proxyMethodReq = new Proxy(
    { url: 'https://studio.invalid/studio/v5' },
    {
      get(target, prop, receiver) {
        if (prop === 'method') throw new Error('proxy method trap');
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  const res2 = await s.handle(proxyMethodReq);
  assert.equal(res2.status, 400);
  assert.deepEqual(await res2.json(), { error: 'invalid_request_method' });

  const { proxy: revokedReq, revoke } = Proxy.revocable({}, {});
  revoke();
  const res3 = await s.handle(revokedReq);
  assert.equal(res3.status, 400);
  assert.deepEqual(await res3.json(), { error: 'invalid_request_method' });

  assert.equal(loadCalls, 0);
  assert.equal(authCalls, 0);
});

test('handle returns 400 when request.url throws or is refused by a Proxy without calling load or authorizeRead', async () => {
  let loadCalls = 0;
  let authCalls = 0;
  const s = createKnowledgeStudioServiceV5({
    load: () => {
      loadCalls += 1;
      return {};
    },
    authorizeRead: () => {
      authCalls += 1;
      return true;
    },
  });
  const throwingUrlReq = {
    method: 'GET',
    get url() {
      throw new Error('boom url');
    },
  };
  const res1 = await s.handle(throwingUrlReq);
  assert.equal(res1.status, 400);
  assert.deepEqual(await res1.json(), { error: 'invalid_request_url' });

  const headThrowingUrlReq = {
    method: 'HEAD',
    get url() {
      throw new Error('boom url');
    },
  };
  const res2 = await s.handle(headThrowingUrlReq);
  assert.equal(res2.status, 400);
  assert.equal(await res2.text(), '');

  assert.equal(loadCalls, 0);
  assert.equal(authCalls, 0);
});

test('handle invokes authorizeRead via Reflect.apply so overridden or throwing .call cannot bypass or break auth', async () => {
  let loadCalls = 0;
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('studio'),
        meta: {},
      },
    ],
  });
  const load = () => {
    loadCalls += 1;
    return { image: image.bytes };
  };

  function denyFn() {
    return false;
  }
  denyFn.call = () => true;
  const s1 = createKnowledgeStudioServiceV5({ load, authorizeRead: denyFn });
  const res1 = await s1.handle(new Request('https://studio.invalid/studio/v5'));
  assert.equal(res1.status, 403);
  assert.deepEqual(await res1.json(), {
    error: 'studio_read_not_authorized',
  });

  function allowThrowingCall() {
    return true;
  }
  allowThrowingCall.call = () => {
    throw new Error('should not invoke .call');
  };
  const s2 = createKnowledgeStudioServiceV5({
    load,
    authorizeRead: allowThrowingCall,
  });
  const res2 = await s2.handle(new Request('https://studio.invalid/studio/v5'));
  assert.equal(res2.status, 200);
  assert.equal(loadCalls, 1);
});
