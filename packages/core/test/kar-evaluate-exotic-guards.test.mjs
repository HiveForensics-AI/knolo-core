import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { evaluateBound } from '../dist/experimental/kar/evaluate.js';

function reparentInput(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    query: 'test',
    prepared: { knowledgeRoot: 'sha256-custom', texts: new Map() },
  });
  return obj;
}

test('evaluateBound ignores exotic built-ins impersonating BoundInputs', () => {
  const empty = evaluateBound({});
  const candidates = [
    reparentInput(new Date(), Object.prototype),
    reparentInput(new Map(), null),
    reparentInput(new WeakRef({}), Object.prototype),
    reparentInput(new FinalizationRegistry(() => {}), null),
    reparentInput(vm.runInNewContext('new Date()'), Object.prototype),
  ];
  for (const input of candidates) {
    const res = evaluateBound(input);
    assert.equal(res.status, 'PLAN_INVALID');
    assert.equal(res.roots.knowledgeRoot, empty.roots.knowledgeRoot);
    assert.equal(res.roots.queryRoot, empty.roots.queryRoot);
  }
});
