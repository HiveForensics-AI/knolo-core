import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { BoxError, initBox } from '../dist/index.js';

function reparentReq(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    configPath: '/tmp/knolo-box.json',
    home: '/tmp',
    roots: [],
  });
  return obj;
}

test('initBox rejects null, non-plain, and exotic built-in request objects', async () => {
  const candidates = [
    null,
    [],
    reparentReq(new Date(), Object.prototype),
    reparentReq(new Map(), null),
    reparentReq(new WeakRef({}), Object.prototype),
    reparentReq(new FinalizationRegistry(() => {}), null),
    reparentReq(vm.runInNewContext('new Date()'), Object.prototype),
  ];
  for (const req of candidates) {
    await assert.rejects(
      () => initBox(req),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
  }
});
