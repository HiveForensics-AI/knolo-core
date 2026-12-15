#!/usr/bin/env node
// Regenerates packages/core/test/fixtures/unicode17-normalization-test.json
// from the Unicode 17.0.0 NormalizationTest.txt:
//
//   npm run build --workspace @knolo/core
//   node packages/core/scripts/generate-unicode17-normalization-fixture.mjs \
//     path/to/NormalizationTest.txt
//
// Parts 0 and 2 to 5 (specific cases, canonical order, PRI #29, canonical
// closures, chained primary composites) are kept; Part 1 is one line per code
// point, which test/knowledge-query-unicode-nfkc-v2.test.mjs already covers.
// Each case is the distinct columns of c1;c2;c3;c4;c5, then '>' and the
// pinned unicode-nfkc-v2 fold. The five columns are canonically or compatibly
// equivalent, so toNFKC_Casefold maps all of them to the same string; the
// script refuses to write the file when they disagree.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SHA256 =
  '5019ffd530751a741900c849c0e010332f142a3612234639bd200b82138a87db';
const here = dirname(fileURLToPath(import.meta.url));
const output = join(
  here,
  '..',
  'test',
  'fixtures',
  'unicode17-normalization-test.json'
);
const input = process.argv[2];
if (!input) {
  console.error(
    'usage: generate-unicode17-normalization-fixture.mjs <NormalizationTest.txt>'
  );
  process.exit(2);
}
const bytes = readFileSync(input);
const digest = createHash('sha256').update(bytes).digest('hex');
if (digest !== SHA256) {
  console.error('NormalizationTest.txt SHA-256 ' + digest + ' is not 17.0.0');
  process.exit(1);
}
const { foldUnicodeNfkcCasefoldV2: fold } = await import(
  pathToFileURL(join(here, '..', 'dist', 'unicode_nfkc_casefold_v2.js')).href
);
const decode = (hex) =>
  String.fromCodePoint(
    ...hex
      .trim()
      .split(' ')
      .map((h) => parseInt(h, 16))
  );
const encode = (text) =>
  [...text]
    .map((c) => c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'))
    .join(' ');
const cases = [];
let part = null;
for (const line of bytes.toString('utf8').split('\n')) {
  if (line.startsWith('@Part')) {
    part = line.slice(5, 6);
    continue;
  }
  if (!line || line.startsWith('#') || part === null || part === '1') continue;
  const columns = line
    .split(';')
    .slice(0, 5)
    .map((c) => c.trim());
  const folded = columns.map((c) => fold(decode(c)));
  if (new Set(folded).size !== 1) {
    console.error('columns fold differently: ' + line);
    process.exit(1);
  }
  cases.push([...new Set(columns)].join(';') + '>' + encode(folded[0]));
}
const prettier = await import('prettier');
const json = JSON.stringify({
  source: 'NormalizationTest-17.0.0.txt',
  sha256: SHA256,
  parts: [0, 2, 3, 4, 5],
  format:
    'distinct columns of c1;c2;c3;c4;c5 > unicode-nfkc-v2 fold, code points in hex',
  cases,
});
writeFileSync(
  output,
  await prettier.format(json, {
    ...((await prettier.resolveConfig(output)) ?? {}),
    filepath: output,
  })
);
console.log('wrote ' + cases.length + ' cases');
