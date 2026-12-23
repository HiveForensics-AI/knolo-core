// Compare two local builds, including image mount. No network or pack files.
// From the repo root, after building both copies of @knolo/core:
// node packages/core/scripts/benchmark-ranked-query.mjs ../baseline
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import {
  createKnowledgeImageV5,
  queryKnowledgeImageV5,
  parseKnowledgeQueryV5,
} from '../dist/index.js';

const root = process.argv[2];
if (!root) throw new Error('Pass the baseline checkout directory.');
const { queryKnowledgeImageV5: baseline } = await import(
  pathToFileURL(resolve(root, 'packages/core/dist/index.js')).href
);
const runs = 12;
const median = (rows) => {
  const values = rows.slice().sort((a, b) => a - b);
  return (values[runs / 2 - 1] + values[runs / 2]) / 2;
};
const enc = new TextEncoder();
const records = (kind, n, groups) =>
  Array.from({ length: n }, (_, i) => ({
    kind,
    bytes: enc.encode(`${kind} ${i}\n${'page '.repeat(1 + (i % 9))}`),
    meta: {
      group: i % groups,
      title: `KV   batch ${(i * 7919) % 1009} / 记录 ${i}`,
    },
  }));

function bench(sources, targets, groups, order, limit) {
  const { bytes } = createKnowledgeImageV5({
    objects: [
      ...records('chunk', sources, groups),
      ...records('source', targets, groups),
    ],
  });
  const join = targets ? ' JOIN source ON meta.group = meta.group' : '';
  const query = order
    ? `FROM chunk${join} ORDER BY ${order} LIMIT ${limit}`
    : {
        ...parseKnowledgeQueryV5(`FROM chunk${join} LIMIT ${limit}`),
        textQuery: {
          mode: 'all',
          terms: [{ text: 'page', phrase: false }],
          rank: 'relevance',
        },
      };
  const expected = baseline(bytes, query);
  assert.deepEqual(queryKnowledgeImageV5(bytes, query), expected);
  const ms = [[], []];
  for (let i = 0; i < runs; i++) {
    for (const side of i % 2 ? [1, 0] : [0, 1]) {
      const fn = side ? queryKnowledgeImageV5 : baseline;
      const start = performance.now();
      const result = fn(bytes, query);
      ms[side].push(performance.now() - start);
      assert.deepEqual(result, expected);
    }
  }
  console.log(
    JSON.stringify({
      sources,
      targets,
      groups,
      query,
      resultRoot: expected.resultRoot,
      medianMs: ms.map(median),
      ms,
    })
  );
}

for (const limit of [1, 8, 1000]) {
  bench(320, 160, 1, 'meta.title DESC', limit);
  bench(320, 160, 160, 'meta.title DESC', limit);
}
bench(1600, 0, 1, 'meta.title ASC', 8);
bench(320, 160, 1, null, 8);
bench(320, 160, 1, null, 1000);
bench(320, 160, 1, 'id DESC', 8);
