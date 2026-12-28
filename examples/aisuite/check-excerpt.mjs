// The search receipt covers the original object. This separate, in-memory
// check uses the same V5 matcher on just the bytes returned to the agent.
import { readFileSync } from 'node:fs';
import { createKnowledgeImageV5, queryKnowledgeImageV5 } from '@knolo/core';

const { query, recordedQuery, textQuery, content } = JSON.parse(
  readFileSync(0, 'utf8')
);
// Match @knolo/tools normalizeQuery, including U+FEFF and JS whitespace.
const normalized = query.normalize('NFKC').trim().replace(/\s+/gu, ' ');
if (!normalized || normalized !== recordedQuery) {
  throw new Error('Query differs from receipt');
}
if (textQuery?.mode !== 'all' || !textQuery.terms?.length) {
  throw new Error('Expected a nonempty all-term query');
}
const excerpt = createKnowledgeImageV5({
  objects: [
    { kind: 'chunk', bytes: new TextEncoder().encode(content), meta: {} },
  ],
});
const result = queryKnowledgeImageV5(excerpt, {
  version: 1,
  source: 'knowledge-image-v5',
  kind: 'chunk',
  filters: [],
  search: null,
  textQuery,
  limit: 1,
});
console.log(JSON.stringify(result.hits.length === 1));
