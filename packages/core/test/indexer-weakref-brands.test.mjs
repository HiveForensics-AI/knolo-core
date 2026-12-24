import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildIndex } from '../dist/indexer.js';

function reparentBlock(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  obj.text = 'hello world';
  return obj;
}

test('buildIndex rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry blocks', () => {
  const cases = [
    reparentBlock(new WeakRef({}), Object.prototype),
    reparentBlock(new FinalizationRegistry(() => {}), null),
    reparentBlock(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentBlock(vm.runInNewContext('new FinalizationRegistry(() => {})'), null),
  ];
  for (const bad of cases) {
    assert.throws(() => buildIndex([bad]), TypeError);
  }
});
