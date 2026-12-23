import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { verifyKar } from '../dist/experimental/kar/index.js';

function reparentInput(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    image: new Uint8Array(),
    graph: {},
    proposition: 'p',
    plan: {},
    result: {},
  });
  return obj;
}

test('verifyKar rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry inputs', () => {
  const candidates = [
    reparentInput(new WeakRef({}), Object.prototype),
    reparentInput(new WeakRef({}), null),
    reparentInput(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentInput(new FinalizationRegistry(() => {}), Object.prototype),
    reparentInput(new FinalizationRegistry(() => {}), null),
    reparentInput(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const input of candidates) {
    const res = verifyKar(input);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'KAR_INPUT_INVALID');
    assert.match(res.reason, /plain object/i);
  }
});
