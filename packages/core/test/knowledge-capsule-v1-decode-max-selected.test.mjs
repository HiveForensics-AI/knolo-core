import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalCbor } from '../dist/cbor.js';
import { createKnowledgeImageV5 } from '../dist/knowledge_image_v5.js';
import {
  createKnowledgeCapsuleV1,
  decodeKnowledgeCapsuleV1,
  encodeKnowledgeCapsuleV1,
} from '../dist/knowledge_capsule_v1.js';

function buildWireCapsuleWithObjectCount(count) {
  const image = createKnowledgeImageV5({
    actor: 'test:capsule',
    objects: Array.from({ length: count }, (_, i) => ({
      kind: 'chunk',
      contentType: 'text/plain',
      body: `fact-${i}`,
      meta: { idx: i },
    })),
  });
  const objects = image.objects.map((o) => ({
    id: o.id,
    kind: o.kind,
    bytes: o.bytes,
    meta: o.meta,
  }));
  return {
    image,
    wire: canonicalCbor({
      version: 1,
      kind: 'exchange-capsule',
      stateRoot: image.stateRoot,
      commit: image.commit,
      objectIds: image.objects.map((o) => o.id),
      objects,
    }),
  };
}

test('decodeKnowledgeCapsuleV1 rejects wire capsules with more than 64 objects', () => {
  const { wire } = buildWireCapsuleWithObjectCount(65);
  assert.throws(
    () => decodeKnowledgeCapsuleV1(wire),
    /V5 exchange capsule selects at most 64 objects\./
  );
});

test('decodeKnowledgeCapsuleV1 still accepts valid wire capsules at the 64-object limit', () => {
  const image = createKnowledgeImageV5({
    actor: 'test:capsule',
    objects: Array.from({ length: 64 }, (_, i) => ({
      kind: 'chunk',
      contentType: 'text/plain',
      body: `fact-${i}`,
      meta: { idx: i },
    })),
  });
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: image.objects.map((o) => o.id),
  });
  const wire = encodeKnowledgeCapsuleV1(capsule);
  const decoded = decodeKnowledgeCapsuleV1(wire);
  assert.equal(decoded.objects.length, 64);
  assert.equal(decoded.stateRoot, image.stateRoot);
});
