import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildPack,
  createKnowledgeImageV5,
  migrateV4ToV5,
  mountKnowledgeImageV5,
  mountPack,
} from '@knolo/core';
import { KnoLoRetriever } from '../src/index.js';

test('KnoLoRetriever returns LlamaIndex-style nodes', async () => {
  const bytes = await buildPack([
    {
      id: 'doc-2',
      namespace: 'guides',
      text: 'LlamaIndex can consume retrieval nodes and scores.',
    },
  ]);
  const pack = await mountPack({ src: bytes });
  const retriever = new KnoLoRetriever({ pack, topK: 3 });

  const results = await retriever.retrieve('retrieval nodes');

  assert.ok(Array.isArray(results));
  assert.ok(results.length > 0);
  assert.equal(typeof results[0].node.text, 'string');
  assert.equal(typeof results[0].score, 'number');
  assert.equal(typeof results[0].node.metadata.score, 'number');
  assert.equal(results[0].node.metadata.source, 'doc-2');
  assert.equal(results[0].node.metadata.namespace, 'guides');
  assert.equal(typeof results[0].node.metadata.id, 'number');
});

test('KnoLoRetriever loads V4 packs from local paths and URLs', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'knolo-llamaindex-'));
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
      const results = await retriever.retrieve('refund');

      assert.equal(results.length, 1);
      assert.equal(results[0].node.text, text);
      assert.equal(results[0].node.metadata.source, 'refund-policy');
      assert.equal(results[0].node.metadata.namespace, 'support');
      assert.equal(typeof results[0].score, 'number');
      assert.equal(results[0].score, results[0].node.metadata.score);
      assert.equal(typeof results[0].node.metadata.id, 'number');
    });
  }

  await t.test('data URL', async () => {
    const packPath = `data:application/octet-stream;base64,${Buffer.from(bytes).toString('base64')}`;
    const retriever = new KnoLoRetriever({ packPath, topK: 1 });
    await assert.rejects(
      () => retriever.retrieve('refund'),
      /Unsupported mountPack URL protocol: data:/
    );
  });
});

for (const option of ['packPath', 'imagePath']) {
  test(`KnoLoRetriever retries a failed ${option} load and caches success`, async (t) => {
    const dir = await mkdtemp(path.join(tmpdir(), 'knolo-llamaindex-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const file = path.join(dir, option);
    const retriever = new KnoLoRetriever({ [option]: file });
    const search = () => retriever.retrieve('refund');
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
    assert.equal(results[0].node.text, text);

    await rm(file);
    assert.deepEqual(await search(), results);
  });
}

test('KnoLoRetriever propagates missing and invalid pack file errors', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'knolo-llamaindex-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const missingPath = path.join(directory, 'missing.knolo');
  const missing = new KnoLoRetriever({ packPath: missingPath });
  await assert.rejects(missing.retrieve('refund'), {
    code: 'ENOENT',
    path: missingPath,
  });

  const invalidPath = path.join(directory, 'invalid.knolo');
  await writeFile(invalidPath, new Uint8Array(0));
  const invalid = new KnoLoRetriever({ packPath: invalidPath });
  await assert.rejects(invalid.retrieve('refund'), /Invalid or truncated pack/);
});

test('KnoLoRetriever exposes V5 query roots in adapted node metadata', async () => {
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
  const results = await retriever.retrieve('adapter evidence');

  assert.equal(results.length, 1);
  assert.equal(results[0].node.metadata.compatibility, 'knowledge-image-v5');
  assert.equal(results[0].node.metadata.v5Query.stateRoot, image.stateRoot);
  assert.match(
    results[0].node.metadata.v5Query.planRoot,
    /^sha256-[0-9a-f]{64}$/
  );
  assert.match(
    results[0].node.metadata.v5Query.resultRoot,
    /^sha256-[0-9a-f]{64}$/
  );
});

test('KnoLoRetriever returns each passage of a migrated V5 image once', async () => {
  const texts = [
    'Refunds are available within 30 days.',
    'Annual refunds need finance approval.',
    'Late refunds go to a manager.',
    'Card refunds take 5 days.',
  ];
  const pack = await buildPack(
    texts.map((text, index) => ({ id: `policy-${index}`, text }))
  );
  const { image } = await migrateV4ToV5(pack);
  const retriever = new KnoLoRetriever({
    image: mountKnowledgeImageV5(image),
    topK: texts.length,
  });
  const results = await retriever.retrieve('refunds');

  assert.deepEqual(
    results.map((result) => result.node.text).sort(),
    [...texts].sort()
  );
  assert.ok(results.every((result) => result.node.metadata.kind === 'chunk'));
});

test('KnoLoRetriever answers whole questions on a V5 image, best passage first', async () => {
  const passages = {
    policy: 'Refund policy: ask for a refund within 30 days.',
    plans: 'A refund for annual plans needs approval. The policy lists who.',
    shipping: 'Shipping takes 5 days. Returns are on the refund page.',
    korean: '환불은 30일 안에 신청할 수 있습니다.',
    code: 'The importer is written in C# and Node.js.',
  };
  const image = createKnowledgeImageV5({
    objects: Object.values(passages).map((text) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: {},
    })),
  });
  const retriever = new KnoLoRetriever({ image, topK: 3 });
  const ask = async (question) =>
    (await retriever.retrieve(question)).map((result) => [
      result.node.metadata.match,
      Object.keys(passages).find((key) => passages[key] === result.node.text),
    ]);

  const both = [
    ['all', 'policy'],
    ['all', 'plans'],
  ];
  assert.deepEqual(await ask('refund policy'), both);
  assert.deepEqual(await ask('What is the refund policy?'), both);
  assert.deepEqual(await ask('Written in C# (or "Node.js")?'), [
    ['all', 'code'],
  ]);
  // SEARCH still finds a word inside a longer one.
  assert.deepEqual(await ask('import'), [['all', 'code']]);
  // No passage has every word: the one with the most words comes first.
  assert.deepEqual(await ask('How long does shipping take for returns?'), [
    ['partial', 'shipping'],
  ]);
  assert.deepEqual(await ask('환불은 어떻게 하나요?'), [['partial', 'korean']]);
  assert.deepEqual(await ask('warehouse?'), []);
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
  for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, null, '2']) {
    assert.throws(
      () => new KnoLoRetriever({ image, topK: invalid }),
      RangeError
    );
  }

  const retriever = new KnoLoRetriever({ image, topK: 2 });
  for (const invalid of [0, -5, 1.5, Number.NaN, '2']) {
    retriever.topK = invalid;
    await assert.rejects(() => retriever.retrieve('adapter'), RangeError);
  }
});
