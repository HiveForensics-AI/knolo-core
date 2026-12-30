import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, createKnowledgeImageV5, mountPack } from '@knolo/core';
import { Document, KnoLoRetriever } from '../src/index.js';

test('Document validates fields, pageContent, metadata, and revoked Proxies safely', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, null);
  const strippedErrorNull = new Error('boom');
  Object.setPrototypeOf(strippedErrorNull, null);
  const strippedErrorObj = new Error('boom');
  Object.setPrototypeOf(strippedErrorObj, Object.prototype);
  const strippedPromise = Promise.resolve(1);
  Object.setPrototypeOf(strippedPromise, null);
  const strippedWeakRef = new WeakRef({});
  Object.setPrototypeOf(strippedWeakRef, null);
  const strippedFinalization = new FinalizationRegistry(() => {});
  Object.setPrototypeOf(strippedFinalization, null);
  const taggedNullProto = Object.assign(Object.create(null), {
    [Symbol.toStringTag]: 'Error',
  });

  const exoticSamples = [
    new Date(),
    new Map(),
    strippedDate,
    strippedErrorNull,
    strippedErrorObj,
    strippedPromise,
    strippedWeakRef,
    strippedFinalization,
    taggedNullProto,
  ];
  if (typeof SharedArrayBuffer === 'function') {
    const strippedSab = new SharedArrayBuffer(4);
    Object.setPrototypeOf(strippedSab, null);
    exoticSamples.push(strippedSab);
  }

  for (const invalidFields of [
    undefined,
    null,
    'text',
    42,
    [],
    ...exoticSamples,
    revoked.proxy,
  ]) {
    assert.throws(
      () => new Document(invalidFields),
      (err) => err instanceof TypeError && /Document fields/i.test(err.message)
    );
  }

  for (const invalidContent of [undefined, null, 123, {}, []]) {
    assert.throws(
      () => new Document({ pageContent: invalidContent }),
      (err) =>
        err instanceof TypeError && /string pageContent/i.test(err.message)
    );
  }

  for (const invalidMetadata of [
    null,
    'meta',
    123,
    [],
    ...exoticSamples,
    revoked.proxy,
  ]) {
    assert.throws(
      () => new Document({ pageContent: 'hello', metadata: invalidMetadata }),
      (err) =>
        err instanceof TypeError && /Document metadata/i.test(err.message)
    );
  }

  const doc = new Document({ pageContent: 'hello' });
  assert.equal(doc.pageContent, 'hello');
  assert.deepEqual(doc.metadata, {});

  const nullProtoMeta = Object.create(null);
  nullProtoMeta.source = 'ok';
  const docNullProto = new Document({
    pageContent: 'world',
    metadata: nullProtoMeta,
  });
  assert.equal(docNullProto.metadata.source, 'ok');
});

test('KnoLoRetriever rejects malformed options, -0 topK, and mixed V4+V5 sources', async () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  const strippedErr = new Error('boom');
  Object.setPrototypeOf(strippedErr, null);
  const strippedProm = Promise.resolve(1);
  Object.setPrototypeOf(strippedProm, null);
  const strippedRef = new WeakRef({});
  Object.setPrototypeOf(strippedRef, null);
  const taggedObj = Object.assign(Object.create(null), {
    [Symbol.toStringTag]: 'Error',
  });

  for (const invalidOptions of [
    null,
    'bad',
    7,
    [],
    new Date(),
    new Map(),
    strippedErr,
    strippedProm,
    strippedRef,
    taggedObj,
    revoked.proxy,
  ]) {
    assert.throws(
      () => new KnoLoRetriever(invalidOptions),
      (err) =>
        err instanceof TypeError && /KnoLoRetriever options/i.test(err.message)
    );
  }

  assert.throws(() => new KnoLoRetriever({ topK: -0 }), RangeError);

  const bytes = await buildPack([
    { id: 'doc-1', namespace: 'docs', text: 'Enterprise refund policy.' },
  ]);
  const pack = await mountPack({ src: bytes });
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Enterprise refund policy.'),
        meta: {},
      },
    ],
  });

  for (const mixed of [
    { pack, image },
    { packPath: './a.knolo', image },
    { pack, imagePath: './b.v5' },
    { packPath: './a.knolo', imagePath: './b.v5' },
  ]) {
    assert.throws(
      () => new KnoLoRetriever(mixed),
      /cannot combine V4 pack\/packPath with V5 image\/imagePath/i
    );
  }

  const retriever = new KnoLoRetriever({ pack });
  retriever.image = image;
  await assert.rejects(
    () => retriever.getRelevantDocuments('refund'),
    /cannot combine V4 pack\/packPath with V5 image\/imagePath/i
  );
});

