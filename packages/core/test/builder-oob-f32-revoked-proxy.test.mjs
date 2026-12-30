import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';

test('W12-BUG-08: buildPack rejects shrunk OOB ResizableArrayBuffer Float32Array and detached Float32Array embeddings', async () => {
  const rab = new ArrayBuffer(32, { maxByteLength: 64 });
  const shrunkOob = new Float32Array(rab, 8, 4);
  shrunkOob.set([1, 0, 0, 0]);
  rab.resize(4);

  await assert.rejects(
    () =>
      buildPack([{ text: 'hello world' }], {
        semantic: {
          enabled: true,
          modelId: 'm1',
          embeddings: [shrunkOob],
        },
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /semantic\.embeddings\[0\] must be a non-detached Float32Array\./.test(
        err.message
      )
  );

  const ab = new ArrayBuffer(16);
  const detached = new Float32Array(ab);
  structuredClone(ab, { transfer: [ab] });
  await assert.rejects(
    () =>
      buildPack([{ text: 'hello world' }], {
        semantic: {
          enabled: true,
          modelId: 'm1',
          embeddings: [detached],
        },
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /semantic\.embeddings\[0\] must be a non-detached Float32Array\./.test(
        err.message
      )
  );

  // SharedArrayBuffer-backed Float32Array still succeeds cleanly.
  const sab = new SharedArrayBuffer(16);
  const sharedVec = new Float32Array(sab);
  sharedVec.set([1, 0, 0, 0]);
  const pack = await buildPack([{ text: 'hello world' }], {
    semantic: {
      enabled: true,
      modelId: 'm1',
      embeddings: [sharedVec],
    },
  });
  assert.ok(pack instanceof Uint8Array && pack.byteLength > 0);
});

test('W12-BUG-08: buildPack fails closed without raw TypeError on revoked Proxies in format, quantization.type, agents, and semantic.embeddings', async () => {
  const revObj = Proxy.revocable({}, {});
  revObj.revoke();
  const revArr = Proxy.revocable([], {});
  revArr.revoke();

  await assert.rejects(
    () => buildPack([{ text: 'hello world' }], { format: revObj.proxy }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Unsupported pack format: \[unprintable\]/.test(err.message)
  );

  await assert.rejects(
    () =>
      buildPack([{ text: 'hello world' }], {
        semantic: {
          enabled: true,
          modelId: 'm1',
          embeddings: [new Float32Array([1, 0])],
          quantization: { type: revObj.proxy },
        },
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Unsupported semantic quantization type: \[unprintable\]/.test(
        err.message
      )
  );

  await assert.rejects(
    () => buildPack([{ text: 'hello world' }], { agents: revArr.proxy }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /agent registry must contain only plain objects\./.test(err.message)
  );

  await assert.rejects(
    () =>
      buildPack([{ text: 'hello world' }], {
        semantic: {
          enabled: true,
          modelId: 'm1',
          embeddings: revArr.proxy,
        },
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /semantic\.embeddings must be provided/.test(err.message)
  );
});

test('W12-BUG-08: buildPack rejects sparse [10_000_000] docs/agents, 0->-0 mutating lengths, and stripped exotic built-ins without unhandled rejections', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const sparseBig = new Array(10_000_000);
    const t0 = performance.now();
    await assert.rejects(
      () => buildPack(sparseBig),
      (err) => err instanceof Error && !(err instanceof TypeError)
    );
    await assert.rejects(
      () => buildPack([{ text: 'hello world' }], { agents: sparseBig }),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /sparse/.test(err.message)
    );
    assert.ok(performance.now() - t0 < 200);

    // Mutating length 0 -> -0 on docs array rejected via Object.is.
    let reads = 0;
    const mutDocs = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          reads += 1;
          return reads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    await assert.rejects(
      () => buildPack(mutDocs),
      (err) => err instanceof Error && !(err instanceof TypeError)
    );

    const NOOP = () => {};
    const strip = (obj) => Object.setPrototypeOf(obj, null);
    const rejPromise = Promise.reject(new Error('probe'));
    rejPromise.catch(NOOP);
    for (const bad of [
      strip(new Error('e')),
      strip(new Date()),
      strip(new Map()),
      strip(new Set()),
      strip([][Symbol.iterator]()),
      strip(''[Symbol.iterator]()),
      strip(''.matchAll(/a/g)),
      strip(new Map()[Symbol.iterator]()),
      strip(new Set()[Symbol.iterator]()),
      strip((function* () {})()),
      ...(typeof process.getBuiltinModule === 'function'
        ? [strip((async function* () {})())]
        : []),
      strip(new WeakRef({})),
      strip(new FinalizationRegistry(NOOP)),
      strip(rejPromise),
      strip(new URL('https://example.com')),
      strip(new URLSearchParams('a=1')),
      strip(new DOMException('boom')),
      strip(new AbortController()),
      strip(new AbortController().signal),
      strip(new EventTarget()),
      strip(new Event('x')),
      Object.setPrototypeOf(new Event('x'), Object.prototype),
      strip(new ReadableStream()),
      Object.setPrototypeOf(new ReadableStream(), Object.prototype),
      strip(new WritableStream()),
      strip(new TransformStream()),
      strip(new Intl.DateTimeFormat()),
      Object.setPrototypeOf(new Intl.DateTimeFormat(), Object.prototype),
      strip(new Intl.NumberFormat()),
      strip(new Intl.Locale('en')),
    ]) {
      await assert.rejects(
        () => buildPack([{ text: 'hello world' }], bad),
        (err) =>
          err instanceof Error &&
          /buildPack options must be an object\./.test(err.message)
      );
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
