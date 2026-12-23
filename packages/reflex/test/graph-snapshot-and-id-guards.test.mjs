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

test('validateReflexLogicalGraphV1 rejects duplicate, sparse, non-string, and inherited manifest ID arrays', () => {
  const { manifest, objects } = makeValidGraph();

  // Duplicate sourceIds
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        {
          ...manifest,
          sourceIds: [manifest.sourceIds[0], manifest.sourceIds[0]],
        },
        objects
      ),
    /Duplicate Reflex source ID:/
  );

  // Duplicate atomIds
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { ...manifest, atomIds: [manifest.atomIds[0], manifest.atomIds[0]] },
        objects
      ),
    /Duplicate Reflex atom ID:/
  );

  // Duplicate bundleIds
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        {
          ...manifest,
          bundleIds: [manifest.bundleIds[0], manifest.bundleIds[0]],
        },
        objects
      ),
    /Duplicate Reflex bundle ID:/
  );

  // Sparse sourceIds
  const sparseSources = new Array(2);
  sparseSources[0] = manifest.sourceIds[0];
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { ...manifest, sourceIds: sparseSources },
        objects
      ),
    /Reflex manifest/
  );

  // Non-string sourceId
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { ...manifest, sourceIds: [manifest.sourceIds[0], 123] },
        objects
      ),
    /Reflex manifest/
  );

  // Inherited manifest arrays must be rejected
  const inheritedManifest = Object.create(manifest);
  assert.throws(
    () => validateReflexLogicalGraphV1(inheritedManifest, objects),
    /Reflex manifest/
  );
});

test('validateReflexLogicalGraphV1 reads object.id, object.meta, and manifest ID arrays once (TOCTOU getter defense)', () => {
  const { manifest, objects } = makeValidGraph();

  let atomIdsReads = 0;
  const getterManifest = {
    ...manifest,
    get atomIds() {
      atomIdsReads += 1;
      return atomIdsReads === 1 ? manifest.atomIds : [];
    },
  };
  assert.doesNotThrow(() =>
    validateReflexLogicalGraphV1(getterManifest, objects)
  );
  assert.equal(atomIdsReads, 1);

  const atomObj = objects.find((obj) => obj.id === manifest.atomIds[0]);
  let idReads = 0;
  let metaReads = 0;
  const evilAtomObj = {
    get id() {
      idReads += 1;
      return idReads === 1 ? atomObj.id : 'spoofed-id';
    },
    kind: atomObj.kind,
    bytes: atomObj.bytes,
    get meta() {
      metaReads += 1;
      return metaReads === 1
        ? atomObj.meta
        : { ...atomObj.meta, reflex_namespace: 'evil-ns' };
    },
  };
  const patchedObjects = objects.map((obj) =>
    obj.id === atomObj.id ? evilAtomObj : obj
  );
  assert.doesNotThrow(() =>
    validateReflexLogicalGraphV1(manifest, patchedObjects)
  );
  assert.equal(idReads, 1);
  assert.equal(metaReads, 1);
});

test('validateReflexLogicalGraphV1 rejects non-Uint8Array or detached object.bytes on decoded objects', () => {
  const { manifest, objects } = makeValidGraph();
  const atomObj = objects.find((obj) => obj.id === manifest.atomIds[0]);

  const badBytesObjects = objects.map((obj) =>
    obj.id === atomObj.id
      ? {
          ...obj,
          bytes: new DataView(
            obj.bytes.buffer,
            obj.bytes.byteOffset,
            obj.bytes.byteLength
          ),
        }
      : obj
  );
  assert.throws(
    () => validateReflexLogicalGraphV1(manifest, badBytesObjects),
    /bytes must be a Uint8Array/
  );

  if (typeof ArrayBuffer.prototype.transfer === 'function') {
    const ab = new ArrayBuffer(atomObj.bytes.byteLength);
    const copy = new Uint8Array(ab);
    copy.set(atomObj.bytes);
    ab.transfer();
    const detachedObjects = objects.map((obj) =>
      obj.id === atomObj.id ? { ...obj, bytes: copy } : obj
    );
    assert.throws(
      () => validateReflexLogicalGraphV1(manifest, detachedObjects),
      /bytes must be a Uint8Array/
    );
  }
});
