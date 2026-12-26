import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

function makeService() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('studio-request-validation'),
        meta: {},
      },
    ],
  });
  let authCalls = 0;
  let loadCalls = 0;
  const service = createKnowledgeStudioServiceV5({
    load: () => {
      loadCalls += 1;
      return { image: image.bytes };
    },
    authorizeRead: () => {
      authCalls += 1;
      return true;
    },
  });
  return {
    service,
    get authCalls() {
      return authCalls;
    },
    get loadCalls() {
      return loadCalls;
    },
  };
}

test('createKnowledgeStudioServiceV5 returns 400 instead of rejecting on throwing request getters or revoked Proxy', async () => {
  const ctx = makeService();

  const throwingMethod = {};
  Object.defineProperty(throwingMethod, 'method', {
    get() {
      throw new Error('method getter failed');
    },
  });
  const res1 = await ctx.service.handle(throwingMethod);
  assert.equal(res1.status, 400);
  assert.deepEqual(await res1.json(), { error: 'invalid_request_method' });

  const throwingUrl = { method: 'GET' };
  Object.defineProperty(throwingUrl, 'url', {
    get() {
      throw new Error('url getter failed');
    },
  });
  const res2 = await ctx.service.handle(throwingUrl);
  assert.equal(res2.status, 400);
  assert.deepEqual(await res2.json(), { error: 'invalid_request_url' });

  const { proxy, revoke } = Proxy.revocable(
    { method: 'GET', url: 'https://studio.test/studio/v5' },
    {}
  );
  revoke();
  const res3 = await ctx.service.handle(proxy);
  assert.equal(res3.status, 400);
  assert.deepEqual(await res3.json(), { error: 'invalid_request_method' });

  assert.equal(ctx.authCalls, 0);
  assert.equal(ctx.loadCalls, 0);
});

test('createKnowledgeStudioServiceV5 rejects invalid HTTP method tokens and control-char, whitespace-padded, or credentialed URLs before authorizeRead', async () => {
  const ctx = makeService();

  for (const badMethod of [
    'GET /admin',
    'G\r\nET',
    'GET\tPOST',
    'BAD(METHOD)',
  ]) {
    const res = await ctx.service.handle({
      method: badMethod,
      url: 'https://studio.test/studio/v5',
    });
    assert.equal(
      res.status,
      400,
      `expected 400 for method=${JSON.stringify(badMethod)}`
    );
    assert.deepEqual(await res.json(), { error: 'invalid_request_method' });
  }

  for (const badUrl of [
    'https://user:secret@studio.test/studio/v5',
    'https://user@studio.test/studio/v5',
    'https://studio.test/studio/v5\t\n',
    'https://studio.test/\rstudio/v5',
    ' https://studio.test/studio/v5',
    'https://studio.test/studio/v5 ',
  ]) {
    const res = await ctx.service.handle({ method: 'GET', url: badUrl });
    assert.equal(
      res.status,
      400,
      `expected 400 for url=${JSON.stringify(badUrl)}`
    );
    assert.deepEqual(await res.json(), { error: 'invalid_request_url' });
  }

  assert.equal(ctx.authCalls, 0);
  assert.equal(ctx.loadCalls, 0);

  const okRes = await ctx.service.handle(
    new Request('https://studio.test/studio/v5', { method: 'GET' })
  );
  assert.equal(okRes.status, 200);
  assert.equal(ctx.authCalls, 1);
  assert.equal(ctx.loadCalls, 1);
});
