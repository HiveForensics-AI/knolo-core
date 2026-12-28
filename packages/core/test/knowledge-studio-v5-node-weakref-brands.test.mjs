import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

function reparentOptions(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { load: async () => ({}) });
  return obj;
}

test('createKnowledgeStudioServiceV5 rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
  const candidates = [
    reparentOptions(new WeakRef({}), Object.prototype),
    reparentOptions(new WeakRef({}), null),
    reparentOptions(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentOptions(new FinalizationRegistry(() => {}), Object.prototype),
    reparentOptions(new FinalizationRegistry(() => {}), null),
    reparentOptions(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const options of candidates) {
    assert.throws(
      () => createKnowledgeStudioServiceV5(options),
      /V5 Studio service options must be a plain object/i
    );
  }
});
