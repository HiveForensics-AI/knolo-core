import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { rerankCandidates } from '../dist/semantic/rerank.js';

test('rerankCandidates rejects reparented WeakRef, FinalizationRegistry, boxed primitives, and revoked Proxy', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const cases = [
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    Object.setPrototypeOf(Object(42), Object.prototype),
    Object.setPrototypeOf(Object('x'), null),
    Object.setPrototypeOf(Object(Symbol('s')), Object.prototype),
    Object.setPrototypeOf(Object(1n), null),
    proxy,
  ];
  for (const bad of cases) {
    assert.throws(() => rerankCandidates(bad), TypeError);
  }
});
