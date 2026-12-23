import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeCapsuleV1,
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
  verifyKnowledgeCapsuleV1,
} from '../dist/index.js';

test('knowledge capsule v1 rejects reparented exotic built-ins', () => {
  const created = createKnowledgeImageV5({
    actor: 'capsule-exotic-test',
    sequence: 1,
    objects: [
      { kind: 'chunk', bytes: Buffer.from('capsule body'), meta: { source: 'c.txt' } },
    ],
  });
  const mounted = mountKnowledgeImageV5(created.bytes);
  const objectIds = mounted.objects.map((o) => o.id);

  const capsule = createKnowledgeCapsuleV1({ image: mounted, objectIds });
  verifyKnowledgeCapsuleV1(capsule, mounted.stateRoot);

  const reparentedCapsule = Object.assign(new Date(), capsule);
  Object.setPrototypeOf(reparentedCapsule, Object.prototype);
  assert.throws(() => verifyKnowledgeCapsuleV1(reparentedCapsule, mounted.stateRoot));

  const reparentedCommit = Object.assign(new Map(), capsule.commit);
  Object.setPrototypeOf(reparentedCommit, null);
  assert.throws(() =>
    verifyKnowledgeCapsuleV1({ ...capsule, commit: reparentedCommit }, mounted.stateRoot)
  );
});
