import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { KarError } from '../dist/experimental/kar/types.js';
import {
  imageBytes,
  openKarImage,
  projectKnowledgeImage,
} from '../dist/experimental/kar/v5.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'kar-v5-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('kar v5 hardening test payload'),
        meta: { source: 'doc.md', count: 3n, tag: new Uint8Array([1, 2]) },
      },
    ],
  });
}

test('imageBytes and openKarImage fail closed with KarError on revoked Proxies and throwing null-proto errors', () => {
  const image = makeImage();

  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();
  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();

  assert.throws(
    () => imageBytes(revokedObj),
    (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
  );
  assert.throws(
    () => openKarImage(revokedObj),
    (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
  );
  assert.throws(
    () =>
      imageBytes({
        stateRoot: image.stateRoot,
        commitDigest: image.commitDigest,
        commit: image.commit,
        objects: revokedArr,
        bytes: image.bytes,
      }),
    (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
  );

  // Proxy throwing null-prototype object, Symbol, revoked Proxy, and Error with throwing message getter
  const errWithThrowingMessage = new Error('hidden');
  Object.defineProperty(errWithThrowingMessage, 'message', {
    get() {
      throw new Error('message getter boom');
    },
  });
  for (const thrown of [
    Object.create(null),
    Symbol('boom'),
    revokedObj,
    errWithThrowingMessage,
    {
      toString() {
        throw new Error('toString boom');
      },
      valueOf() {
        throw new Error('valueOf boom');
      },
    },
  ]) {
    const hostileProxy = new Proxy(
      {},
      {
        getOwnPropertyDescriptor() {
          throw thrown;
        },
      }
    );
    assert.throws(
      () => imageBytes(hostileProxy),
      (err) =>
        err instanceof KarError &&
        err.code === 'KAR_IMAGE_REJECTED' &&
        typeof err.message === 'string' &&
        err.message.length > 0
    );
    assert.throws(
      () => openKarImage(hostileProxy),
      (err) =>
        err instanceof KarError &&
        err.code === 'KAR_IMAGE_REJECTED' &&
        typeof err.message === 'string' &&
        err.message.length > 0
    );
  }
});

test('projectKnowledgeImage rejects cyclic meta, excessive depth, sparse arrays, revoked Proxies, and exotic meta objects with KarError', async () => {
  const image = makeImage();
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    // 1. Cyclic object.meta
    const cyclicMeta = { source: 'doc.md' };
    cyclicMeta.self = cyclicMeta;
    assert.throws(
      () =>
        projectKnowledgeImage({
          ...image,
          objects: [{ ...image.objects[0], meta: cyclicMeta }],
        }),
      (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
    );

    // 2. Cyclic array in object.meta
    const cyclicArr = [];
    cyclicArr.push(cyclicArr);
    assert.throws(
      () =>
        projectKnowledgeImage({
          ...image,
          objects: [{ ...image.objects[0], meta: { items: cyclicArr } }],
        }),
      (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
    );

    // 3. Deeply nested meta (> 64 levels)
    let deep = { leaf: 1 };
    for (let i = 0; i < 80; i += 1) {
      deep = { child: deep };
    }
    assert.throws(
      () =>
        projectKnowledgeImage({
          ...image,
          objects: [{ ...image.objects[0], meta: deep }],
        }),
      (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
    );

    // 4. Sparse 10M array in meta rejected in O(1)
    const sparse = new Array(10_000_000);
    const start = Date.now();
    assert.throws(
      () =>
        projectKnowledgeImage({
          ...image,
          objects: [{ ...image.objects[0], meta: { items: sparse } }],
        }),
      (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
    );
    assert.ok(Date.now() - start < 250);

    // 5. Revoked Proxy in image, objects, object, meta
    const { proxy: revObj, revoke: revokeObj } = Proxy.revocable({}, {});
    revokeObj();
    const { proxy: revArr, revoke: revokeArr } = Proxy.revocable([], {});
    revokeArr();
    assert.throws(
      () => projectKnowledgeImage(revObj),
      (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
    );
    assert.throws(
      () => projectKnowledgeImage({ ...image, objects: revArr }),
      (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
    );
    assert.throws(
      () =>
        projectKnowledgeImage({
          ...image,
          objects: [{ ...image.objects[0], meta: revObj }],
        }),
      (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
    );

    // 6. Stripped exotics & rejected Promise inside meta (0 unhandledRejection)
    const rejected = Promise.reject(new Error('meta-rejected'));
    Object.setPrototypeOf(rejected, null);
    const strippedUrl = Object.setPrototypeOf(
      new URL('https://example.com'),
      null
    );
    const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
    for (const exotic of [rejected, strippedUrl, strippedWeakRef]) {
      assert.throws(
        () =>
          projectKnowledgeImage({
            ...image,
            objects: [{ ...image.objects[0], meta: { bad: exotic } }],
          }),
        (err) => err instanceof KarError && err.code === 'KAR_IMAGE_REJECTED'
      );
    }

    // 7. Single-read TOCTOU check on object.meta
    let metaReads = 0;
    const objWithGetter = {
      id: image.objects[0].id,
      kind: image.objects[0].kind,
      bytes: image.objects[0].bytes,
      get meta() {
        metaReads += 1;
        return { source: 'once.md' };
      },
    };
    const projected = projectKnowledgeImage({
      ...image,
      objects: [objWithGetter],
    });
    assert.equal(metaReads, 1);
    assert.equal(projected.objects.get(image.objects[0].id)?.source, 'once.md');

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('projectKnowledgeImage preserves DAG shared references, cross-realm Uint8Array, and __proto__ data keys safely', () => {
  const image = makeImage();
  const shared = { tag: 'shared' };
  const crossU8 = vm.runInNewContext('Uint8Array.from([4, 5])');
  const protoMeta = Object.create(null);
  protoMeta.source = 'dag.md';
  protoMeta.a = shared;
  protoMeta.b = shared;
  protoMeta.bytes = crossU8;
  Object.defineProperty(protoMeta, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    configurable: true,
    writable: true,
  });

  const projected = projectKnowledgeImage({
    ...image,
    objects: [{ ...image.objects[0], meta: protoMeta }],
  });
  const row = projected.objects.get(image.objects[0].id);
  assert.ok(row);
  assert.equal(row.source, 'dag.md');
  assert.deepEqual(row.metadata.meta.a, { tag: 'shared' });
  assert.deepEqual(row.metadata.meta.b, { tag: 'shared' });
  assert.deepEqual(row.metadata.meta.bytes, { 0: 4, 1: 5 });
  assert.equal({}.polluted, undefined);
});
