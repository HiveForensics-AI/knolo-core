import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { mergeCegSources } from '../dist/experimental/kar/authoring/index.js';

function reparentPart(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { concepts: { alpha: {} } });
  return obj;
}

test('mergeCegSources rejects exotic built-in parts and sparse holes', () => {
  const candidates = [
    reparentPart(new Date(), Object.prototype),
    reparentPart(new Map(), null),
    reparentPart(new WeakRef({}), Object.prototype),
    reparentPart(new FinalizationRegistry(() => {}), null),
    reparentPart(vm.runInNewContext('new Map()'), Object.prototype),
  ];
  for (const part of candidates) {
    const res = mergeCegSources([part]);
    assert.equal(res.diagnostics.length, 1);
    assert.equal(res.diagnostics[0].code, 'CEG_SOURCE_INVALID');
    assert.deepEqual(res.source.concepts, {});
  }
  const sparse = [{ concepts: { a: {} } }, , { concepts: { b: {} } }];
  const sparseRes = mergeCegSources(sparse);
  assert.ok(sparseRes.diagnostics.some((d) => /sparse holes/i.test(d.message)));
});
