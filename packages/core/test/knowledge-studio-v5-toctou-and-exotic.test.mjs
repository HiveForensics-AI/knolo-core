import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  inspectKnowledgeStudioManagementV5,
  verifyKnowledgeStudioManagementV5,
} from '../dist/index.js';

test('knowledge_studio_v5 snapshots input once and rejects prototype-stripped exotic snapshots', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('studio snapshot test'),
        meta: {},
      },
    ],
  });

  // 1. Input getter TOCTOU: queryIndex must be read once (not twice: diagnostics + capabilities)
  let reads = 0;
  const input = { image };
  Object.defineProperty(input, 'queryIndex', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? undefined : { forged: true };
    },
  });
  const snap = inspectKnowledgeStudioManagementV5(input);
  assert.equal(reads, 1);
  assert.equal(snap.capabilities.inspectQueryIndex, false);
  verifyKnowledgeStudioManagementV5({ image }, snap);

  // 2. Prototype-stripped exotic object as snapshot must be rejected
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  Object.assign(strippedDate, snap);
  assert.throws(
    () => verifyKnowledgeStudioManagementV5({ image }, strippedDate),
    /Malformed V5 Studio management snapshot/i
  );

  // 3. Inherited fields on input do not flip capabilities
  const inheritedInput = Object.assign(
    Object.create({ queryIndex: { fake: true } }),
    { image }
  );
  assert.throws(
    () => inspectKnowledgeStudioManagementV5(inheritedInput),
    /Malformed V5 Studio management input/i
  );
});
