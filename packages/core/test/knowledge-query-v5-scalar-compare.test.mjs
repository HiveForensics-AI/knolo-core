import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  createKnowledgeImageV5,
  queryKnowledgeImageV5,
} from '../dist/index.js';

test('knowledge_query_v5 compares mixed scalar keys deterministically without localeCompare', () => {
  const src = readFileSync(
    new URL('../src/knowledge_query_v5.ts', import.meta.url),
    'utf8',
  );
  assert.equal(src.includes('localeCompare'), false);

  const image = createKnowledgeImageV5({
    actor: 'scalar-sort-test',
    sequence: 1,
    objects: [
      { kind: 'record', bytes: new TextEncoder().encode('a'), meta: { rank: 'z' } },
      { kind: 'record', bytes: new TextEncoder().encode('b'), meta: { rank: 10 } },
      { kind: 'record', bytes: new TextEncoder().encode('c'), meta: { rank: true } },
    ],
  });

  const result = queryKnowledgeImageV5(
    image,
    'FROM record ORDER BY meta.rank ASC',
  );

  assert.equal(result.hits.length, 3);
  const byId = new Map(image.objects.map((o) => [o.id, o]));
  assert.deepEqual(
    result.hits.map((hit) => byId.get(hit.objectId)?.meta?.rank),
    [10n, true, 'z'],
  );
});
