import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  REFLEX_SCHEMA_VERSIONS,
  verifyReflexImageV1,
} from '../dist/index.js';
import { validateReflexLogicalGraphV1 } from '../dist/graph.js';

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

test('validateReflexLogicalGraphV1 rejects reparented/prototype-stripped exotic built-ins for manifest, objects, and meta', () => {
  const validManifest = {
    atomIds: [],
    bundleIds: [],
    projectionIds: [],
    sourceIds: [],
  };
  const strippedErr = Object.assign(new Error('boom'), validManifest);
  Object.setPrototypeOf(strippedErr, null);
  const tagSpoofedErr = Object.assign(new Error('boom'), validManifest, {
    [Symbol.toStringTag]: 'Object',
  });
  const reparentedDate = Object.assign(new Date(), validManifest);
  Object.setPrototypeOf(reparentedDate, Object.prototype);
  const fakeArgs = (function () {
    return Object.assign(arguments, validManifest);
  })();
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  for (const bad of [
    strippedErr,
    tagSpoofedErr,
    reparentedDate,
    fakeArgs,
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), validManifest),
    Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      validManifest
    ),
    Object.assign(
      Object.setPrototypeOf(Promise.resolve(), null),
      validManifest
    ),
    Object.assign(Object.setPrototypeOf(rejected, null), validManifest),
    revoked.proxy,
  ]) {
    assert.throws(
      () => validateReflexLogicalGraphV1(bad, []),
      /Reflex manifest must be an object/
    );
  }
  assert.throws(
    () => validateReflexLogicalGraphV1(validManifest, revoked.proxy),
    /Reflex objects must be a dense array of objects/
  );
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { ...validManifest, atomIds: revoked.proxy },
        []
      ),
    /Reflex manifest must be an object with ID arrays/
  );

  const reparentedObj = Object.assign(new Map(), {
    id: 'obj-1',
    kind: 'metadata',
    meta: {},
  });
  Object.setPrototypeOf(reparentedObj, Object.prototype);
  assert.throws(
    () => validateReflexLogicalGraphV1(validManifest, [reparentedObj]),
    /Reflex objects must be a dense array of objects/
  );

  const exoticMeta = Object.assign(new Error('m'), { reflex_role: 'atom' });
  Object.setPrototypeOf(exoticMeta, null);
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { atomIds: ['a1'], bundleIds: [], projectionIds: [], sourceIds: [] },
        [
          {
            id: 'a1',
            kind: 'metadata',
            bytes: new Uint8Array([0xa0]),
            meta: exoticMeta,
          },
        ]
      ),
    /Reflex object role is invalid/
  );
});

test('verifyReflexImageV1 rejects transitive requires-vs-conflict contradictions', () => {
  const transitive = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      makeAtom('support.c'),
      makeAtom('support.b', { requires: ['support.c'] }),
      makeAtom('support.a', {
        requires: ['support.b'],
        conflicts: ['support.c'],
      }),
    ],
    bundles: [],
  });
  assert.throws(
    () => verifyReflexImageV1(transitive.image.bytes),
    /transitively requires conflicting atoms/
  );
});
