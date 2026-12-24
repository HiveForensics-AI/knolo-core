import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import {
  CEG_IMPORT_MAP_FORMAT,
  importJsonGraph,
} from '../dist/experimental/kar/authoring/index.js';

function reparentMapping(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    format: CEG_IMPORT_MAP_FORMAT,
    concepts: { path: 'items', name: 'id' },
  });
  return obj;
}

test('importJsonGraph rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry mappings', () => {
  const candidates = [
    reparentMapping(new WeakRef({}), Object.prototype),
    reparentMapping(new WeakRef({}), null),
    reparentMapping(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentMapping(new FinalizationRegistry(() => {}), Object.prototype),
    reparentMapping(new FinalizationRegistry(() => {}), null),
    reparentMapping(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const mapping of candidates) {
    const res = importJsonGraph({ items: [{ id: 'a' }] }, mapping);
    assert.equal(res.ok, false);
    assert.ok(res.diagnostics.length > 0);
  }
});
