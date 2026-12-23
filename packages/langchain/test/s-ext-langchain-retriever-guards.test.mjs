import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5, mountKnowledgeImageV5 } from '@knolo/core';
import { Document, KnoLoRetriever } from '../src/index.js';

test('KnoLoRetriever and Document reject exotic/null options, inherited paths, invalid paths, and -0 topK', () => {
  const strippedErr = Object.setPrototypeOf(new Error('x'), null);
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const badRecords = [
    null,
    [],
    'str',
    new Date(),
    strippedErr,
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(rejected, null),
    revoked.proxy,
  ];
  for (const bad of badRecords) {
    assert.throws(
      () => new KnoLoRetriever(bad),
      /KnoLoRetriever options must be a plain object/
    );
    assert.throws(
      () => new Document(bad),
      /Document options must be a plain object/
    );
  }

  const inheritedOpts = Object.create({ packPath: '/tmp/evil.knolo', imagePath: '/tmp/evil.v5' });
  const r = new KnoLoRetriever(inheritedOpts);
  assert.equal(r.packPath, undefined);
  assert.equal(r.imagePath, undefined);

  assert.throws(() => new KnoLoRetriever({ packPath: '' }), TypeError);
  assert.throws(() => new KnoLoRetriever({ packPath: 'a\0b' }), TypeError);
  assert.throws(() => new KnoLoRetriever({ imagePath: 'a\uD800b' }), TypeError);
  assert.throws(() => new KnoLoRetriever({ topK: -0 }), RangeError);
});

test('KnoLoRetriever validates query text, escapes multiline EQL queries, and enforces fatal UTF-8 on V5 objects', async () => {
  const image = mountKnowledgeImageV5(
    createKnowledgeImageV5({
      objects: [
        { kind: 'chunk', bytes: new TextEncoder().encode('alpha beta gamma'), meta: {} },
      ],
    }).bytes
  );
  const retriever = new KnoLoRetriever({ image });

  for (const badQuery of [null, undefined, 123, 'bad\0query', 'bad\uD800query']) {
    await assert.rejects(() => retriever.getRelevantDocuments(badQuery), TypeError);
  }

  const docs = await retriever.getRelevantDocuments('alpha\nbeta\tgamma');
  assert.equal(docs.length, 1);
  assert.equal(docs[0].pageContent, 'alpha beta gamma');

  const badUtf8Image = mountKnowledgeImageV5(
    createKnowledgeImageV5({
      objects: [
        { kind: 'chunk', bytes: new Uint8Array([0x61, 0x6c, 0x70, 0x68, 0x61, 0xff]), meta: {} },
      ],
    }).bytes
  );
  const badRetriever = new KnoLoRetriever({ image: badUtf8Image });
  await assert.rejects(() => badRetriever.getRelevantDocuments('alpha'), TypeError);
});
