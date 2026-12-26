import assert from 'node:assert/strict';
import test from 'node:test';
import {
  candidateObjectIdsForKnowledgeQueryIndexV1,
  createKnowledgeQueryIndexV5,
  queryIndexFromKnowledgeImageV5,
  verifyKnowledgeQueryIndexV5,
} from '../dist/knowledge_query_index_logic.js';

const ROOT = 'sha256-' + '1'.repeat(64);
const OBJ_ID = 'sha256-' + '2'.repeat(64);

test('createKnowledgeQueryIndexV5, verifyKnowledgeQueryIndexV5, and queryIndexFromKnowledgeImageV5 reject malformed/exotic images', () => {
  const reparentedDate = Object.assign(new Date(), {
    stateRoot: ROOT,
    objects: [],
    segments: [],
    bytes: new Uint8Array(),
  });
  Object.setPrototypeOf(reparentedDate, Object.prototype);

  assert.throws(
    () => createKnowledgeQueryIndexV5(reparentedDate),
    /Malformed V5 knowledge image/
  );
  assert.throws(
    () => verifyKnowledgeQueryIndexV5(null, {}),
    /Malformed V5 knowledge image/
  );
  assert.throws(
    () => queryIndexFromKnowledgeImageV5(reparentedDate),
    /Malformed V5 knowledge image/
  );

  const sparseObjects = new Array(1);
  assert.throws(
    () =>
      createKnowledgeQueryIndexV5({
        stateRoot: ROOT,
        objects: sparseObjects,
      }),
    /Malformed V5 knowledge image objects/
  );
});

test('filterPostings matches -0 and 0 consistently', () => {
  const index = createKnowledgeQueryIndexV5({
    stateRoot: ROOT,
    objects: [
      {
        id: OBJ_ID,
        kind: 'chunk',
        meta: { rank: 0 },
      },
    ],
  });
  const hits = candidateObjectIdsForKnowledgeQueryIndexV1(index, {
    kind: 'chunk',
    filters: [{ field: 'meta.rank', value: -0 }],
  });
  assert.deepEqual([...hits], [OBJ_ID]);
});
