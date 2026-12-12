import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  decodeCanonicalCbor,
  digestDomain,
} from '@knolo/core';
import {
  REFLEX_SCHEMA_VERSIONS,
  buildReflexImageV1,
  computeReflexBehaviorRootV1,
  openReflexSessionV1,
  selectReflexContextV1,
  validateReflexLogicalGraphV1,
  verifyReflexImageV1,
} from '../dist/index.js';

test('verifies Reflex manifest references and projections', () => {
  const result = buildReflexImageV1({
    namespace: 'support',
    atoms: [],
    bundles: [],
  });
  const verification = verifyReflexImageV1(result.image.bytes);
  assert.equal(verification.valid, true);
  assert.equal(verification.objects, 1);
  assert.equal(verification.atoms, 0);
});

test('enforces Reflex object limits', () => {
  const result = buildReflexImageV1({
    namespace: 'support',
    atoms: [],
    bundles: [],
  });
  assert.throws(() =>
    verifyReflexImageV1(result.image.bytes, { maxObjects: 0 })
  );
});

test('rejects an image whose manifest behavior root was changed', () => {
  const result = buildReflexImageV1({
    namespace: 'support',
    atoms: [],
    bundles: [],
  });
  const objects = result.image.objects.map((object) => {
    if (object.meta.reflex_role !== 'manifest') return object;
    const manifest = decodeCanonicalCbor(object.bytes);
    const { id: _oldId, ...withoutId } = object;
    return {
      ...withoutId,
      bytes: canonicalCbor({
        ...manifest,
        behaviorRoot: 'sha256-' + '0'.repeat(64),
      }),
    };
  });
  const tampered = createKnowledgeImageV5({
    actor: 'test-tamper',
    objects,
  });
  assert.throws(
    () => verifyReflexImageV1(tampered.bytes),
    /behavior root mismatch/
  );
});

function objectDigest(kind, bytes, meta) {
  return digestDomain('object', canonicalCbor({ kind, bytes, meta }));
}

function makeAtomObject(atom, metaOverrides = {}) {
  const bytes = canonicalCbor(atom);
  const meta = {
    reflex_namespace: atom.scope.namespace,
    reflex_role: 'atom',
    reflex_schema: REFLEX_SCHEMA_VERSIONS.atom,
    reflex_type: atom.type,
    ...metaOverrides,
  };
  return {
    kind: 'metadata',
    bytes,
    meta,
    id: objectDigest('metadata', bytes, meta),
  };
}

function makeBundleObject(bundle, metaOverrides = {}) {
  const bytes = canonicalCbor(bundle);
  const meta = {
    reflex_namespace: bundle.namespace,
    reflex_role: 'bundle',
    reflex_schema: REFLEX_SCHEMA_VERSIONS.bundle,
    ...metaOverrides,
  };
  return {
    kind: 'metadata',
    bytes,
    meta,
    id: objectDigest('metadata', bytes, meta),
  };
}

function makeProjectionObject(atomId, namespace, bytes, metaOverrides = {}) {
  const meta = {
    reflex_atom: atomId,
    reflex_namespace: namespace,
    reflex_role: 'projection',
    ...metaOverrides,
  };
  return {
    kind: 'chunk',
    bytes,
    meta,
    id: objectDigest('chunk', bytes, meta),
  };
}

function makeSourceObject(namespace, text, metaOverrides = {}) {
  const bytes = new TextEncoder().encode(text);
  const meta = {
    reflex_namespace: namespace,
    reflex_role: 'evidence',
    ...metaOverrides,
  };
  return {
    kind: 'source',
    bytes,
    meta,
    id: objectDigest('source', bytes, meta),
  };
}

