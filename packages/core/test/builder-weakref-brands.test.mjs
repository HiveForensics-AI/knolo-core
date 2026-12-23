import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { buildPack } from '../dist/index.js';

function reparent(obj, proto, extra) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, extra);
  return obj;
}

test('buildPack rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry options and docs', async () => {
  const optCandidates = [
    reparent(new WeakRef({}), Object.prototype, { format: 4 }),
    reparent(new WeakRef({}), null, { format: 4 }),
    reparent(vm.runInNewContext('new WeakRef({})'), Object.prototype, {
      format: 4,
    }),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, {
      format: 4,
    }),
    reparent(new FinalizationRegistry(() => {}), null, { format: 4 }),
    reparent(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype,
      { format: 4 }
    ),
  ];
  for (const opts of optCandidates) {
    await assert.rejects(
      () => buildPack([{ text: 'hello world' }], opts),
      /buildPack options must be an object/i
    );
  }
  const docCandidates = [
    reparent(new WeakRef({}), Object.prototype, { text: 'hello world' }),
    reparent(new FinalizationRegistry(() => {}), null, { text: 'hello world' }),
  ];
  for (const doc of docCandidates) {
    await assert.rejects(() => buildPack([doc]), /object/i);
  }
});