test('KnoLoRetriever short-circuits blank queries on both V4 and V5 and rejects non-string queries', async () => {
  const bytes = await buildPack([
    { id: 'doc-1', namespace: 'docs', text: 'Annual enterprise refunds.' },
  ]);
  const pack = await mountPack({ src: bytes });
  const v4 = new KnoLoRetriever({ pack, topK: 2 });

  assert.deepEqual(await v4.getRelevantDocuments(''), []);
  assert.deepEqual(await v4.getRelevantDocuments('   \t\n  '), []);

  // Even with a missing packPath, blank query short-circuits to [] consistently with V5.
  const v4Unloaded = new KnoLoRetriever({ packPath: './does-not-exist.knolo' });
  assert.deepEqual(await v4Unloaded.getRelevantDocuments('   '), []);

  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Annual enterprise refunds.'),
        meta: {},
      },
    ],
  });
  const v5 = new KnoLoRetriever({ image, topK: 2 });
  assert.deepEqual(await v5.getRelevantDocuments(''), []);
  assert.deepEqual(await v5.getRelevantDocuments('   '), []);

  for (const badQuery of [undefined, null, 123, {}]) {
    await assert.rejects(
      () => v4.getRelevantDocuments(badQuery),
      (err) => err instanceof TypeError && /queryText/i.test(err.message)
    );
    await assert.rejects(
      () => v5.getRelevantDocuments(badQuery),
      (err) => err instanceof TypeError && /queryText/i.test(err.message)
    );
  }
});