function packCraftedReflexImage({
  namespace = 'support',
  atoms = [],
  bundles = [],
  projections = [],
  sources = [],
  extraObjects = [],
  profileIds = [],
  evaluationIds = [],
  manifestKind = 'metadata',
  manifestMetaOverrides = {},
}) {
  const manifest = {
    schema: REFLEX_SCHEMA_VERSIONS.manifest,
    atomIds: atoms.map((entry) => entry.id),
    bundleIds: bundles.map((entry) => entry.id),
    projectionIds: projections.map((entry) => entry.id),
    sourceIds: sources.map((entry) => entry.id),
    profileIds,
    evaluationIds,
    behaviorRoot: '',
  };
  manifest.behaviorRoot = computeReflexBehaviorRootV1(manifest);
  const manifestObject = {
    kind: manifestKind,
    bytes: canonicalCbor(manifest),
    meta: {
      reflex_namespace: namespace,
      reflex_role: 'manifest',
      reflex_schema: REFLEX_SCHEMA_VERSIONS.manifest,
      ...manifestMetaOverrides,
    },
  };
  const allObjects = [
    ...sources,
    ...atoms,
    ...bundles,
    ...projections,
    ...extraObjects,
    manifestObject,
  ].map(({ kind, bytes, meta }) => ({ kind, bytes, meta }));
  return {
    manifest,
    image: createKnowledgeImageV5({
      actor: 'test-crafted',
      objects: allObjects,
    }),
  };
}

test('rejects duplicate logical atom keys that shadow conflicts or dependency cycles', async () => {
  const safeAtom = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'intent',
    key: 'support.safe-recovery',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: ['support.unsafe-recovery'],
    sourceIds: [],
    body: { phrase: 'recovery' },
  });
  const unsafeAtom = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'rule',
    key: 'support.unsafe-recovery',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { mustNot: ['skip verification'] },
  });
  // Distinct content-addressed atom sharing the same logical key shadows unsafeAtom in idByKey.
  const decoyAtom = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'rule',
    key: 'support.unsafe-recovery',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { decoy: true },
  });
  const bundle = makeBundleObject({
    schema: REFLEX_SCHEMA_VERSIONS.bundle,
    key: 'support.conflicting.default',
    namespace: 'support',
    requiredAtomIds: [safeAtom.id, unsafeAtom.id],
    triggerAtomIds: [safeAtom.id],
    outputSchema: { type: 'object' },
    renderer: 'reflex-renderer-v1',
  });
  const projection = makeProjectionObject(
    safeAtom.id,
    'support',
    new TextEncoder().encode('recovery')
  );
  const { image: conflictShadowImage } = packCraftedReflexImage({
    atoms: [safeAtom, unsafeAtom, decoyAtom],
    bundles: [bundle],
    projections: [projection],
  });

  assert.throws(
    () => verifyReflexImageV1(conflictShadowImage.bytes),
    /Duplicate Reflex atom key: support\.unsafe-recovery/
  );
  await assert.rejects(
    () =>
      openReflexSessionV1(conflictShadowImage.bytes, {
        namespace: 'support',
      }),
    /Duplicate Reflex atom key: support\.unsafe-recovery/
  );

  // Duplicate logical key must also fail closed when used to shadow a dependency cycle.
  const cycleA = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'rule',
    key: 'support.cycle-a',
    scope: { namespace: 'support' },
    requires: ['support.cycle-b'],
    conflicts: [],
    sourceIds: [],
    body: { step: 'a' },
  });
  const cycleB = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'rule',
    key: 'support.cycle-b',
    scope: { namespace: 'support' },
    requires: ['support.cycle-a'],
    conflicts: [],
    sourceIds: [],
    body: { step: 'b' },
  });
  const cycleDecoy = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'rule',
    key: 'support.cycle-a',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { decoy: true },
  });
  const { image: cycleShadowImage } = packCraftedReflexImage({
    atoms: [cycleA, cycleB, cycleDecoy],
  });
  assert.throws(
    () => verifyReflexImageV1(cycleShadowImage.bytes),
    /Duplicate Reflex atom key: support\.cycle-a/
  );
  // Keep selectReflexContextV1 reference active to confirm normal non-duplicate conflict still fails closed.
  const clean = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.atom,
        type: 'intent',
        key: 'support.safe-recovery',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: ['support.unsafe-recovery'],
        sourceIds: [],
        body: { phrase: 'recovery' },
      },
      {
        schema: REFLEX_SCHEMA_VERSIONS.atom,
        type: 'rule',
        key: 'support.unsafe-recovery',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { mustNot: ['skip verification'] },
      },
    ],
    bundles: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.bundle,
        key: 'support.conflicting.default',
        namespace: 'support',
        requiredAtomKeys: ['support.safe-recovery', 'support.unsafe-recovery'],
        triggerAtomKeys: ['support.safe-recovery'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  const session = await openReflexSessionV1(clean.image.bytes, {
    namespace: 'support',
  });
  assert.equal(
    selectReflexContextV1(session, 'recovery').disposition,
    'conflict_detected'
  );
});

