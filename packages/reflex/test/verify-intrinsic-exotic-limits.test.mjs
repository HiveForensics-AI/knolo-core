import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  buildReflexImageV1,
  REFLEX_SCHEMA_VERSIONS,
  verifyReflexImageV1,
} from '../dist/index.js';

test('verifyReflexImageV1 rejects prototype-stripped, cross-realm, and spoofed-toStringTag limits objects', () => {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.atom,
        key: 'support.a0',
        type: 'procedure',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { steps: ['step support.a0'] },
      },
    ],
    bundles: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.bundle,
        key: 'bundle.main',
        namespace: 'support',
        requiredAtomKeys: ['support.a0'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  const imageBytes = built.image.bytes;

  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  assert.equal(strippedDate instanceof Date, false);
  assert.throws(() => verifyReflexImageV1(imageBytes, strippedDate), /limits/i);

  const spoofedMap = new Map();
  Object.defineProperty(spoofedMap, Symbol.toStringTag, { value: 'Object' });
  Object.setPrototypeOf(spoofedMap, Object.prototype);
  assert.throws(() => verifyReflexImageV1(imageBytes, spoofedMap), /limits/i);

  const crossRealmRegExp = vm.runInNewContext('/abc/');
  Object.setPrototypeOf(crossRealmRegExp, Object.prototype);
  assert.throws(
    () => verifyReflexImageV1(imageBytes, crossRealmRegExp),
    /limits/i
  );

  const nullProtoLimits = Object.assign(Object.create(null), {
    maxObjects: 100,
  });
  const verified = verifyReflexImageV1(imageBytes, nullProtoLimits);
  assert.equal(verified.behaviorRoot, built.behaviorRoot);
});
