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

test('KnoLoRetriever rejects invalid topK on construction and mutation', async () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('V5 adapter evidence'),
        meta: {},
      },
    ],
  });
  for (const invalid of [
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    null,
    '2',
  ]) {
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

test('KnoLoRetriever rejects malformed options, inherited properties, and invalid paths', async () => {
  for (const invalidOptions of [null, [], 'pack.knolo', 42, true]) {
    assert.throws(() => new KnoLoRetriever(invalidOptions), TypeError);
  }

  const inherited = Object.create({
    packPath: '/etc/passwd',
    imagePath: '/etc/passwd',
    topK: 99,
    maxImageBytes: 10,
  });
  const retriever = new KnoLoRetriever(inherited);
  assert.equal(retriever.packPath, undefined);
  assert.equal(retriever.imagePath, undefined);
  assert.equal(retriever.topK, 5);

  for (const badPath of ['', '   ', 'policy\0.v5', 123, {}]) {
    assert.throws(() => new KnoLoRetriever({ packPath: badPath }), TypeError);
    assert.throws(() => new KnoLoRetriever({ imagePath: badPath }), TypeError);
  }

  for (const invalidMax of [
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '1024',
  ]) {
    assert.throws(
      () =>
        new KnoLoRetriever({
          imagePath: './policy.v5',
          maxImageBytes: invalidMax,
        }),
      RangeError
    );
  }

  const mutated = new KnoLoRetriever({ imagePath: './policy.v5' });
  mutated.imagePath = 'bad\0path.v5';
  await assert.rejects(() => mutated.getRelevantDocuments('refund'), TypeError);

  const mutatedPack = new KnoLoRetriever({ packPath: './policy.knolo' });
  mutatedPack.packPath = '   ';
  await assert.rejects(
    () => mutatedPack.getRelevantDocuments('refund'),
    TypeError
  );
});

test('KnoLoRetriever bounds V5 imagePath reads and rejects directories before buffering', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-langchain-bounds-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const dirRetriever = new KnoLoRetriever({ imagePath: dir });
  await assert.rejects(
    () => dirRetriever.getRelevantDocuments('refund'),
    /regular file/
  );

  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The refund window is 30 days.'),
        meta: {},
      },
    ],
  });
  const file = path.join(dir, 'policy.v5');
  await writeFile(file, image.bytes);

  const oversized = new KnoLoRetriever({
    imagePath: file,
    maxImageBytes: image.bytes.byteLength - 1,
  });
  await assert.rejects(
    () => oversized.getRelevantDocuments('refund'),
    /maximum size/
  );

  const exact = new KnoLoRetriever({
    imagePath: file,
    maxImageBytes: image.bytes.byteLength,
  });
  const docs = await exact.getRelevantDocuments('refund');
  assert.equal(docs.length, 1);
  assert.equal(docs[0].pageContent, 'The refund window is 30 days.');
});

test('KnoLoRetriever fails closed on invalid UTF-8 bytes in V5 image objects', async () => {
  const invalidUtf8 = Uint8Array.from([
    ...new TextEncoder().encode('refund policy '),
    0xff,
    0xfe,
  ]);
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: invalidUtf8,
        meta: {},
      },
    ],
  });
  const retriever = new KnoLoRetriever({ image, topK: 2 });
  await assert.rejects(
    () => retriever.getRelevantDocuments('refund'),
    /valid UTF-8/
  );
});

test('KnoLoRetriever accepts null-prototype options but rejects built-in objects', () => {
  const options = Object.assign(Object.create(null), { topK: 3 });
  assert.equal(new KnoLoRetriever(options).topK, 3);

  for (const value of [
    Object.setPrototypeOf(new Error(), null),
    new Date(),
    new Map(),
    new Uint8Array(),
  ]) {
    assert.throws(() => new KnoLoRetriever(value), {
      name: 'TypeError',
      message: 'KnoLoRetriever options must be an object.',
    });
  }
});

test('KnoLoRetriever reports its own options error for a revoked proxy', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => new KnoLoRetriever(proxy), {
    name: 'TypeError',
    message: 'KnoLoRetriever options must be an object.',
  });
});
