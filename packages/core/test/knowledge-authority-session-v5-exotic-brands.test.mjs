import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { authoritySessionRootV1 } from '../dist/index.js';

const D = 'sha256-' + 'a'.repeat(64);

function reparentInput(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    stateRoot: D,
    planRoot: D,
    resultRoot: D,
    authorizationRoot: D,
    envelopeRoot: D,
  });
  return obj;
}

test('authoritySessionRootV1 rejects prototype-stripped and cross-realm exotic built-ins', () => {
  const candidates = [
    reparentInput(new Date(), Object.prototype),
    reparentInput(new Map(), null),
    reparentInput(new Set(), Object.prototype),
    reparentInput(new WeakRef({}), Object.prototype),
    reparentInput(new FinalizationRegistry(() => {}), null),
    reparentInput(vm.runInNewContext('new Map()'), Object.prototype),
    reparentInput(Object(Symbol('s')), Object.prototype),
    reparentInput(Object(1n), null),
    reparentInput(new Error('e'), Object.prototype),
  ];
  for (const input of candidates) {
    assert.throws(
      () => authoritySessionRootV1(input),
      /Malformed V5 authority session root input/i
    );
  }
});
