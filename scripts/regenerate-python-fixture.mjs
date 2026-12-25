#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPack, mountPack } from '../packages/core/dist/index.js';
import { rankBM25L } from '../packages/core/dist/rank.js';
import { normalize, tokenize } from '../packages/core/dist/tokenize.js';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const fixtureDir = path.join(repoRoot, 'packages/core-python/tests/fixtures');
const corpusDir = path.join(fixtureDir, 'corpus');

const checkOnly = process.argv.includes('--check');
const corpus = [
  { file: 'intro.md', id: 'intro.md', namespace: 'docs.alpha' },
  { file: 'runtime.md', id: 'runtime.md', namespace: 'docs.beta' },
  { file: 'other.md', id: 'other.md', namespace: 'docs.alpha' },
];
const v4Corpus = [
  ...corpus,
  { file: 'terms.md', id: 'terms.md', namespace: 'docs.café' },
];
const v4Queries = [
  { q: 'alpha beta' },
  { q: 'BETA', topK: 2 },
  { q: 'cafe' },
  { q: 'CAFÉ zero-downtime' },
  { q: 'zero downtime' },
  { q: 'reference' },
  { q: 'beta', namespace: 'docs.beta' },
  { q: 'beta', namespace: ['DOCS.CAFE', 'docs.alpha'] },
  { q: 'alpha', source: 'other.md' },
  { q: 'alpha', namespace: 'docs.beta' },
];

function parseCorpusMarkdown(fileName, contents) {
  const normalized = contents.replace(/\r\n/g, '\n').trim();
  const lines = normalized.split('\n');
  const headingLine = lines[0];
  if (!headingLine?.startsWith('# ')) {
    throw new Error(`${fileName} must start with a level-1 markdown heading`);
  }

  const heading = headingLine.slice(2).trim();
  const text = lines.slice(1).join('\n').trim();
  if (!heading) {
    throw new Error(`${fileName} is missing a heading title`);
  }
  if (!text) {
    throw new Error(`${fileName} is missing body text`);
  }

  return { heading, text };
}

async function loadDocs(items) {
  const docs = [];
  for (const item of items) {
    const raw = await readFile(path.join(corpusDir, item.file), 'utf8');
    const parsed = parseCorpusMarkdown(item.file, raw);
    docs.push({
      id: item.id,
      heading: parsed.heading,
      namespace: item.namespace,
      text: parsed.text,
    });
  }
  return docs;
}

// The BM25 core of query(): body terms only, without the heading, proximity,
// expansion and diversity steps that the Python runtime does not have.
function lexicalHits(pack, { q, topK = 10, namespace, source }) {
  const terms = new Set(tokenize(q).map((token) => token.term));
  const allowed = (filter, value) =>
    filter === undefined ||
    [filter]
      .flat()
      .map(normalize)
      .includes(normalize(value ?? ''));
  const candidates = new Map();
  const dfs = new Map();
  pack.blocks.forEach((text, blockId) => {
    const tf = new Map();
    for (const { term } of tokenize(text)) {
      if (terms.has(term)) tf.set(term, (tf.get(term) ?? 0) + 1);
    }
    for (const term of tf.keys()) dfs.set(term, (dfs.get(term) ?? 0) + 1);
    if (
      tf.size &&
      allowed(namespace, pack.namespaces[blockId]) &&
      allowed(source, pack.docIds[blockId])
    ) {
      candidates.set(blockId, { tf });
    }
  });
  const { avgBlockLen, blocks } = pack.meta.stats;
  return rankBM25L(
    candidates,
    avgBlockLen,
    blocks,
    dfs,
    pack.blockTokenLens
  ).slice(0, topK);
}

const v4Docs = await loadDocs(v4Corpus);
const v4Bytes = await buildPack(v4Docs, {
  graph: { enabled: true },
  semantic: {
    enabled: true,
    modelId: 'fixture-embedding',
    embeddings: v4Docs.map((_, index) => Float32Array.from([1, index])),
  },
});
const v4Pack = await mountPack({ src: v4Bytes });
const v4Expected = {
  stats: v4Pack.meta.stats,
  lexicon: [...v4Pack.lexicon],
  postings: [...v4Pack.postings],
  blocks: v4Pack.blocks,
  headings: v4Pack.headings,
  docIds: v4Pack.docIds,
  namespaces: v4Pack.namespaces,
  blockTokenLens: v4Pack.blockTokenLens,
  queries: v4Queries.map((query) => ({
    ...query,
    hits: lexicalHits(v4Pack, query),
  })),
};
const outputs = [
  [
    'simple.knolo',
    await buildPack(await loadDocs(corpus), {
      format: 3,
      graph: { enabled: true },
    }),
  ],
  ['simple-v4.knolo', v4Bytes],
  ['simple-v4.expected.json', `${JSON.stringify(v4Expected, null, 2)}\n`],
];

const stale = [];
for (const [name, content] of outputs) {
  const target = path.join(fixtureDir, name);
  const label = path.relative(repoRoot, target);
  if (!checkOnly) {
    await writeFile(target, content);
    console.log(`Wrote ${label}`);
  } else if (
    Buffer.compare(Buffer.from(content), await readFile(target)) === 0
  ) {
    console.log(`Fixture matches ${label}`);
  } else {
    stale.push(label);
  }
}
if (stale.length > 0) {
  throw new Error(`Fixture bytes differ from ${stale.join(', ')}`);
}