test('rejects duplicate bundle keys', () => {
  const atom = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'intent',
    key: 'support.intent',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { phrase: 'help' },
  });
  const bundleA = makeBundleObject({
    schema: REFLEX_SCHEMA_VERSIONS.bundle,
    key: 'support.help.default',
    namespace: 'support',
    requiredAtomIds: [atom.id],
    triggerAtomIds: [atom.id],
    outputSchema: { type: 'object' },
    renderer: 'reflex-renderer-v1',
  });
  const bundleB = makeBundleObject({
    schema: REFLEX_SCHEMA_VERSIONS.bundle,
    key: 'support.help.default',
    namespace: 'support',
    requiredAtomIds: [atom.id],
    triggerAtomIds: [atom.id],
    triggerMode: 'any',
    outputSchema: { type: 'object' },
    renderer: 'reflex-renderer-v1',
  });
  const { image } = packCraftedReflexImage({
    atoms: [atom],
    bundles: [bundleA, bundleB],
  });
  assert.throws(
    () => verifyReflexImageV1(image.bytes),
    /Duplicate Reflex bundle key: support\.help\.default/
  );
});

test('rejects atom sourceIds omitted from manifest.sourceIds or in another namespace', () => {
  const undeclaredSource = makeSourceObject('support', 'undeclared evidence');
  const atomWithUndeclaredSource = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'fact',
    key: 'support.fact',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [undeclaredSource.id],
    body: { statement: 'backed by undeclared source' },
  });
  const { image: omittedSourceImage } = packCraftedReflexImage({
    atoms: [atomWithUndeclaredSource],
    sources: [],
    extraObjects: [undeclaredSource],
  });
  assert.throws(
    () => verifyReflexImageV1(omittedSourceImage.bytes),
    /undeclared/i
  );

  // Direct validateReflexLogicalGraphV1 call must also reject sources omitted from manifest.sourceIds.
  const { manifest: directManifest, image: directImage } =
    packCraftedReflexImage({
      atoms: [atomWithUndeclaredSource],
      sources: [],
      extraObjects: [undeclaredSource],
    });
  assert.throws(
    () => validateReflexLogicalGraphV1(directManifest, directImage.objects),
    /undeclared source/i
  );

  // Cross-namespace source declared in manifest.sourceIds must still fail closed.
  const foreignSource = makeSourceObject('billing', 'billing evidence');
  const atomWithForeignSource = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'fact',
    key: 'support.foreign-fact',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [foreignSource.id],
    body: { statement: 'cross-namespace source' },
  });
  const { image: foreignSourceImage } = packCraftedReflexImage({
    atoms: [atomWithForeignSource],
    sources: [foreignSource],
  });
  assert.throws(
    () => verifyReflexImageV1(foreignSourceImage.bytes),
    /source namespace mismatch/i
  );
});

