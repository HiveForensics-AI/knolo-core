import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

function makeLoader() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('studio fail-closed test'),
        meta: {},
      },
    ],
  });
  return () => ({ image: image.bytes });
}

test('createKnowledgeStudioServiceV5 validates options, rejects falsy authorizeRead, percent/control paths, and locks options against post-construction mutation', async () => {
  const load = makeLoader();

  // Non-plain options and missing/inherited load must throw.
  for (const badOpts of [
    null,
    undefined,
    [],
    Object.create({ load }),
    {},
    { load: 'not-a-fn' },
  ]) {
    assert.throws(() => createKnowledgeStudioServiceV5(badOpts));
  }

  // Percent-encoded paths, control chars, null path, and inherited path must throw.
  for (const badPath of [
    null,
    '/studio/%2e%2e/v5',
    '/studio/%2fv5',
    '/studio/\x00v5',
    '/studio/\nv5',
    '/studio/\x7fv5',
  ]) {
    assert.throws(
      () => createKnowledgeStudioServiceV5({ load, path: badPath }),
      /absolute, normalized path/
    );
  }
  const inheritedPathOpts = Object.assign(Object.create({ path: '/studio/v5' }), {
    load,
  });
  assert.throws(
    () => createKnowledgeStudioServiceV5(inheritedPathOpts),
    /plain object|absolute, normalized path/
  );

  // Non-function authorizeRead (including falsy values that previously failed open) must throw.
  for (const badAuth of [false, null, 0, '', 'allow', {}]) {
    assert.throws(
      () => createKnowledgeStudioServiceV5({ load, authorizeRead: badAuth }),
      /authorizeRead/
    );
  }
  const inheritedAuthOpts = Object.assign(
    Object.create({ authorizeRead: () => false }),
    { load }
  );
  assert.throws(
    () => createKnowledgeStudioServiceV5(inheritedAuthOpts),
    /plain object|authorizeRead/
  );

  // Null-prototype options object with own load still succeeds.
  const nullProtoOpts = Object.assign(Object.create(null), {
    load,
    path: '/api/v5/studio',
  });
  const nullProtoSvc = createKnowledgeStudioServiceV5(nullProtoOpts);
  const nullProtoRes = await nullProtoSvc.handle(
    new Request('https://studio.test/api/v5/studio')
  );
  assert.equal(nullProtoRes.status, 200);

  // Post-construction mutation of options.authorizeRead / options.load must not bypass auth.
  const mutableOpts = {
    load,
    authorizeRead: () => false,
  };
  const svc = createKnowledgeStudioServiceV5(mutableOpts);
  mutableOpts.authorizeRead = undefined;
  mutableOpts.load = () => {
    throw new Error('should not be called');
  };
  const denied = await svc.handle(new Request('https://studio.test/studio/v5'));
  assert.equal(denied.status, 403);
});

test('createKnowledgeStudioServiceV5 fails closed on throwing authorizeRead, non-HTTP(S) schemes, url TOCTOU, bad methods, and HEAD error bodies', async () => {
  const load = makeLoader();

  // Sync throw and async rejection in authorizeRead must return 403, not leak exceptions.
  for (const throwingAuth of [
    () => {
      throw new Error('auth backend down');
    },
    async () => {
      throw new Error('async auth timeout');
    },
  ]) {
    const svc = createKnowledgeStudioServiceV5({
      load,
      authorizeRead: throwingAuth,
    });
    const res = await svc.handle(new Request('https://studio.test/studio/v5'));
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: 'studio_read_not_authorized' });

    // HEAD on 403 must suppress response body.
    const headDenied = await svc.handle(
      new Request('https://studio.test/studio/v5', { method: 'HEAD' })
    );
    assert.equal(headDenied.status, 403);
    assert.equal(await headDenied.text(), '');
  }

  // Non-HTTP(S) schemes, malformed request objects, and blank methods return 400.
  let seenUrl;
  let urlReads = 0;
  const svc = createKnowledgeStudioServiceV5({
    load,
    authorizeRead: (req) => {
      seenUrl = req.url;
      return true;
    },
  });

  const fileRes = await svc.handle({
    method: 'GET',
    url: 'file:///studio/v5',
  });
  assert.equal(fileRes.status, 400);
  assert.deepEqual(await fileRes.json(), { error: 'invalid_request_url' });

  const badMethodRes = await svc.handle({
    method: '   ',
    url: 'https://studio.test/studio/v5',
  });
  assert.equal(badMethodRes.status, 400);
  assert.deepEqual(await badMethodRes.json(), { error: 'invalid_request_method' });

  const nullReqRes = await svc.handle(null);
  assert.equal(nullReqRes.status, 400);

  // HEAD on 404 and 503 must also suppress response bodies.
  const head404 = await svc.handle(
    new Request('https://studio.test/other', { method: 'HEAD' })
  );
  assert.equal(head404.status, 404);
  assert.equal(await head404.text(), '');

  const failingSvc = createKnowledgeStudioServiceV5({
    load: () => {
      throw new Error('boom');
    },
  });
  const head503 = await failingSvc.handle(
    new Request('https://studio.test/studio/v5', { method: 'HEAD' })
  );
  assert.equal(head503.status, 503);
  assert.equal(await head503.text(), '');

  // Single-read of request.url ensures authorizeRead receives the exact parsed URL.
  const toctouRequest = { method: 'GET' };
  Object.defineProperty(toctouRequest, 'url', {
    enumerable: true,
    get() {
      urlReads += 1;
      return urlReads === 1
        ? 'https://studio.test/studio/v5'
        : 'https://studio.test/decoy';
    },
  });
  const ok = await svc.handle(toctouRequest);
  assert.equal(ok.status, 200);
  assert.equal(urlReads, 1);
  assert.equal(seenUrl, 'https://studio.test/studio/v5');
});
