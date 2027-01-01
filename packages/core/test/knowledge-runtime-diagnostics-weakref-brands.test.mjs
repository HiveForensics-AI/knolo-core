import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { inspectKnowledgeRuntimeV5 } from '../dist/index.js';

test('inspectKnowledgeRuntimeV5 rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry inputs', () => {
  const cases = [
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    Object.setPrototypeOf(vm.runInNewContext('new FinalizationRegistry(() => {})'), null),
  ];
  for (const bad of cases) {
    assert.throws(() => inspectKnowledgeRuntimeV5(bad), /Malformed V5 runtime diagnostics/i);
  }
});