test('rejects undeclared Reflex objects smuggled outside manifest and overlapping manifest categories', () => {
  const rogueAtom = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'fact',
    key: 'support.smuggled',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { smuggled: true },
  });
  const { image: smuggledAtomImage } = packCraftedReflexImage({
    extraObjects: [rogueAtom],
  });
  assert.throws(
    () => verifyReflexImageV1(smuggledAtomImage.bytes),
    /undeclared atom object/i
  );

  const rogueSource = makeSourceObject('support', 'uncommitted evidence');
  const { image: smuggledSourceImage } = packCraftedReflexImage({
    extraObjects: [rogueSource],
  });
  assert.throws(
    () => verifyReflexImageV1(smuggledSourceImage.bytes),
    /undeclared evidence object/i
  );

  const declaredAtom = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'fact',
    key: 'support.declared',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { ok: true },
  });
  const rogueBundle = makeBundleObject({
    schema: REFLEX_SCHEMA_VERSIONS.bundle,
    key: 'support.smuggled-bundle',
    namespace: 'support',
    requiredAtomIds: [declaredAtom.id],
    triggerAtomIds: [declaredAtom.id],
    outputSchema: { type: 'object' },
    renderer: 'reflex-renderer-v1',
  });
  const { image: smuggledBundleImage } = packCraftedReflexImage({
    atoms: [declaredAtom],
    extraObjects: [rogueBundle],
  });
  assert.throws(
    () => verifyReflexImageV1(smuggledBundleImage.bytes),
    /undeclared bundle object/i
  );

  const rogueProjection = makeProjectionObject(
    declaredAtom.id,
    'support',
    new TextEncoder().encode('smuggled projection')
  );
  const { image: smuggledProjectionImage } = packCraftedReflexImage({
    atoms: [declaredAtom],
    extraObjects: [rogueProjection],
  });
  assert.throws(
    () => verifyReflexImageV1(smuggledProjectionImage.bytes),
    /undeclared projection object/i
  );

  const { image: overlappingProfileImage } = packCraftedReflexImage({
    atoms: [declaredAtom],
    profileIds: [declaredAtom.id],
  });
  assert.throws(
    () => verifyReflexImageV1(overlappingProfileImage.bytes),
    /overlapping object references/i
  );

  const customNote = {
    kind: 'metadata',
    bytes: new TextEncoder().encode('non-reflex note'),
    meta: { custom: 'ok' },
  };
  const customNoteId = objectDigest(
    customNote.kind,
    customNote.bytes,
    customNote.meta
  );
  const { image: overlappingEvalProfileImage } = packCraftedReflexImage({
    extraObjects: [customNote],
    profileIds: [customNoteId],
    evaluationIds: [customNoteId],
  });
  assert.throws(
    () => verifyReflexImageV1(overlappingEvalProfileImage.bytes),
    /overlapping object references/i
  );

  // Unrelated non-Reflex objects without reflex_role remain accepted.
  const { image: withNonReflexObject } = packCraftedReflexImage({
    atoms: [declaredAtom],
    extraObjects: [customNote],
  });
  assert.equal(verifyReflexImageV1(withNonReflexObject.bytes).valid, true);
});

