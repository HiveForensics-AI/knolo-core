import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5, mountKnowledgeImageV5 } from '@knolo/core';
import { KnoLoRetriever } from '../src/index.js';

const NOOP = () => {};

test('llamaindex KnoLoRetriever rejects exotic/custom-proto/null/throwing options, invalid paths, and -0 topK', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const strip = (obj) => Object.setPrototypeOf(obj, null);
    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(NOOP);
    const badCtorPromise = Object.assign(strip(Promise.resolve(1)), {
      constructor: 123,
    });
    const tagSpoofedErr = Object.defineProperty(
      strip(new Error('tag')),
      Symbol.toStringTag,
      { value: 'Object', configurable: true }
    );
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const customProto = Object.create({
      packPath: '/tmp/evil.knolo',
      imagePath: '/tmp/evil.v5',
    });
    const badRecords = [
      null,
      [],
      'str',
      customProto,
      new Date(),
      strip(new Date()),
      strip(new Error('x')),
      Object.setPrototypeOf(new Error('y'), Object.prototype),
      tagSpoofedErr,
      strip(/re/),
      strip(new Map()),
      strip(new Set()),
      strip(new WeakMap()),
      strip(new WeakSet()),
      strip(new ArrayBuffer(4)),
      strip(new Uint8Array(4)),
      strip(new DataView(new ArrayBuffer(4))),
      strip(new WeakRef({})),
      strip(new FinalizationRegistry(NOOP)),
      strip(Promise.resolve()),
      strip(rejected),
      badCtorPromise,
      strip(new URL('https://example.com')),
      strip(new URLSearchParams('a=1')),
      strip(new AbortController().signal),
      strip(new String('x')),
      strip(new Number(1)),
      strip(new Boolean(true)),
      revoked.proxy,
    ];
    for (const bad of badRecords) {
      assert.throws(
        () => new KnoLoRetriever(bad),
        /KnoLoRetriever options must be a plain object/
      );
    }

    const throwingOpts = {
      get packPath() {
        throw new Error('getter-boom');
      },
    };
    assert.throws(() => new KnoLoRetriever(throwingOpts), TypeError);

    const nullProtoOpts = Object.assign(Object.create(null), { topK: 3 });
    const okRetriever = new KnoLoRetriever(nullProtoOpts);
    assert.equal(okRetriever.topK, 3);
    assert.equal(okRetriever.packPath, undefined);
    assert.equal(okRetriever.imagePath, undefined);

    assert.throws(() => new KnoLoRetriever({ packPath: '' }), TypeError);
    assert.throws(() => new KnoLoRetriever({ packPath: 'a\0b' }), TypeError);
    assert.throws(
      () => new KnoLoRetriever({ imagePath: 'a\uD800b' }),
      TypeError
    );
    assert.throws(() => new KnoLoRetriever({ topK: -0 }), RangeError);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('llamaindex KnoLoRetriever validates query text, escapes multiline EQL queries, and enforces fatal UTF-8 on V5 objects', async () => {
  const image = mountKnowledgeImageV5(
    createKnowledgeImageV5({
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode('alpha beta gamma'),
          meta: {},
        },
      ],
    }).bytes
  );
  const retriever = new KnoLoRetriever({ image });

  for (const badQuery of [
    null,
    undefined,
    123,
    'bad\0query',
    'bad\uD800query',
    'bad\uDC00query',
  ]) {
    await assert.rejects(() => retriever.retrieve(badQuery), TypeError);
  }

  const results = await retriever.retrieve('alpha\nbeta\tgamma');
  assert.equal(results.length, 1);
  assert.equal(results[0].node.text, 'alpha beta gamma');

  const badUtf8Image = mountKnowledgeImageV5(
    createKnowledgeImageV5({
      objects: [
        {
          kind: 'chunk',
          bytes: new Uint8Array([0x61, 0x6c, 0x70, 0x68, 0x61, 0xff]),
          meta: {},
        },
      ],
    }).bytes
  );
  const badRetriever = new KnoLoRetriever({ image: badUtf8Image });
  await assert.rejects(() => badRetriever.retrieve('alpha'), TypeError);
});
