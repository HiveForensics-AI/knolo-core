import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeCanonicalCbor, openKnowledgeImageV5 } from '@knolo/core';
import { buildReflexImageV1, REFLEX_SCHEMA_VERSIONS } from '../dist/index.js';
import { validateReflexLogicalGraphV1 } from '../dist/graph.js';

function makeValidGraph() {
  const built = buildReflexImageV1({
    namespace: 'support',
    sources: [{ bytes: new TextEncoder().encode('source doc') }],
    atoms: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.atom,
        type: 'rule',
        key: 'support.rule',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { text: 'Be helpful.' },
      },
    ],
    bundles: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.bundle,
        key: 'support.default',
        namespace: 'support',
        requiredAtomKeys: ['support.rule'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  const image = openKnowledgeImageV5(built.image.bytes).materialize();
  const manifestObj = image.objects.find(
    (obj) => obj.meta.reflex_role === 'manifest'
  );
  const manifest = decodeCanonicalCbor(manifestObj.bytes);
  return { manifest, objects: image.objects };
}

test('validateReflexLogicalGraphV1 rejects duplicate object IDs instead of overwriting', () => {
  const { manifest, objects } = makeValidGraph();
  const atomObj = objects.find((obj) => obj.id === manifest.atomIds[0]);
  const bogusDuplicate = {
    ...atomObj,
    kind: 'chunk',
    meta: { reflex_role: 'other' },
  };
  assert.throws(
    () => validateReflexLogicalGraphV1(manifest, [bogusDuplicate, ...objects]),
    /Duplicate Reflex object ID/
  );
});

test('validateReflexLogicalGraphV1 rejects inherited metadata fields and non-object meta', () => {
  const { manifest, objects } = makeValidGraph();
  const inheritedAtomObjects = objects.map((obj) =>
    obj.id === manifest.atomIds[0]
      ? { ...obj, meta: Object.create(obj.meta) }
      : obj
  );
  assert.throws(
    () => validateReflexLogicalGraphV1(manifest, inheritedAtomObjects),
    /Reflex object role is invalid/
  );

  const inheritedNamespaceObjects = objects.map((obj) =>
    obj.id === manifest.atomIds[0]
      ? {
          ...obj,
          meta: Object.assign(
            Object.create({ reflex_namespace: obj.meta.reflex_namespace }),
            { reflex_role: obj.meta.reflex_role }
          ),
        }
      : obj
  );
  assert.throws(
    () => validateReflexLogicalGraphV1(manifest, inheritedNamespaceObjects),
    /namespace metadata mismatch/
  );

  const inheritedProjectionAtomObjects = objects.map((obj) =>
    obj.id === manifest.projectionIds[0]
      ? {
          ...obj,
          meta: Object.assign(
            Object.create({
              reflex_atom: obj.meta.reflex_atom,
              reflex_namespace: obj.meta.reflex_namespace,
            }),
            { reflex_role: obj.meta.reflex_role }
          ),
        }
      : obj
  );
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(manifest, inheritedProjectionAtomObjects),
    /unknown atom/
  );

  const nullMetaObjects = objects.map((obj) =>
    obj.id === manifest.atomIds[0] ? { ...obj, meta: null } : obj
  );
  assert.throws(
    () => validateReflexLogicalGraphV1(manifest, nullMetaObjects),
    /Reflex object role is invalid/
  );
});

test('validateReflexLogicalGraphV1 still accepts valid own-property graphs', () => {
  const { manifest, objects } = makeValidGraph();
  assert.doesNotThrow(() => validateReflexLogicalGraphV1(manifest, objects));
});
