import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { knowledgeRunInputRootV1 } from '../dist/index.js';

function reparentState(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { query: 'hello' });
  return obj;
}

test('knowledgeRunInputRootV1 rejects prototype-stripped and cross-realm exotic built-ins', () => {
  const candidates = [
    reparentState(new Date(), Object.prototype),
    reparentState(new Map(), null),
    reparentState(new WeakRef({}), Object.prototype),
    reparentState(new FinalizationRegistry(() => {}), null),
    reparentState(vm.runInNewContext('new Date()'), Object.prototype),
    reparentState(Object(Symbol('r')), Object.prototype),
    reparentState(Object(1n), null),
    reparentState(new Error('e'), Object.prototype),
  ];
  for (const state of candidates) {
    assert.throws(
      () => knowledgeRunInputRootV1(state),
      /Malformed V5 run input/i
    );
  }
});
