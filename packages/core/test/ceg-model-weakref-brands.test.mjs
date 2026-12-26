import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import {
  CEG_LIMITS,
  CEG_SOURCE_VERSION,
  interpretCegSource,
} from '../dist/experimental/kar/authoring/index.js';

function reparentSource(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    format: CEG_SOURCE_VERSION,
    concepts: {},
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  });
  return obj;
}

test('interpretCegSource rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
  const candidates = [
    reparentSource(new WeakRef({}), Object.prototype),
    reparentSource(new WeakRef({}), null),
    reparentSource(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentSource(new FinalizationRegistry(() => {}), Object.prototype),
    reparentSource(new FinalizationRegistry(() => {}), null),
    reparentSource(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const source of candidates) {
    const res = interpretCegSource(source, CEG_LIMITS);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  }
});
