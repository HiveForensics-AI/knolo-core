import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createCompositionRecord,
  verifyCompositionRecord,
} from '../dist/composition/index.js';

const encoder = new TextEncoder();

function makeImage(text) {
  return createKnowledgeImageV5({
    actor: 'test',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(text),
        meta: { path: 'notes.md' },
      },
    ],
  });
}

test('verifyCompositionRecord resolves options.nested for material compositions and requireMaterial', () => {
  const leafImage = makeImage('nested material leaf fact');
  const child = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'doc', kind: 'v5-image', bytes: leafImage.bytes }],
  });
  const parentMaterial = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'inner', kind: 'composition', record: child.record }],
  });
  const parentDigest = createCompositionRecord({
    availability: 'digest',
    members: [{ alias: 'inner', kind: 'composition', record: child.record }],
  });

  const nested = {
    [child.compositionRoot]: {
      record: child.record,
      members: { doc: { bytes: leafImage.bytes } },
    },
  };

  const materialResult = verifyCompositionRecord(parentMaterial.record, {
    nested,
  });
  assert.equal(materialResult.ok, true);
  assert.equal(materialResult.availability, 'material');
  assert.deepEqual(materialResult.members, [
    { alias: 'inner', status: 'material' },
  ]);

  const requiredResult = verifyCompositionRecord(parentDigest.record, {
    requireMaterial: true,
    nested,
  });
  assert.equal(requiredResult.ok, true);
  assert.equal(requiredResult.availability, 'digest');
  assert.deepEqual(requiredResult.members, [
    { alias: 'inner', status: 'material' },
  ]);
});

test('verifyCompositionRecord resolves multi-level options.nested for material compositions', () => {
  const leafImage = makeImage('deep nested material fact');
  const leaf = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'doc', kind: 'v5-image', bytes: leafImage.bytes }],
  });
  const middle = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'leaf', kind: 'composition', record: leaf.record }],
  });
  const outer = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'mid', kind: 'composition', record: middle.record }],
  });

  const result = verifyCompositionRecord(outer.record, {
    nested: {
      [middle.compositionRoot]: { record: middle.record },
      [leaf.compositionRoot]: {
        record: leaf.record,
        members: { doc: { bytes: leafImage.bytes } },
      },
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.members, [{ alias: 'mid', status: 'material' }]);
});

test('verifyCompositionRecord still fails closed when options.nested is absent, undefined, incomplete, or mismatched', () => {
  const leafImage = makeImage('leaf fact');
  const otherImage = makeImage('different leaf fact');
  const child = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'doc', kind: 'v5-image', bytes: leafImage.bytes }],
  });
  const wrongChild = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'doc', kind: 'v5-image', bytes: otherImage.bytes }],
  });
  const parentMaterial = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'inner', kind: 'composition', record: child.record }],
  });

  // Missing entry in nested
  const missingEntry = verifyCompositionRecord(parentMaterial.record, {
    nested: {},
  });
  assert.equal(missingEntry.ok, false);
  assert.equal(missingEntry.code, 'COMPOSITION_MEMBER_MISSING');
  assert.equal(missingEntry.path, 'inner');

  // Explicit undefined entry in nested
  const undefinedEntry = verifyCompositionRecord(parentMaterial.record, {
    nested: { [child.compositionRoot]: undefined },
  });
  assert.equal(undefinedEntry.ok, false);
  assert.equal(undefinedEntry.code, 'COMPOSITION_MEMBER_MISSING');
  assert.equal(undefinedEntry.path, 'inner');

  // Nested child missing its own required leaf member
  const missingGrandchild = verifyCompositionRecord(parentMaterial.record, {
    nested: { [child.compositionRoot]: { record: child.record } },
  });
  assert.equal(missingGrandchild.ok, false);
  assert.equal(missingGrandchild.code, 'COMPOSITION_MEMBER_MISSING');
  assert.equal(missingGrandchild.path, 'doc');

  // Nested entry points to wrong child record
  const mismatched = verifyCompositionRecord(parentMaterial.record, {
    nested: {
      [child.compositionRoot]: {
        record: wrongChild.record,
        members: { doc: { bytes: otherImage.bytes } },
      },
    },
  });
  assert.equal(mismatched.ok, false);
  assert.equal(mismatched.code, 'COMPOSITION_DIGEST_MISMATCH');
});
