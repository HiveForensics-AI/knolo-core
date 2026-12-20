#!/usr/bin/env node
// Regenerates the textQuery fixtures in packages/core/test/fixtures.
//
//   node packages/core/scripts/generate-text-query-fixtures.mjs v2
//     Writes text-query-unicode-nfkc-v2.json from this checkout's dist build.
//
//   node packages/core/scripts/generate-text-query-fixtures.mjs legacy <core-dist-index.js>
//     Writes text-query-legacy-v1.json from another build of @knolo/core,
//     for example a worktree of commit 4040c3b (before textQuery.matcher):
//       git worktree add /tmp/knolo-main 4040c3b
//       (cd /tmp/knolo-main/packages/core && npm run build)
//       node packages/core/scripts/generate-text-query-fixtures.mjs legacy \
//         /tmp/knolo-main/packages/core/dist/index.js
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, '..', 'test', 'fixtures');
const [mode, distArg] = process.argv.slice(2);

function textPlan(terms, matcher) {
  return {
    // unicode-nfkc-v2 plans use plan version 2.
    version: matcher === 'unicode-nfkc-v2' ? 2 : 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 10,
    textQuery: {
      mode: 'any',
      rank: 'relevance',
      terms: terms.map((term) =>
        typeof term === 'string' ? { text: term, phrase: false } : term
      ),
      ...(matcher ? { matcher } : {}),
    },
  };
}

async function legacy(distIndex) {
  const core = await import(pathToFileURL(resolve(distIndex)).href);
  const texts = {
    ligature: 'The \uFB01le header.',
    decomposed: 'Le cafe\u0301 ouvre.',
    plain: 'A cafe on the corner.',
  };
  const image = core.createKnowledgeImageV5({
    actor: 'text-query-legacy-v1-fixture',
    objects: Object.entries(texts).map(([name, text]) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { name },
    })),
  });
  const results = {};
  for (const term of ['file', 'cafe']) {
    const result = core.queryKnowledgeImageV5(image, textPlan([term]));
    core.verifyKnowledgeQueryResultV5(image, result);
    results[term] = result;
  }
  return {
    description:
      'textQuery results produced by @knolo/core at commit 4040c3b (before textQuery.matcher). Plans omit matcher, so they must keep replaying with the legacy whole-word matcher.',
    commit: '4040c3b',
    image: Buffer.from(image.bytes).toString('base64'),
    results,
  };
}

async function v2() {
  const dist = join(here, '..', 'dist');
  const core = await import(pathToFileURL(join(dist, 'index.js')).href);
  const unicode = await import(
    pathToFileURL(join(dist, 'unicode_nfkc_casefold_v2.js')).href
  );
  const texts = {
    plain: 'A cafe on the corner.',
    nfd: 'Le cafe\u0301 ouvre.',
    digits: 'item2cafe3',
    under: 'snake_cafe_case',
    greek: '\u039F\u0394\u039F\u03A3.\u0391\u0398\u0397\u039D\u0391\u03A3',
    soft: 'infor\u00ADmation desk',
    outlined: 'Plan \u{1CCD6}\u{1CCD7}\u{1CCD8} today',
    cjk: '\u732B\u{33478}',
    future: 'factor \u209D applies',
    stream30: 'a' + '\u0316'.repeat(29) + '\u0301 z',
    stream31: 'a' + '\u0316'.repeat(30) + '\u0301 z',
    ws: 'alpha\u00A0\t\n beta',
    go5: 'x\ngo go go go go',
    go3x2: 'x\ngo go. go go. go go.',
  };
  const image = core.createKnowledgeImageV5({
    actor: 'text-query-unicode-nfkc-v2-fixture',
    objects: Object.entries(texts).map(([name, text]) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { name },
    })),
  });
  const objectNames = Object.fromEntries(
    image.objects.map((object) => [object.id, object.meta.name])
  );
  const queries = {
    cafe: ['cafe'],
    'caf\u00E9': ['caf\u00E9'],
    odos: ['\u03BF\u03B4\u03BF\u03C2'],
    information: ['information'],
    infor: ['infor'],
    abc: ['abc'],
    cat: ['\u732B'],
    w: ['w'],
    stream30: ['a' + '\u0316'.repeat(29) + '\u0301'],
    stream31: ['a' + '\u0316'.repeat(30) + '\u0301'],
    whitespace: [{ text: 'alpha beta', phrase: true }],
    overlap: [{ text: 'go go', phrase: true }],
  };
  const cases = Object.entries(queries).map(([name, terms]) => {
    const result = core.queryKnowledgeImageV5(
      image,
      textPlan(terms, 'unicode-nfkc-v2')
    );
    core.verifyKnowledgeQueryResultV5(image, result);
    return {
      name,
      plan: result.plan,
      planRoot: result.planRoot,
      resultRoot: result.resultRoot,
      hits: result.hits.map((hit) => objectNames[hit.objectId]),
    };
  });
  let digest = 2166136261;
  let words = 0;
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const out = unicode.foldUnicodeNfkcCasefoldV2(String.fromCodePoint(cp));
    for (let i = 0; i < out.length; i++)
      digest = Math.imul(digest ^ out.charCodeAt(i), 16777619) >>> 0;
    digest = Math.imul(digest ^ 0xffff, 16777619) >>> 0;
    if (unicode.isUnicode17WordCodePoint(cp)) words += 1;
  }
  return {
    description:
      'unicode-nfkc-v2 textQuery results and the FNV-1a digest of the fold of every code point (surrogates excluded, 0xFFFF between outputs). Generated by packages/core/scripts/generate-text-query-fixtures.mjs.',
    unicodeVersion: '17.0.0',
    allCodePointsFnv1a32: digest.toString(16),
    unicode17WordCodePoints: words,
    image: Buffer.from(image.bytes).toString('base64'),
    objectNames,
    cases,
  };
}

let out;
let file;
if (mode === 'v2') {
  out = await v2();
  file = 'text-query-unicode-nfkc-v2.json';
} else if (mode === 'legacy' && distArg) {
  out = await legacy(distArg);
  file = 'text-query-legacy-v1.json';
} else {
  console.error(
    'usage: generate-text-query-fixtures.mjs v2 | legacy <core-dist-index.js>'
  );
  process.exit(2);
}
// Prettier-formatted, so running the script again leaves git status clean.
const prettier = await import('prettier');
const target = join(fixtures, file);
writeFileSync(
  target,
  await prettier.format(JSON.stringify(out), {
    ...((await prettier.resolveConfig(target)) ?? {}),
    filepath: target,
  })
);
console.log('wrote', file);
