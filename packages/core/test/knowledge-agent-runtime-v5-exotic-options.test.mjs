import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { executeKnowledgeAgentRunV1 } from '../dist/index.js';

function reparentOpts(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { executeStep: () => ({ kind: 'complete' }) });
  return obj;
}

test('executeKnowledgeAgentRunV1 rejects prototype-stripped and cross-realm exotic built-in options', async () => {
  const candidates = [
    reparentOpts(new Date(), Object.prototype),
    reparentOpts(new Map(), null),
    reparentOpts(new WeakRef({}), Object.prototype),
    reparentOpts(new FinalizationRegistry(() => {}), null),
    reparentOpts(vm.runInNewContext('new Date()'), Object.prototype),
    reparentOpts(Object(Symbol('a')), Object.prototype),
    reparentOpts(Object(1n), null),
  ];
  for (const opts of candidates) {
    await assert.rejects(
      () => executeKnowledgeAgentRunV1(opts),
      /V5 agent execution requires an executeStep function/i
    );
  }
});
