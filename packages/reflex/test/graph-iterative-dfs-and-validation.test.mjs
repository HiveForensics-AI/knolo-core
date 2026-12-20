import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor } from '@knolo/core';
import {
  REFLEX_SCHEMA_VERSIONS,
  validateReflexLogicalGraphV1,
} from '../dist/index.js';

function makeAtomObject(id, key, requires = []) {
  const atom = {
    schema: REFLEX_SCHEMA_VERSIONS.atom,
    key,
    type: 'rule',
    scope: { namespace: 'support' },
    requires,
    conflicts: [],
    sourceIds: [],
    body: { text: `step ${key}` },
  };
  return {
    id,
    kind: 'metadata',
    bytes: canonicalCbor(atom),
    meta: {
      reflex_role: 'atom',
      reflex_namespace: 'support',
      reflex_type: 'rule',
      reflex_schema: REFLEX_SCHEMA_VERSIONS.atom,
    },
  };
}

test('validateReflexLogicalGraphV1 handles deep 10,000-atom chains and cycles without stack overflow', () => {
  const depth = 10_000;
  const atomIds = [];
  const objects = [];
  for (let i = 0; i < depth; i += 1) {
    const id = `sha256-${String(i).padStart(64, '0')}`;
    atomIds.push(id);
    const req = i + 1 < depth ? [`support.a${i + 1}`] : [];
    objects.push(makeAtomObject(id, `support.a${i}`, req));
  }
  const manifest = {
    atomIds,
    bundleIds: [],
    projectionIds: [],
    sourceIds: [],
  };

  assert.doesNotThrow(() => validateReflexLogicalGraphV1(manifest, objects));

  // Closing the tail back to the head must report a cycle instead of overflowing the stack.
  objects[depth - 1] = makeAtomObject(
    atomIds[depth - 1],
    `support.a${depth - 1}`,
    ['support.a0']
  );
  assert.throws(
    () => validateReflexLogicalGraphV1(manifest, objects),
    /Reflex atom dependency cycle\./
  );
});

test('validateReflexLogicalGraphV1 rejects null/sparse objects and duplicate projectionIds cleanly', () => {
  const validAtomId = `sha256-${'1'.repeat(64)}`;
  const validProjId = `sha256-${'2'.repeat(64)}`;
  const atomObj = makeAtomObject(validAtomId, 'support.a0');
  const projObj = {
    id: validProjId,
    kind: 'chunk',
    bytes: new TextEncoder().encode('projection text'),
    meta: {
      reflex_role: 'projection',
      reflex_namespace: 'support',
      reflex_atom: validAtomId,
    },
  };

  const sparseObjects = new Array(2);
  sparseObjects[1] = atomObj;

  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { atomIds: [], bundleIds: [], projectionIds: [], sourceIds: [] },
        [null]
      ),
    /Reflex objects must be/
  );
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { atomIds: [], bundleIds: [], projectionIds: [], sourceIds: [] },
        sparseObjects
      ),
    /Reflex objects must be/
  );
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        {
          atomIds: [validAtomId],
          bundleIds: [],
          projectionIds: [validProjId, validProjId],
          sourceIds: [],
        },
        [atomObj, projObj]
      ),
    /Duplicate Reflex projection ID:/
  );
});