test('KnoLoRetriever validates packPath/imagePath, queryText NUL/surrogates, multiline EQL escaping, fatal UTF-8, and Web/iterator exotics', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rejected = Promise.reject(new Error('handled-langchain'));
    rejected.catch(() => {});
    async function* asyncGen() {
      yield 1;
    }
    class CustomInput {}

    const moreExotics = [
      rejected,
      new URL('https://example.test'),
      new URLSearchParams('q=1'),
      new DOMException('dom'),
      new AbortController(),
      new AbortController().signal,
      new Blob(['x']),
      new TextEncoder(),
      new TextDecoder(),
      new ReadableStream(),
      [][Symbol.iterator](),
      ''[Symbol.iterator](),
      ''.matchAll(/a/g),
      new Map().entries(),
      new Set().values(),
      (function* () {
        yield 1;
      })(),
      ...(typeof process.getBuiltinModule === 'function' ? [asyncGen()] : []),
    ];
    const strippedAbortCtrlObj = Object.assign(
      Object.setPrototypeOf(new AbortController(), Object.prototype),
      { pageContent: 'ok', topK: 2 }
    );
    assert.throws(
      () => new Document(strippedAbortCtrlObj),
      (err) => err instanceof TypeError && /Document fields/i.test(err.message)
    );
    assert.throws(
      () => new KnoLoRetriever(strippedAbortCtrlObj),
      (err) =>
        err instanceof TypeError && /KnoLoRetriever options/i.test(err.message)
    );
    const strippedDomObj = Object.assign(
      Object.setPrototypeOf(new DOMException('dom-obj'), Object.prototype),
      { pageContent: 'ok', topK: 2 }
    );
    for (const badDom of [strippedDomObj, DOMException.prototype]) {
      assert.throws(
        () => new Document(badDom),
        (err) =>
          err instanceof TypeError && /Document fields/i.test(err.message)
      );
      assert.throws(
        () => new KnoLoRetriever(badDom),
        (err) =>
          err instanceof TypeError &&
          /KnoLoRetriever options/i.test(err.message)
      );
    }
    assert.equal(
      new Document({ pageContent: 'ok', name: 'x', message: 'y', code: 1 })
        .pageContent,
      'ok'
    );
    for (const exotic of moreExotics) {
      Object.setPrototypeOf(exotic, null);
      assert.throws(
        () => new Document(exotic),
        (err) =>
          err instanceof TypeError && /Document fields/i.test(err.message)
      );
      assert.throws(
        () => new KnoLoRetriever(exotic),
        (err) =>
          err instanceof TypeError &&
          /KnoLoRetriever options/i.test(err.message)
      );
    }
    assert.throws(
      () => new KnoLoRetriever(new CustomInput()),
      (err) =>
        err instanceof TypeError && /KnoLoRetriever options/i.test(err.message)
    );

    // Invalid packPath and imagePath (empty, whitespace, non-string, NUL, lone surrogates).
    for (const badPath of [
      '',
      '   ',
      123,
      null,
      'bad\0path.knolo',
      'bad\uD800path.knolo',
      'bad\uDC00path.knolo',
    ]) {
      assert.throws(
        () => new KnoLoRetriever({ packPath: badPath }),
        (err) => err instanceof TypeError && /packPath/i.test(err.message)
      );
      assert.throws(
        () => new KnoLoRetriever({ imagePath: badPath }),
        (err) => err instanceof TypeError && /imagePath/i.test(err.message)
      );
    }

    // Multiline EQL query escaping on V5.
    const image = createKnowledgeImageV5({
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Enterprise refund policy covers annual plans.'
          ),
          meta: {},
        },
      ],
    });
    const v5 = new KnoLoRetriever({ image, topK: 2 });
    const docs = await v5.getRelevantDocuments(
      'enterprise\nrefund\r\tpolicy\u2028annual\u2029plans'
    );
    assert.equal(docs.length, 1);
    assert.match(docs[0].pageContent, /Enterprise refund policy/);

    // Query NUL and lone-surrogate rejection on both V4 and V5 (even when otherwise blank).
    const packBytes = await buildPack([
      { id: 'doc-1', namespace: 'docs', text: 'Enterprise refund policy.' },
    ]);
    const pack = await mountPack({ src: packBytes });
    const v4 = new KnoLoRetriever({ pack, topK: 2 });
    for (const badQuery of [
      'refund\0',
      '  \0  ',
      'refund\uD800',
      '  \uDC00  ',
    ]) {
      await assert.rejects(
        () => v4.getRelevantDocuments(badQuery),
        (err) => err instanceof TypeError && /queryText/i.test(err.message)
      );
      await assert.rejects(
        () => v5.getRelevantDocuments(badQuery),
        (err) => err instanceof TypeError && /queryText/i.test(err.message)
      );
    }

    // Fatal UTF-8 decoding in V5 documents.
    const invalidUtf8Bytes = new Uint8Array([
      ...new TextEncoder().encode('corrupttoken '),
      0xff,
      0xfe,
    ]);
    const corruptImage = createKnowledgeImageV5({
      objects: [
        {
          kind: 'chunk',
          bytes: invalidUtf8Bytes,
          meta: {},
        },
      ],
    });
    const corruptV5 = new KnoLoRetriever({ image: corruptImage, topK: 2 });
    await assert.rejects(
      () => corruptV5.getRelevantDocuments('corrupttoken'),
      TypeError
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
