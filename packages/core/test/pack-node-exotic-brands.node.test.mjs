import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { mountPack } from '../dist/node.js';

test('mountPack (node) rejects prototype-stripped exotic built-in options objects', async () => {
  const strippedDate = Object.assign(
    Object.setPrototypeOf(new Date(0), Object.prototype),
    { src: new Uint8Array([1, 2, 3]) }
  );
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    { src: new Uint8Array([1, 2, 3]) }
  );
  const crossReg = Object.assign(
    vm.runInNewContext(
      'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
    ),
    { src: new Uint8Array([1, 2, 3]) }
  );
  const revoked = Proxy.revocable({ src: new Uint8Array([1, 2, 3]) }, {});
  revoked.revoke();

  for (const exotic of [
    strippedDate,
    strippedWeakRef,
    crossReg,
    revoked.proxy,
  ]) {
    await assert.rejects(() => mountPack(exotic), TypeError);
  }
});
