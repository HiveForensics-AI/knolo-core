import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import { hasSemantic, mountPack, toArrayBuffer } from '../dist/pack.runtime.js';

function withFetch(handler) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  return () => {
    globalThis.fetch = original;
  };
}

test('mountPack enforces strict http(s) protocol allowlist rejecting data:, blob:, ftp:, and file: URLs before fetch', async () => {
  let fetchCalled = false;
  const restore = withFetch(async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  });
  try {
    for (const badUrl of [
      'data:application/octet-stream;base64,AAAA',
      'DATA:text/plain;base64,QUFB',
      'blob:https://example.com/1234',
      'ftp://example.com/pack.knolo',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'vbscript:msgbox(1)',
      'ws://example.com/pack',
      'https://user:pass@example.com/pack.knolo',
      'https://example.com/bad\uD800.knolo',
    ]) {
      await assert.rejects(() => mountPack({ src: badUrl }), TypeError);
    }
    assert.equal(fetchCalled, false);
  } finally {
    restore();
  }
});

test('mountPack blocks HTTP 307 redirect SSRF and enforces bounded streaming body reads', async (t) => {
  const validBytes = await buildPack([
    { id: 'doc-1', text: 'Pack runtime redirect test.' },
  ]);

  let targetHits = 0;
  const targetServer = http.createServer((_req, res) => {
    targetHits += 1;
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.end(Buffer.from(validBytes));
  });
  await new Promise((resolve) => targetServer.listen(0, '127.0.0.1', resolve));
  t.after(() => targetServer.close());
  const targetPort = targetServer.address().port;

  const redirectServer = http.createServer((_req, res) => {
    res.writeHead(307, {
      location: `http://127.0.0.1:${targetPort}/pack.knolo`,
    });
    res.end();
  });
  await new Promise((resolve) =>
    redirectServer.listen(0, '127.0.0.1', resolve)
  );
  t.after(() => redirectServer.close());
  const redirectPort = redirectServer.address().port;

  await assert.rejects(
    () => mountPack({ src: `http://127.0.0.1:${redirectPort}/pack.knolo` }),
    /expects an http\(s\) URL without redirects/
  );
  assert.equal(targetHits, 0);

  const mounted = await mountPack({
    src: `http://127.0.0.1:${targetPort}/pack.knolo`,
  });
  assert.equal(mounted.blocks.length, 1);
  assert.equal(targetHits, 1);

  let redirectCanceled = false;
  let passedInit;
  const restore3xx = withFetch(async (_url, init) => {
    passedInit = init;
    return {
      ok: false,
      status: 302,
      type: 'default',
      headers: new Headers(),
      body: {
        async cancel() {
          redirectCanceled = true;
        },
      },
    };
  });
  try {
    await assert.rejects(
      () => mountPack({ src: 'https://example.com/pack.knolo' }),
      /redirects are not allowed/
    );
    assert.equal(passedInit?.redirect, 'error');
    assert.equal(redirectCanceled, true);
  } finally {
    restore3xx();
  }

  for (const cl of [String(128 * 1024 * 1024 + 1), '99999999999999999999999']) {
    let clCanceled = false;
    const restoreCl = withFetch(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-length': cl }),
      body: {
        getReader() {
          throw new Error(
            'should not read body when Content-Length exceeds cap'
          );
        },
        async cancel() {
          clCanceled = true;
        },
      },
    }));
    try {
      await assert.rejects(
        () => mountPack({ src: 'https://example.com/pack.knolo' }),
        /byte limit/
      );
      assert.equal(clCanceled, true);
    } finally {
      restoreCl();
    }
  }

  let streamCanceled = false;
  const chunk = new Uint8Array(32 * 1024 * 1024);
  let sent = 0;
  const restoreStream = withFetch(async () => ({
    ok: true,
    status: 200,
    headers: new Headers(),
    body: new ReadableStream({
      pull(controller) {
        if (sent >= 6) {
          controller.close();
          return;
        }
        sent += 1;
        controller.enqueue(chunk);
      },
      cancel() {
        streamCanceled = true;
      },
    }),
  }));
  try {
    await assert.rejects(
      () => mountPack({ src: 'https://example.com/pack.knolo' }),
      /byte limit/
    );
    assert.equal(streamCanceled, true);
  } finally {
    restoreStream();
  }
});

test('hasSemantic, mountPack, and toArrayBuffer fail closed on revoked proxies, throwing getters, TOCTOU src, and exotic brands', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const NOOP = () => {};
    const strip = (obj) => Object.setPrototypeOf(obj, null);

    const revokedPack = Proxy.revocable({}, {});
    revokedPack.revoke();
    assert.equal(hasSemantic(revokedPack.proxy), false);

    const revokedSem = Proxy.revocable({}, {});
    revokedSem.revoke();
    assert.equal(hasSemantic({ semantic: revokedSem.proxy }), false);

    assert.equal(
      hasSemantic({
        get semantic() {
          throw new Error('sem-boom');
        },
      }),
      false
    );
    assert.equal(
      hasSemantic({
        semantic: {
          get dims() {
            throw new Error('dims-boom');
          },
        },
      }),
      false
    );

    const rejPromise = Promise.reject(new Error('probe'));
    rejPromise.catch(NOOP);
    for (const exotic of [
      revokedPack.proxy,
      strip(new Error('x')),
      strip(new Date()),
      strip(new Map()),
      strip(new Set()),
      strip(new WeakRef({})),
      strip(new FinalizationRegistry(NOOP)),
      strip(rejPromise),
      strip(new URL('https://example.com')),
      strip(new AbortController()),
      strip(new AbortController().signal),
      strip(new URLSearchParams('a=1')),
      Object.assign(Object.create({ src: new Uint8Array(0) }), {
        src: new Uint8Array(0),
      }),
    ]) {
      assert.equal(hasSemantic({ semantic: exotic }), false);
      await assert.rejects(() => mountPack(exotic), TypeError);
    }

    await assert.rejects(
      () =>
        mountPack({
          get src() {
            throw new Error('src-boom');
          },
        }),
      TypeError
    );

    const validBytes = await buildPack([{ id: 'p', text: 'single read' }]);
    let srcReads = 0;
    const mounted = await mountPack({
      get src() {
        srcReads += 1;
        return srcReads === 1 ? validBytes : 'data:text/plain,evil';
      },
    });
    assert.equal(srcReads, 1);
    assert.equal(mounted.blocks.length, 1);

    assert.throws(() => toArrayBuffer(revokedPack.proxy), TypeError);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
