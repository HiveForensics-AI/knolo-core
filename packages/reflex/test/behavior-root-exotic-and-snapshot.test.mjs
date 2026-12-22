import assert from 'node:assert/strict';
import test from 'node:test';
import { computeReflexBehaviorRootV1 } from '../dist/compiler.js';

const VALID_MANIFEST = {
  atomIds: ['sha256-' + 'a'.repeat(64)],
  bundleIds: ['sha256-' + 'b'.repeat(64)],
  projectionIds: ['sha256-' + 'c'.repeat(64)],
  sourceIds: ['sha256-' + 'd'.repeat(64)],
};

function makeExoticManifestTargets() {
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const reparentedError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  const taggedOwnError = Object.defineProperty(
    new Error('boom'),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const taggedProtoError = Object.setPrototypeOf(new Error('boom'), {
    [Symbol.toStringTag]: 'Object',
  });
  const taggedPlain = Object.defineProperty({}, Symbol.toStringTag, {
    value: 'Custom',
    configurable: true,
  });

  const targets = [
    new Date(),
    new Map(),
    new Set(),
    /abc/g,
    new Error('boom'),
    strippedError,
    reparentedError,
    taggedOwnError,
    taggedProtoError,
    taggedPlain,
    Object.setPrototypeOf(new Date(), Object.prototype),
    Object.setPrototypeOf(new Map(), Object.prototype),
    Object.setPrototypeOf(new Set(), Object.prototype),
    Object.setPrototypeOf(/abc/g, Object.prototype),
    Object.setPrototypeOf(new WeakMap(), Object.prototype),
    Object.setPrototypeOf(new WeakSet(), Object.prototype),
    Object.setPrototypeOf(Promise.resolve(), Object.prototype),
    Object.setPrototypeOf(new ArrayBuffer(4), Object.prototype),
    Object.setPrototypeOf(new DataView(new ArrayBuffer(4)), Object.prototype),
    Object.setPrototypeOf(new Uint8Array(4), Object.prototype),
    Object.setPrototypeOf(new Boolean(true), Object.prototype),
    Object.setPrototypeOf(new Number(1), Object.prototype),
    Object.setPrototypeOf(new String('x'), Object.prototype),
    Object.setPrototypeOf(Object(Symbol('s')), Object.prototype),
    Object.setPrototypeOf(Object(1n), Object.prototype),
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
  ];

  if (typeof SharedArrayBuffer === 'function') {
    targets.push(
      Object.setPrototypeOf(new SharedArrayBuffer(4), Object.prototype)
    );
  }

  return targets;
}

test('computeReflexBehaviorRootV1 rejects exotic built-ins and prototype-stripped Errors', () => {
  for (const target of makeExoticManifestTargets()) {
    const forgedManifest = Object.assign(target, {
      atomIds: [...VALID_MANIFEST.atomIds],
      bundleIds: [...VALID_MANIFEST.bundleIds],
      projectionIds: [...VALID_MANIFEST.projectionIds],
      sourceIds: [...VALID_MANIFEST.sourceIds],
    });
    assert.throws(
      () => computeReflexBehaviorRootV1(forgedManifest),
      /Reflex manifest must be an object\./
    );
  }
});

test('computeReflexBehaviorRootV1 accepts null-prototype records and snapshots own getters once', () => {
  const expected = computeReflexBehaviorRootV1(VALID_MANIFEST);
  const nullProtoManifest = Object.assign(Object.create(null), {
    atomIds: [...VALID_MANIFEST.atomIds],
    bundleIds: [...VALID_MANIFEST.bundleIds],
    projectionIds: [...VALID_MANIFEST.projectionIds],
    sourceIds: [...VALID_MANIFEST.sourceIds],
  });
  assert.equal(computeReflexBehaviorRootV1(nullProtoManifest), expected);

  const reads = {
    atomIds: 0,
    bundleIds: 0,
    projectionIds: 0,
    sourceIds: 0,
    item: 0,
  };
  const getterAtomIds = [];
  Object.defineProperty(getterAtomIds, 0, {
    enumerable: true,
    configurable: true,
    get() {
      reads.item += 1;
      return reads.item === 1 ? VALID_MANIFEST.atomIds[0] : 123;
    },
  });

  const getterManifest = {};
  for (const key of ['atomIds', 'bundleIds', 'projectionIds', 'sourceIds']) {
    Object.defineProperty(getterManifest, key, {
      enumerable: true,
      configurable: true,
      get() {
        reads[key] += 1;
        return key === 'atomIds' ? getterAtomIds : [...VALID_MANIFEST[key]];
      },
    });
  }

  assert.equal(computeReflexBehaviorRootV1(getterManifest), expected);
  assert.deepEqual(reads, {
    atomIds: 1,
    bundleIds: 1,
    projectionIds: 1,
    sourceIds: 1,
    item: 1,
  });
});

test('computeReflexBehaviorRootV1 rejects mid-loop array length mutations and inherited array indices', () => {
  const shrinking = [];
  Object.defineProperty(shrinking, 0, {
    enumerable: true,
    configurable: true,
    get() {
      shrinking.length = 0;
      return VALID_MANIFEST.atomIds[0];
    },
  });
  assert.throws(
    () =>
      computeReflexBehaviorRootV1({
        ...VALID_MANIFEST,
        atomIds: shrinking,
      }),
    /Reflex manifest atomIds must be an array of strings\./
  );

  const growing = [];
  Object.defineProperty(growing, 0, {
    enumerable: true,
    configurable: true,
    get() {
      growing.push(VALID_MANIFEST.atomIds[0]);
      return VALID_MANIFEST.atomIds[0];
    },
  });
  assert.throws(
    () =>
      computeReflexBehaviorRootV1({
        ...VALID_MANIFEST,
        atomIds: growing,
      }),
    /Reflex manifest atomIds must be an array of strings\./
  );

  const inheritedIndexArray = new Array(1);
  Object.setPrototypeOf(
    inheritedIndexArray,
    Object.assign(Object.create(Array.prototype), {
      0: VALID_MANIFEST.atomIds[0],
    })
  );
  assert.throws(
    () =>
      computeReflexBehaviorRootV1({
        ...VALID_MANIFEST,
        atomIds: inheritedIndexArray,
      }),
    /Reflex manifest atomIds must be an array of strings\./
  );
});
