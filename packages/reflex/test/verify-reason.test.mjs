import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  decodeCanonicalCbor,
  digestDomain,
} from '@knolo/core';
import {
  buildReflexImageV1,
  computeReflexBehaviorRootV1,
  verifyReflexImageV1,
} from '../dist/index.js';

function makeBuiltImage() {
  const atom = {
    schema: 'knolo.reflex.atom/v1',
    type: 'procedure',
    key: 'support.step',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { steps: ['Check status.'] },
  };
  const atomMeta = {
    reflex_namespace: 'support',
    reflex_role: 'atom',
    reflex_schema: 'knolo.reflex.atom/v1',
    reflex_type: 'procedure',
  };
  const atomId = digestDomain(
    'object',
    canonicalCbor({
      kind: 'metadata',
      bytes: canonicalCbor(atom),
      meta: atomMeta,
    })
  );
  return buildReflexImageV1({
    namespace: 'support',
    atoms: [atom],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.step.default',
        namespace: 'support',
        atomIds: [atomId],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
}

test('verifyReflexImageV1 reports exact counts, byte sizes, object IDs, and reference fields', () => {
  const built = makeBuiltImage();

  assert.throws(
    () => verifyReflexImageV1(built.image.bytes, null),
    /Invalid Reflex verification limits\. limits must be a plain object\./
  );
  assert.throws(
    () => verifyReflexImageV1(built.image.bytes, { maxObjects: 0 }),
    /Reflex object limit exceeded\. Found \d+ objects \(limit 0\)\./
  );
  assert.throws(
    () => verifyReflexImageV1(built.image.bytes, { maxObjectBytes: 1 }),
    /Reflex object byte limit exceeded\. Object sha256-[0-9a-f]{64} is \d+ bytes \(limit 1\)\./
  );
  assert.throws(
    () => verifyReflexImageV1(built.image.bytes, { maxAtoms: 0 }),
    /Reflex atom limit exceeded\. Found 1 atoms \(limit 0\)\./
  );
  assert.throws(
    () => verifyReflexImageV1(built.image.bytes, { maxBundles: 0 }),
    /Reflex bundle limit exceeded\. Found 1 bundles \(limit 0\)\./
  );

  // Zero-manifest image reports count
  const emptyImage = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('x'), meta: {} },
    ],
  });
  assert.throws(
    () => verifyReflexImageV1(emptyImage.bytes),
    /Reflex image must contain exactly one manifest\. Found 0 manifests\./
  );

  // Dangling atom reference reports manifest.atomIds[i] and digest
  const missingId = `sha256-${'f'.repeat(64)}`;
  const danglingObjects = built.image.objects.map((object) => {
    if (object.meta.reflex_role !== 'manifest') {
      return { kind: object.kind, bytes: object.bytes, meta: object.meta };
    }
    const manifest = decodeCanonicalCbor(object.bytes);
    const updated = { ...manifest, atomIds: [...manifest.atomIds, missingId] };
    updated.behaviorRoot = computeReflexBehaviorRootV1(updated);
    return {
      kind: object.kind,
      bytes: canonicalCbor(updated),
      meta: object.meta,
    };
  });
  const danglingImage = createKnowledgeImageV5({ objects: danglingObjects });
  assert.throws(
    () => verifyReflexImageV1(danglingImage.bytes),
    new RegExp(
      `Reflex manifest contains a dangling object reference\\. manifest\\.atomIds\\[1\\] \\(${missingId}\\) is not in the image\\.`
    )
  );

  // Undeclared atom object reports its exact digest
  const extraAtom = createKnowledgeImageV5({
    objects: [
      ...built.image.objects.map((o) => ({
        kind: o.kind,
        bytes: o.bytes,
        meta: o.meta,
      })),
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('rogue-atom'),
        meta: { reflex_role: 'atom' },
      },
    ],
  });
  assert.throws(
    () => verifyReflexImageV1(extraAtom.bytes),
    /Reflex image contains an undeclared atom object\. Object sha256-[0-9a-f]{64} is not listed in manifest\.atomIds\./
  );
});
