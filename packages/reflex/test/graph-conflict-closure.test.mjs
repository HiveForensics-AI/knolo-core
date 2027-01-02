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
test('validateReflexLogicalGraphV1 rejects stripped WeakRef, FinalizationRegistry, Promise, Web/iterator exotics, revoked Proxies, sparse arrays, and 0 -> -0 length mutations', () => {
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

  const makeStripped = () => {
    const rejected = Promise.reject(new Error('ignore'));
    rejected.catch(() => {});
    const raw = [
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      Promise.resolve(1),
      rejected,
      new Date(),
      new Map(),
      new Set(),
      /re/,
      new Error('err'),
      new DOMException('dom'),
      new URL('https://example.com'),
      new URLSearchParams('a=1'),
      new AbortController(),
      new AbortController().signal,
      new Blob(['a']),
      new TextEncoder(),
      new TextDecoder(),
      new ReadableStream(),
      new Number(1),
      new String('x'),
      new Boolean(true),
      new Map().entries(),
      new Set().values(),
      (function* () {
        yield 1;
      })(),
      [][Symbol.iterator](),
      ''[Symbol.iterator](),
      ''.matchAll(/a/g),
      (async function* () {})(),
    ];
    return [
      ...raw.map((item) => Object.setPrototypeOf(item, null)),
      Object.setPrototypeOf(new WeakRef({}), Object.prototype),
      Object.setPrototypeOf(
        new FinalizationRegistry(() => {}),
        Object.prototype
      ),
    ];
  };

  for (const exotic of makeStripped()) {
    assert.throws(
      () => validateReflexLogicalGraphV1(exotic, image.objects),
      /Reflex manifest must be an object/
    );
    assert.throws(
      () => validateReflexLogicalGraphV1(manifest, [exotic]),
      /Reflex objects must be a dense array/
    );
    const badMetaObjects = image.objects.map((obj) =>
      obj.meta?.reflex_role === 'atom' ? { ...obj, meta: exotic } : obj
    );
    assert.throws(
      () => validateReflexLogicalGraphV1(manifest, badMetaObjects),
      /Reflex object role is invalid/
    );
  }

  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();
  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();

  assert.throws(
    () => validateReflexLogicalGraphV1(revokedObj, image.objects),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );
  assert.throws(
    () => validateReflexLogicalGraphV1(manifest, revokedArr),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { ...manifest, atomIds: revokedArr },
        image.objects
      ),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );

  // O(1) sparse array rejection and 0 -> -0 length mutation rejection.
  const sparse = new Array(10_000_000);
  sparse[0] = 'atom-1';
  const started = performance.now();
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { ...manifest, atomIds: sparse },
        image.objects
      ),
    /Reflex manifest must be an object with ID arrays/
  );
  assert.ok(performance.now() - started < 500);

  let lenReads = 0;
  const negZeroMutating = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { ...manifest, bundleIds: negZeroMutating },
        image.objects
      ),
    /Reflex manifest must be an object with ID arrays/
  );
});
