import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  inspectKnowledgeRuntimeV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';

const imageOf = (...texts) =>
  createKnowledgeImageV5({
    objects: texts.map((text) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: {},
    })),
  });
const QUERY = 'FROM chunk SEARCH "refund" LIMIT 5';
const before = imageOf('refund within 30 days');
const index = createKnowledgeQueryIndexV5(before);

const checksOf = (image, value) => ({
  query: () => queryKnowledgeImageV5(image, QUERY, value),
  verify: () => verifyKnowledgeQueryIndexV5(image, value),
  health: () => inspectKnowledgeRuntimeV5({ image, queryIndex: value }),
});

test('an index of an older image is named together with the two images', () => {
  const after = imageOf('refund within 30 days', 'refund by card only');
  const message =
    `Malformed V5 query index. It was built for the image ${before.stateRoot}, ` +
    `and this image is ${after.stateRoot}. Build it again with createKnowledgeQueryIndexV5().`;
  for (const [name, check] of Object.entries(checksOf(after, index))) {
    assert.throws(check, { message }, name);
  }
  const rebuilt = createKnowledgeQueryIndexV5(after);
  assert.equal(queryKnowledgeImageV5(after, QUERY, rebuilt).hits.length, 2);
});

test('something else in place of an index says where an index comes from', () => {
  const message =
    'Malformed V5 query index. It must come from createKnowledgeQueryIndexV5() or deserializeKnowledgeQueryIndexV1().';
  const { query, verify } = checksOf(before, { limit: 3 });
  assert.throws(query, { message });
  assert.throws(verify, { message });
  // The bytes of an index file that were not read with deserialize…().
  const bytes = serializeKnowledgeQueryIndexV1(index);
  assert.throws(checksOf(before, bytes).query, { message });
  assert.throws(
    () => serializeKnowledgeQueryIndexV1({ ...index, version: 2 }),
    {
      message,
    }
  );
  // A broken field of an index for this image is not blamed on the image.
  assert.throws(checksOf(before, { ...index, indexRoot: 'x' }).verify, {
    message,
  });
});
