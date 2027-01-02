import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildPack, createLivePack, mountPack } from '../dist/index.js';

test('createLivePack rejects prototype-stripped and cross-realm exotic built-ins via intrinsic slot checks', async () => {
  const bytes = await buildPack(
    [{ id: 'd1', text: 'hello world', heading: 'Intro', namespace: 'default' }],
    { deterministic: true }
  );
  const base = await mountPack({ src: bytes });

  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  assert.equal(strippedDate instanceof Date, false);
  await assert.rejects(
    () => createLivePack(base, [], strippedDate),
    /options/i
  );

  const crossRealmMap = vm.runInNewContext('new Map()');
  assert.equal(crossRealmMap instanceof Map, false);
  await assert.rejects(
    () => createLivePack(base, [], crossRealmMap),
    /options/i
  );

  const strippedRegExp = /abc/;
  Object.setPrototypeOf(strippedRegExp, Object.prototype);
  await assert.rejects(
    () => createLivePack(base, [], { graph: strippedRegExp }),
    /graph options/i
  );

  const strippedBoxed = new String('hi');
  Object.setPrototypeOf(strippedBoxed, null);
  await assert.rejects(
    () => createLivePack(base, [strippedBoxed]),
    /document/i
  );
});