test('rejects non-metadata manifests, mismatched role metadata, cross-namespace relations/projections, and invalid UTF-8 projections', () => {
  const { image: chunkManifestImage } = packCraftedReflexImage({
    manifestKind: 'chunk',
  });
  assert.throws(
    () => verifyReflexImageV1(chunkManifestImage.bytes),
    /manifest object has an invalid kind/i
  );

  const { image: badManifestSchemaImage } = packCraftedReflexImage({
    manifestMetaOverrides: { reflex_schema: 'knolo.reflex.manifest/v999' },
  });
  assert.throws(
    () => verifyReflexImageV1(badManifestSchemaImage.bytes),
    /manifest schema metadata mismatch/i
  );

  const badTypeAtom = makeAtomObject(
    {
      schema: REFLEX_SCHEMA_VERSIONS.atom,
      type: 'procedure',
      key: 'support.bad-meta',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: {},
    },
    { reflex_type: 'rule' }
  );
  const { image: badTypeImage } = packCraftedReflexImage({
    atoms: [badTypeAtom],
  });
  assert.throws(
    () => verifyReflexImageV1(badTypeImage.bytes),
    /type metadata mismatch/i
  );

  const badSchemaAtom = makeAtomObject(
    {
      schema: REFLEX_SCHEMA_VERSIONS.atom,
      type: 'fact',
      key: 'support.bad-schema',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: {},
    },
    { reflex_schema: 'knolo.reflex.atom/v999' }
  );
  const { image: badAtomSchemaImage } = packCraftedReflexImage({
    atoms: [badSchemaAtom],
  });
  assert.throws(
    () => verifyReflexImageV1(badAtomSchemaImage.bytes),
    /atom schema metadata mismatch/i
  );

  const goodAtom = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'fact',
    key: 'support.utf8-check',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { ok: true },
  });
  const badSchemaBundle = makeBundleObject(
    {
      schema: REFLEX_SCHEMA_VERSIONS.bundle,
      key: 'support.bad-bundle-schema',
      namespace: 'support',
      requiredAtomIds: [goodAtom.id],
      triggerAtomIds: [goodAtom.id],
      outputSchema: { type: 'object' },
      renderer: 'reflex-renderer-v1',
    },
    { reflex_schema: 'knolo.reflex.bundle/v999' }
  );
  const { image: badBundleSchemaImage } = packCraftedReflexImage({
    atoms: [goodAtom],
    bundles: [badSchemaBundle],
  });
  assert.throws(
    () => verifyReflexImageV1(badBundleSchemaImage.bytes),
    /bundle schema metadata mismatch/i
  );

  const billingAtom = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'rule',
    key: 'billing.rule',
    scope: { namespace: 'billing' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { rule: 'billing-only' },
  });
  const supportRequiresBilling = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'procedure',
    key: 'support.cross-ns-requires',
    scope: { namespace: 'support' },
    requires: [billingAtom.id],
    conflicts: [],
    sourceIds: [],
    body: { steps: ['cross-ns'] },
  });
  const { image: crossNsRequiresImage } = packCraftedReflexImage({
    atoms: [billingAtom, supportRequiresBilling],
  });
  assert.throws(
    () => verifyReflexImageV1(crossNsRequiresImage.bytes),
    /relation namespace mismatch/i
  );

  const supportConflictsBilling = makeAtomObject({
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'procedure',
    key: 'support.cross-ns-conflicts',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: ['billing.rule'],
    sourceIds: [],
    body: { steps: ['cross-ns-conflict'] },
  });
  const { image: crossNsConflictsImage } = packCraftedReflexImage({
    atoms: [billingAtom, supportConflictsBilling],
  });
  assert.throws(
    () => verifyReflexImageV1(crossNsConflictsImage.bytes),
    /relation namespace mismatch/i
  );

  const wrongNsProjection = makeProjectionObject(
    goodAtom.id,
    'billing',
    new TextEncoder().encode('hello')
  );
  const { image: wrongNsProjectionImage } = packCraftedReflexImage({
    atoms: [goodAtom],
    projections: [wrongNsProjection],
  });
  assert.throws(
    () => verifyReflexImageV1(wrongNsProjectionImage.bytes),
    /projection namespace mismatch/i
  );

  const badUtf8Projection = makeProjectionObject(
    goodAtom.id,
    'support',
    new Uint8Array([0xff, 0xfe, 0xfd])
  );
  const { image: badUtf8ProjectionImage } = packCraftedReflexImage({
    atoms: [goodAtom],
    projections: [badUtf8Projection],
  });
  assert.throws(
    () => verifyReflexImageV1(badUtf8ProjectionImage.bytes),
    /valid UTF-8/i
  );
});

test('fails closed on invalid verification limits instead of disabling bounds', () => {
  const result = buildReflexImageV1({
    namespace: 'support',
    atoms: [],
    bundles: [],
  });
  assert.throws(
    () => verifyReflexImageV1(result.image.bytes, null),
    /Invalid Reflex verification limits/i
  );
  for (const badLimits of [
    { maxObjects: Number.NaN },
    { maxAtoms: Number.POSITIVE_INFINITY },
    { maxBundles: -1 },
    { maxProjections: 1.5 },
    { maxObjectBytes: '100' },
  ]) {
    assert.throws(
      () => verifyReflexImageV1(result.image.bytes, badLimits),
      /non-negative safe integer/i
    );
  }
  const exact = verifyReflexImageV1(result.image.bytes, {
    maxObjects: 1,
    maxAtoms: 0,
    maxBundles: 0,
    maxProjections: 0,
    maxObjectBytes: 4096,
  });
  assert.equal(exact.valid, true);
});
