import assert from 'node:assert/strict';
import test from 'node:test';
import {
  candidateObjectIdsForKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
} from '../dist/index.js';

const OBJ_ID = `sha256-${'1'.repeat(64)}`;
const STATE_ROOT = `sha256-${'2'.repeat(64)}`;
const INDEX_ROOT = `sha256-${'3'.repeat(64)}`;

test('candidateObjectIdsForKnowledgeQueryIndexV1 ignores Object.prototype keys in kindPostings and fieldPostings', () => {
  const index = {
    version: 1,
    stateRoot: STATE_ROOT,
    objectIds: [OBJ_ID],
    kindPostings: { chunk: [OBJ_ID] },
    fieldPostings: {},
    indexRoot: INDEX_ROOT,
  };

  for (const protoKind of ['toString', 'constructor', '__proto__', 'valueOf']) {
    const candidates = candidateObjectIdsForKnowledgeQueryIndexV1(index, {
      version: 1,
      source: 'knowledge-image-v5',
      kind: protoKind,
      filters: [],
      search: null,
      limit: 5,
    });
    assert.equal(candidates.size, 0, protoKind);
  }
});

test('serializeKnowledgeQueryIndexV1 rejects non-array postings and sparse objectIds', () => {
  assert.throws(
    () =>
      serializeKnowledgeQueryIndexV1({
        version: 1,
        stateRoot: STATE_ROOT,
        objectIds: [OBJ_ID],
        kindPostings: { chunk: 'not-an-array' },
        fieldPostings: {},
        indexRoot: INDEX_ROOT,
      }),
    /malformed/
  );

  const sparseIds = new Array(2);
  sparseIds[0] = OBJ_ID;
  assert.throws(
    () =>
      serializeKnowledgeQueryIndexV1({
        version: 1,
        stateRoot: STATE_ROOT,
        objectIds: sparseIds,
        kindPostings: {},
        fieldPostings: {},
        indexRoot: INDEX_ROOT,
      }),
    /not strictly sorted/
  );
});
