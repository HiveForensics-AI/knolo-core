import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { checkKnowledgePublishV5 } from '../dist/index.js';

function reparentOpts(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { license: 'Apache-2.0' });
  return obj;
}

test('checkKnowledgePublishV5 rejects prototype-stripped and cross-realm exotic built-ins as options', () => {
  const candidates = [
    new Date(),
    new Map(),
    reparentOpts(new Date(), Object.prototype),
    reparentOpts(new Map(), null),
    reparentOpts(new WeakRef({}), Object.prototype),
    reparentOpts(new FinalizationRegistry(() => {}), null),
    reparentOpts(vm.runInNewContext('new Date()'), Object.prototype),
    reparentOpts(Object(Symbol('p')), Object.prototype),
    reparentOpts(Object(1n), null),
  ];
  for (const opts of candidates) {
    assert.throws(
      () => checkKnowledgePublishV5(new Uint8Array(), opts),
      /Publish check options must be an object/i
    );
  }
});
