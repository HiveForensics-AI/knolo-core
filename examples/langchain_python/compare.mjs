// Optional cross-runtime check. Pipe the Python smoke's JSON into this file.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mountKnowledgeImageV5, queryKnowledgeImageV5 } from '@knolo/core';

const bytes = readFileSync(new URL('../glama/demo.v5', import.meta.url));
const image = mountKnowledgeImageV5(bytes);
const byId = new Map(image.objects.map((object) => [object.id, object]));
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const actual = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));

const queries = ['annual enterprise', 'Knolo', 'no_such_topic'];
assert.deepEqual(Object.keys(actual), queries);
for (const query of queries) {
  const result = queryKnowledgeImageV5(
    image,
    'FROM chunk SEARCH "' + query + '" LIMIT 5'
  );
  const expected = result.hits.map(({ objectId, kind }) => ({
    objectId,
    source: byId.get(objectId).meta.source,
    kind,
    byteSha256,
    stateRoot: result.stateRoot,
    planRoot: result.planRoot,
    resultRoot: result.resultRoot,
  }));
  assert.deepEqual(actual[query], expected, query);
}
console.log('LangChain Python and @knolo/core agree on all three queries.');
