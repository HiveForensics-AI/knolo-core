import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { discoverObligation } from '../dist/kite/discover.js';
import { KiteError } from '../dist/kite/index.js';

function reparentMounted(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { v5: {} });
  return obj;
}

test('discoverObligation rejects prototype-stripped and cross-realm exotic built-ins as mounted image', async () => {
  const obligation = {
    id: 'o1',
    description: 'check',
    kind: 'present',
    terms: ['a'],
  };
  const candidates = [
    reparentMounted(new Date(), Object.prototype),
    reparentMounted(new Map(), null),
    reparentMounted(new WeakRef({}), Object.prototype),
    reparentMounted(new FinalizationRegistry(() => {}), null),
    reparentMounted(vm.runInNewContext('new Set()'), Object.prototype),
    reparentMounted(Object(Symbol('m')), Object.prototype),
    reparentMounted(Object(1n), null),
  ];
  for (const mounted of candidates) {
    await assert.rejects(
      () => discoverObligation(mounted, obligation),
      (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
    );
  }
});
