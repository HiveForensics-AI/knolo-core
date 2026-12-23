import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { verifyEvidenceGateV1 } from '../dist/index.js';

function reparentResult(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { version: 'evidence-gate-v1' });
  return obj;
}

test('verifyEvidenceGateV1 rejects prototype-stripped and cross-realm exotic built-ins', () => {
  const candidates = [
    reparentResult(new Date(), Object.prototype),
    reparentResult(new Map(), null),
    reparentResult(new WeakRef({}), Object.prototype),
    reparentResult(new FinalizationRegistry(() => {}), null),
    reparentResult(vm.runInNewContext('new Date()'), Object.prototype),
    reparentResult(Object(Symbol('eg')), Object.prototype),
    reparentResult(Object(1n), null),
    reparentResult(new Error('e'), Object.prototype),
  ];
  for (const result of candidates) {
    assert.throws(
      () => verifyEvidenceGateV1(result, {}),
      /Unsupported Evidence Gate result version/i
    );
  }
});
