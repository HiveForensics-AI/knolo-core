import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

const service = () =>
  createKnowledgeStudioServiceV5({ load: async () => ({}) });

test('handle answers a request whose method is not a string with 400', async () => {
  const s = service();
  for (const method of [undefined, null, 1]) {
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

test('handle keeps its responses for real requests and invalid URLs', async () => {
  const s = service();
  assert.equal(
    (await s.handle(new Request('https://studio.invalid/other'))).status,
    404
  );
  assert.equal(
    (
      await s.handle(
        new Request('https://studio.invalid/studio/v5', { method: 'POST' })
      )
    ).status,
    405
  );
  assert.equal(
    (await s.handle(new Request('https://studio.invalid/studio/v5'))).status,
    503
  );
  const invalid = await s.handle(null);
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: 'invalid_request_url' });
  const lower = await s.handle({
    url: 'https://studio.invalid/studio/v5',
    method: 'get',
  });
  assert.equal(lower.status, 503);
});

test('handle still serves the snapshot for GET and HEAD', async () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('studio service'),
        meta: {},
      },
    ],
  });
  const s = createKnowledgeStudioServiceV5({
    load: () => ({ image: image.bytes }),
  });
  const get = await s.handle(new Request('https://studio.invalid/studio/v5'));
  assert.equal(get.status, 200);
  assert.equal((await get.json()).readOnly, true);
  const head = await s.handle(
    new Request('https://studio.invalid/studio/v5', { method: 'HEAD' })
  );
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('handle reads request.method only once', async () => {
  const s = service();
  let reads = 0;
  const response = await s.handle({
    url: 'https://studio.invalid/other',
    get method() {
      reads += 1;
      return reads === 1 ? 'GET' : 1;
    },
  });
  assert.equal(response.status, 404);
  assert.equal(reads, 1);
});
