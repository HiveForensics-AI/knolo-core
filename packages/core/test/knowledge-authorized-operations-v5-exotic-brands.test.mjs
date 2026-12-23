import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { executeKnowledgeAuthorizedOperationV5 } from '../dist/index.js';

const BOUNDARY = { authorize: () => true, audit: () => {} };

function reparentReq(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { actor: 'alice', operation: 'commit' });
  return obj;
}

test('executeKnowledgeAuthorizedOperationV5 rejects prototype-stripped and cross-realm exotic built-ins', () => {
  const candidates = [
    reparentReq(new Date(), Object.prototype),
    reparentReq(new Map(), null),
    reparentReq(new WeakRef({}), Object.prototype),
    reparentReq(new FinalizationRegistry(() => {}), null),
    reparentReq(vm.runInNewContext('new Map()'), Object.prototype),
    reparentReq(Object(Symbol('op')), Object.prototype),
    reparentReq(Object(1n), null),
    reparentReq(new Error('e'), Object.prototype),
  ];
  for (const req of candidates) {
    assert.throws(
      () => executeKnowledgeAuthorizedOperationV5(BOUNDARY, req, () => 'ok'),
      /V5 authorized operation request is required/i
    );
  }
});
