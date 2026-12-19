import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoLoRetriever } from '../src/index.js';

test('KnoLoRetriever handles multiline/control-char V5 queries via structured plan and rejects non-string queries', async () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha\nbeta\t"gamma" \\ delta'),
        meta: {},
      },
    ],
  });
  const retriever = new KnoLoRetriever({ image, topK: 5 });

  // Multiline, tab, quote, and backslash queries work without EQL string lex errors.
  const docs = await retriever.getRelevantDocuments('alpha\nbeta');
  assert.equal(docs.length, 1);
  assert.equal(docs[0].pageContent, 'alpha\nbeta\t"gamma" \\ delta');

  // Quotes and backslashes also work without EQL escaping errors.
  const quoted = await retriever.getRelevantDocuments('"gamma" \\ delta');
  assert.equal(quoted.length, 1);

  // Non-string queries fail closed with a clear TypeError.
  for (const bad of [null, undefined, 123, {}]) {
    await assert.rejects(
      () => retriever.getRelevantDocuments(bad),
      /query must be a string/i
    );
  }
});
