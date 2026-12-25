import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createRetrievalPlan } from '../dist/index.js';

function baseInput() {
  return {
    version: 'retrieval-v4.0',
    normalize: 'unicode-nfkd-diacritic-fold-v1',
    scope: { namespace: ['docs'] },
    generate: ['lexical-postings'],
    constrain: ['namespace'],
    expand: { enabled: false, graph: false },
    rescore: ['bm25l'],
    semantic: { enabled: false, grounded: true },
    diversify: 'stable-id-mmr-v1',
    options: { topK: 5 },
  };
}

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('createRetrievalPlan rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
  const exotics = [
    reparent(new WeakRef({}), Object.prototype, { topK: 5 }),
    reparent(new WeakRef({}), null, { topK: 5 }),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, { topK: 5 }),
    reparent(new FinalizationRegistry(() => {}), null, { topK: 5 }),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      { topK: 5 }
    ),
    Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
      ),
      { topK: 5 }
    ),
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => createRetrievalPlan({ ...baseInput(), options: exotic }),
      TypeError
    );
  }
});
