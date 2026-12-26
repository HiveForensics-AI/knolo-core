import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { openReflexSessionV1 } from '../dist/index.js';

function reparentCfg(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { namespace: 'demo' });
  return obj;
}

test('openReflexSessionV1 rejects prototype-stripped and cross-realm exotic built-in config objects', async () => {
  const candidates = [
    reparentCfg(new Date(), Object.prototype),
    reparentCfg(new Map(), null),
    reparentCfg(new WeakRef({}), Object.prototype),
    reparentCfg(new FinalizationRegistry(() => {}), null),
    reparentCfg(vm.runInNewContext('new Set()'), Object.prototype),
    reparentCfg(Object(Symbol('c')), Object.prototype),
    reparentCfg(Object(1n), null),
  ];
  for (const cfg of candidates) {
    await assert.rejects(
      () => openReflexSessionV1(new Uint8Array(), cfg),
      /Reflex runtime namespace is required/i
    );
  }
});
