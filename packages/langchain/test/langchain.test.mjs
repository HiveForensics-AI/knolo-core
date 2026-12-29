import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildPack, createKnowledgeImageV5, mountPack } from '@knolo/core';
import { KnoLoRetriever } from '../src/index.js';

test('KnoLoRetriever returns LangChain-style document metadata', async () => {
  const bytes = await buildPack([
    {
      id: 'doc-1',
      namespace: 'docs',
      text: 'KnoLo adapters integrate with LangChain retrievers.',
    },
  ]);
  const pack = await mountPack({ src: bytes });
  const retriever = new KnoLoRetriever({ pack, topK: 2 });

  const docs = await retriever.getRelevantDocuments('LangChain retriever');

  assert.ok(Array.isArray(docs));
  assert.ok(docs.length > 0);
  assert.equal(typeof docs[0].pageContent, 'string');
  assert.equal(typeof docs[0].metadata.score, 'number');
  assert.equal(docs[0].metadata.source, 'doc-1');
  assert.equal(docs[0].metadata.namespace, 'docs');
  assert.equal(typeof docs[0].metadata.id, 'number');
});

test('KnoLoRetriever loads V4 packs from local paths and URLs', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'knolo-langchain-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, '知识 policy #1%.knolo');
  const text = 'The refund window is 30 days.';
  const bytes = await buildPack(
    [{ id: 'refund-policy', namespace: 'support', text }],
    { format: 4, graph: { enabled: false } }
  );
  await writeFile(filePath, bytes);

  const sources = [
    ['absolute path', filePath],
    ['relative path', path.relative(process.cwd(), filePath)],
    ['file URL', pathToFileURL(filePath).href],
  ];
  for (const [name, packPath] of sources) {
    await t.test(name, async () => {
      const retriever = new KnoLoRetriever({ packPath, topK: 1 });
      const docs = await retriever.getRelevantDocuments('refund');

      assert.equal(docs.length, 1);
      assert.equal(docs[0].pageContent, text);
      assert.equal(docs[0].metadata.source, 'refund-policy');
      assert.equal(docs[0].metadata.namespace, 'support');
      assert.equal(typeof docs[0].metadata.score, 'number');
      assert.equal(typeof docs[0].metadata.id, 'number');
    });
  }

  await t.test('data URL', async () => {
    const packPath = `data:application/octet-stream;base64,${Buffer.from(bytes).toString('base64')}`;
    const retriever = new KnoLoRetriever({ packPath, topK: 1 });
    await assert.rejects(
      () => retriever.getRelevantDocuments('refund'),
      /Unsupported mountPack URL protocol: data:/
    );
  });
});

for (const option of ['packPath', 'imagePath']) {
  test(`KnoLoRetriever retries a failed ${option} load and caches success`, async (t) => {
    const dir = await mkdtemp(path.join(tmpdir(), 'knolo-langchain-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const file = path.join(dir, option);
    const retriever = new KnoLoRetriever({ [option]: file });
    const search = () => retriever.getRelevantDocuments('refund');
    await assert.rejects(search, { code: 'ENOENT', path: file });

    const text = 'The refund window is 30 days.';
    const chunk = { kind: 'chunk', bytes: Buffer.from(text), meta: {} };
    const bytes =
      option === 'packPath'
        ? await buildPack([{ id: 'policy', text }], { format: 4 })
        : createKnowledgeImageV5({ objects: [chunk] }).bytes;
    await writeFile(file, bytes);
    const results = await search();
    assert.equal(results.length, 1);
    assert.equal(results[0].pageContent, text);

    await rm(file);
    assert.deepEqual(await search(), results);
  });
}

test('KnoLoRetriever propagates missing and invalid pack file errors', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'knolo-langchain-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const missingPath = path.join(directory, 'missing.knolo');
  const missing = new KnoLoRetriever({ packPath: missingPath });
  await assert.rejects(missing.getRelevantDocuments('refund'), {
    code: 'ENOENT',
    path: missingPath,
  });

  const invalidPath = path.join(directory, 'invalid.knolo');
  await writeFile(invalidPath, new Uint8Array(0));
  const invalid = new KnoLoRetriever({ packPath: invalidPath });
  await assert.rejects(
    invalid.getRelevantDocuments('refund'),
    /Invalid or truncated pack/
  );
});

test('KnoLoRetriever exposes V5 query roots in adapted document metadata', async () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('V5 adapter evidence'),
        meta: {},
      },
    ],
  });
  const retriever = new KnoLoRetriever({ image, topK: 2 });
  const docs = await retriever.getRelevantDocuments('adapter evidence');

  assert.equal(docs.length, 1);
  assert.equal(docs[0].metadata.compatibility, 'knowledge-image-v5');
  assert.equal(docs[0].metadata.v5Query.stateRoot, image.stateRoot);
  assert.match(docs[0].metadata.v5Query.planRoot, /^sha256-[0-9a-f]{64}$/);
  assert.match(docs[0].metadata.v5Query.resultRoot, /^sha256-[0-9a-f]{64}$/);
});

test('KnoLoRetriever rejects invalid topK on construction and mutation', async () => {  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('V5 adapter evidence'),
        meta: {},
      },
    ],
  });
  for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, null, '2']) {
    assert.throws(
      () => new KnoLoRetriever({ image, topK: invalid }),
      RangeError
    );
  }

  const retriever = new KnoLoRetriever({ image, topK: 2 });
  for (const invalid of [0, -5, 1.5, Number.NaN, '2']) {
    retriever.topK = invalid;
    await assert.rejects(
      () => retriever.getRelevantDocuments('adapter'),
      RangeError
    );
  }
});

test('KnoLoRetriever rejects non-string query text before loading sources', async () => {
  const bytes = await buildPack(
    [{ id: 'policy', namespace: 'support', text: 'The refund window is 30 days.' }],
    { format: 4 }
  );
  const pack = await mountPack({ src: bytes });
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('V5 adapter evidence'),
        meta: {},
      },
    ],
  });
  const retrievers = [
    ['pack', new KnoLoRetriever({ pack, topK: 1 })],
    ['image', new KnoLoRetriever({ image, topK: 1 })],
    [
      'unloadable packPath',
      new KnoLoRetriever({ packPath: path.join(tmpdir(), 'knolo-missing.knolo') }),
    ],
  ];
  const invalidQueries = [undefined, null, 42, true, {}, [], new String('refund')];
  for (const [name, retriever] of retrievers) {
    for (const invalid of invalidQueries) {
      await assert.rejects(
        () => retriever.getRelevantDocuments(invalid),
        (error) =>
          error instanceof TypeError &&
          error.message === 'KnoLoRetriever query text must be a string.',
        `${name} should reject ${String(invalid)} with a TypeError before any I/O`
      );
    }
  }
});
