import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { validateSidecarForPack } from '../dist/index.js';

function reparentInput(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    sidecar: {},
    pack: { blocks: [], docIds: [], meta: {} },
    modelId: 'm1',
  });
  return obj;
}

test('validateSidecarForPack rejects prototype-stripped and cross-realm exotic built-ins', () => {
  const candidates = [
    reparentInput(new Date(), Object.prototype),
    reparentInput(new Map(), null),
    reparentInput(new WeakRef({}), Object.prototype),
    reparentInput(new FinalizationRegistry(() => {}), null),
    reparentInput(vm.runInNewContext('new Map()'), Object.prototype),
    reparentInput(Object(Symbol('s')), Object.prototype),
    reparentInput(Object(1n), null),
    reparentInput(new Error('e'), Object.prototype),
  ];
  for (const input of candidates) {
    assert.throws(
      () => validateSidecarForPack(input),
      /Invalid semantic sidecar validation input: expected own sidecar, pack, and modelId/i
    );
  }
});
