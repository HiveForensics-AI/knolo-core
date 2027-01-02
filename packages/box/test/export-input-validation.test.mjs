import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { BoxError, exportBox } from '../dist/index.js';

function reparentInput(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    config: { output: '/tmp/knolo-missing' },
    out: '/tmp/out',
    license: 'MIT',
    scopes: ['skills'],
  });
  return obj;
}

test('exportBox rejects null, exotic built-ins, and NUL-byte out paths', async () => {
  const candidates = [
    null,
    [],
    reparentInput(new Date(), Object.prototype),
    reparentInput(new WeakRef({}), null),
    reparentInput(vm.runInNewContext('new Map()'), Object.prototype),
  ];
  for (const input of candidates) {
    await assert.rejects(
      () => exportBox(input),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_EXPORT' &&
        /plain object/i.test(err.message)
    );
  }
  await assert.rejects(
    () =>
      exportBox({
        config: { output: '/tmp' },
        out: '/tmp/bad\0dir',
        license: 'MIT',
        scopes: [],
      }),
    (err) => err instanceof BoxError && err.code === 'BOX_EXPORT'
  );
});
