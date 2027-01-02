import assert from 'node:assert/strict';
import test from 'node:test';
import { validateReflexLogicalGraphV1 } from '../dist/graph.js';

test('validateReflexLogicalGraphV1 rejects reparented exotic built-ins for manifest and objects', () => {
  const exoticManifest = Object.setPrototypeOf(new Date(), Object.prototype);
  exoticManifest.atomIds = [];
  exoticManifest.bundleIds = [];
  exoticManifest.projectionIds = [];
  exoticManifest.sourceIds = [];
  assert.throws(
    () => validateReflexLogicalGraphV1(exoticManifest, []),
    /manifest must be an object/
  );

  const exoticObj = Object.setPrototypeOf(new Map(), Object.prototype);
  exoticObj.id = 'obj-1';
  assert.throws(
    () =>
      validateReflexLogicalGraphV1(
        { atomIds: [], bundleIds: [], projectionIds: [], sourceIds: [] },
        [exoticObj]
      ),
    /dense array of objects/
  );
});
