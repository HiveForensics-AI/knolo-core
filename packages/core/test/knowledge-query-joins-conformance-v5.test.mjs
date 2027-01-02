import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  mountKnowledgeImageV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

const directory = new URL('../../../conformance/v5/', import.meta.url);
const fixture = JSON.parse(
  readFileSync(
    new URL('query-joins-ordering-v1.fixture.json', directory),
    'utf8'
  )
);

test('V5 EQL joins and ordering match the shared roots', () => {
  const base64 = readFileSync(new URL(fixture.image, directory), 'utf8');
  const image = mountKnowledgeImageV5(Buffer.from(base64, 'base64'));
  assert.equal(image.stateRoot, fixture.stateRoot);
  assert.equal(fixture.queries.length, 7);
  for (const expected of fixture.queries) {
    const { expression } = expected;
    const result = queryKnowledgeImageV5(image, expression);
    assert.equal(result.planRoot, expected.planRoot, expression);
    assert.equal(result.resultRoot, expected.resultRoot, expression);
    assert.deepEqual(
      result.hits.map((hit) => hit.objectId),
      expected.objectIds,
      expression
    );
    if (expected.joinedObjectIds)
      assert.deepEqual(
        result.hits.map((hit) => hit.joinedObjectIds),
        expected.joinedObjectIds,
        expression
      );
    verifyKnowledgeQueryResultV5(image, result);
  }
});
