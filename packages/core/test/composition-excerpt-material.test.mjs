import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createBoundedExcerpt,
  createCompositionRecord,
  verifyCompositionRecord,
} from '../dist/composition/index.js';

const FORGED_ROOT = 'sha256-' + 'ab'.repeat(32);

function parentImage() {
  return createKnowledgeImageV5({
    actor: 'excerpt-material-parent',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha evidence'),
        meta: { source: 'a.txt' },
      },
    ],
  });
}

function excerptRecord(parent, excerptRoot, inclusion = 'included') {
  return createCompositionRecord({
    availability: inclusion === 'included' ? 'material' : 'digest',
    members: [
      {
        alias: 'ex',
        kind: 'excerpt',
        excerptRoot,
        parentStateRoot: parent.stateRoot,
        parentObjectRoot: parent.commit.objectRoot,
        parentCommitDigest: parent.commitDigest,
        inclusion,
      },
    ],
  }).record;
}

test('an included excerpt with a forged root does not verify from parent bytes alone', () => {
  const parent = parentImage();
  const record = excerptRecord(parent, FORGED_ROOT);

  const result = verifyCompositionRecord(record, {
    requireMaterial: true,
    members: { ex: { bytes: parent.bytes } },
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'COMPOSITION_MEMBER_MISSING');
  assert.equal(result.path, 'ex');
});

test('a declared excerptRoot without the excerpt record does not verify', () => {
  const parent = parentImage();
  const record = excerptRecord(parent, FORGED_ROOT);

  const withParent = verifyCompositionRecord(record, {
    requireMaterial: true,
    members: { ex: { excerptRoot: FORGED_ROOT, parentBytes: parent.bytes } },
  });
  assert.equal(withParent.ok, false);
  assert.equal(withParent.code, 'COMPOSITION_MEMBER_MISSING');

  const digestBound = excerptRecord(parent, FORGED_ROOT, 'digest-bound');
  const rootOnly = verifyCompositionRecord(digestBound, {
    members: { ex: { excerptRoot: FORGED_ROOT } },
  });
  assert.equal(rootOnly.ok, false);
  assert.equal(rootOnly.code, 'COMPOSITION_MEMBER_MISSING');
});

test('the excerpt record and its parent still verify an included excerpt', () => {
  const parent = parentImage();
  const created = createBoundedExcerpt({
    image: parent.bytes,
    objectIds: [parent.objects[0].id],
  });
  const record = excerptRecord(parent, created.excerptRoot);

  const verified = verifyCompositionRecord(record, {
    requireMaterial: true,
    members: { ex: { excerpt: created.excerpt, parentBytes: parent.bytes } },
  });
  assert.equal(verified.ok, true);
  assert.deepEqual(verified.members, [{ alias: 'ex', status: 'material' }]);

  const forged = verifyCompositionRecord(excerptRecord(parent, FORGED_ROOT), {
    requireMaterial: true,
    members: { ex: { excerpt: created.excerpt, parentBytes: parent.bytes } },
  });
  assert.equal(forged.ok, false);
  assert.equal(forged.code, 'EXCERPT_INCLUSION_MISMATCH');
});

test('a digest-bound excerpt without material stays digest-bound', () => {
  const parent = parentImage();
  const record = excerptRecord(parent, FORGED_ROOT, 'digest-bound');
  const result = verifyCompositionRecord(record);
  assert.equal(result.ok, true);
  assert.deepEqual(result.members, [{ alias: 'ex', status: 'digest-bound' }]);
});
