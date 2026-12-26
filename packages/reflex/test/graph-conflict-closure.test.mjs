import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeCanonicalCbor, openKnowledgeImageV5 } from '@knolo/core';
import {
  buildReflexImageV1,
  REFLEX_RENDERER_V1,
  REFLEX_SCHEMA_VERSIONS,
  validateReflexLogicalGraphV1,
  verifyReflexImageV1,
} from '../dist/index.js';

function makeAtom(key, extra = {}) {
  return {
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    type: 'rule',
    key,
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { rule: key },
    ...extra,
  };
}

test('validateReflexLogicalGraphV1 rejects reverse, transitive, and diamond require-vs-conflict contradictions', () => {
  // Reverse contradiction: A requires B, while B conflicts with A.
  const reverse = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.a', { requires: ['support.b'] }),
      makeAtom('support.b', { conflicts: ['support.a'] }),
    ],
    bundles: [],
  });
  assert.throws(
    () => verifyReflexImageV1(reverse.image.bytes),
    /conflicting required dependencies/
  );

  // Transitive contradiction: A -> B -> C, and A conflicts with C.
  const transitive = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.a', {
        requires: ['support.b'],
        conflicts: ['support.c'],
      }),
      makeAtom('support.b', { requires: ['support.c'] }),
      makeAtom('support.c'),
    ],
    bundles: [],
  });
  assert.throws(
    () => verifyReflexImageV1(transitive.image.bytes),
    /conflicting required dependencies/
  );

  // Diamond transitive contradiction: A requires B and C, while B conflicts with C.
  const diamond = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.a', { requires: ['support.b', 'support.c'] }),
      makeAtom('support.b', { conflicts: ['support.c'] }),
      makeAtom('support.c'),
    ],
    bundles: [],
  });
  assert.throws(
    () => verifyReflexImageV1(diamond.image.bytes),
    /conflicting required dependencies/
  );

  // One-sided conflict between independent atoms (including inside a bundle) stays valid for runtime conflict_detected.
  const runtimeConflictBundle = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.a', { conflicts: ['support.b'] }),
      makeAtom('support.b'),
    ],
    bundles: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.bundle,
        key: 'support.conflict-test-bundle',
        namespace: 'support',
        requiredAtomKeys: ['support.a', 'support.b'],
        outputSchema: { type: 'object' },
        renderer: REFLEX_RENDERER_V1,
      },
    ],
  });
  assert.equal(
    verifyReflexImageV1(runtimeConflictBundle.image.bytes).valid,
    true
  );
});

test('validateReflexLogicalGraphV1 rejects shrunk out-of-bounds ResizableArrayBuffer projection views', () => {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [makeAtom('support.a')],
    bundles: [],
  });
  const image = openKnowledgeImageV5(built.image.bytes).materialize();
  const manifestObj = image.objects.find(
    (obj) => obj.meta.reflex_role === 'manifest'
  );
  const manifest = decodeCanonicalCbor(manifestObj.bytes);

  const rab = new ArrayBuffer(32, { maxByteLength: 64 });
  const oobView = new Uint8Array(rab, 16, 16);
  oobView.set(new TextEncoder().encode('valid projection'));
  rab.resize(8);

  const patched = image.objects.map((obj) =>
    obj.meta?.reflex_role === 'projection' ? { ...obj, bytes: oobView } : obj
  );
  assert.throws(
    () => validateReflexLogicalGraphV1(manifest, patched),
    /bytes must be a Uint8Array/
  );
});
