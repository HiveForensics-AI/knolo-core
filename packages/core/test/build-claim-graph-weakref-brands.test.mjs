import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { buildClaimGraph } from '../dist/index.js';

function reparent(obj, proto, extra) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, extra);
  return obj;
}

test('buildClaimGraph rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
  const candidates = [
    reparent(new WeakRef({}), Object.prototype, { maxEdgesPerDoc: 10 }),
    reparent(new WeakRef({}), null, { maxEdgesPerDoc: 10 }),
    reparent(vm.runInNewContext('new WeakRef({})'), Object.prototype, {
      maxEdgesPerDoc: 10,
    }),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, {
      maxEdgesPerDoc: 10,
    }),
    reparent(new FinalizationRegistry(() => {}), null, { maxEdgesPerDoc: 10 }),
    reparent(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype,
      { maxEdgesPerDoc: 10 }
    ),
  ];
  for (const opts of candidates) {
    assert.throws(
      () => buildClaimGraph([{ text: 'Alpha causes beta.' }], opts),
      /Claim graph options must be a plain object/i
    );
  }
  const docCandidates = [
    reparent(new WeakRef({}), Object.prototype, { text: 'Alpha causes beta.' }),
    reparent(new FinalizationRegistry(() => {}), null, {
      text: 'Alpha causes beta.',
    }),
  ];
  for (const doc of docCandidates) {
    assert.throws(() => buildClaimGraph([doc]), TypeError);
  }
});
