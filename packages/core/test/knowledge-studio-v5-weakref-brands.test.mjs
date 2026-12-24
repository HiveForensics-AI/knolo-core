import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { verifyKnowledgeStudioManagementV5 } from '../dist/index.js';

function reparentSnapshot(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    version: 1,
    surface: 'studio-management',
    valid: true,
    readOnly: true,
    managementRoot: 'sha256-0000',
  });
  return obj;
}

test('verifyKnowledgeStudioManagementV5 rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
  const candidates = [
    reparentSnapshot(new WeakRef({}), Object.prototype),
    reparentSnapshot(new WeakRef({}), null),
    reparentSnapshot(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentSnapshot(new FinalizationRegistry(() => {}), Object.prototype),
    reparentSnapshot(new FinalizationRegistry(() => {}), null),
    reparentSnapshot(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const snapshot of candidates) {
    assert.throws(
      () => verifyKnowledgeStudioManagementV5({}, snapshot),
      /Malformed V5 Studio management snapshot/i
    );
  }
});
