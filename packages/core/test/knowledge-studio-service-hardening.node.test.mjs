import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

test('createKnowledgeStudioServiceV5 rejects non-normalized paths and non-boolean authorizeRead decisions', async () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('studio'),
        meta: {},
      },
    ],
  });
  const load = () => ({ image: image.bytes });

  for (const badPath of [
    '/studio/../v5',
    '/studio/./v5',
    '/studio//v5',
    '/studio\\v5',
    '/studio/v5?x=1',
    '/studio/v5#hash',
    '/studio/ v5',
  ]) {
    assert.throws(
      () => createKnowledgeStudioServiceV5({ path: badPath, load }),
      /absolute, normalized path/
    );
  }

  for (const nonBool of [() => 'deny', async () => 'deny', () => 1, () => ({})]) {
    const svc = createKnowledgeStudioServiceV5({
      load,
      authorizeRead: nonBool,
    });
    const res = await svc.handle(new Request('https://studio.test/studio/v5'));
    assert.equal(res.status, 403);
  }

  const allowedSvc = createKnowledgeStudioServiceV5({
    path: '/api/v5/studio',
    load,
    authorizeRead: async () => true,
  });
  const okRes = await allowedSvc.handle(
    new Request('https://studio.test/api/v5/studio')
  );
  assert.equal(okRes.status, 200);
});
