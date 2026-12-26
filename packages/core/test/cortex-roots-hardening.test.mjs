import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cortexEvidenceRoot,
  cortexQuestionDigest,
  cortexTraceRoot,
} from '../dist/cortex/roots.js';

test('cortex roots helpers validate strings, dense arrays, and plain non-exotic objects', () => {
  assert.throws(() => cortexQuestionDigest(null), TypeError);
  assert.equal(typeof cortexQuestionDigest('hello'), 'string');

  const sparse = new Array(1);
  assert.throws(() => cortexEvidenceRoot(sparse), TypeError);
  const exoticEv = Object.setPrototypeOf(new Date(), Object.prototype);
  assert.throws(() => cortexEvidenceRoot([exoticEv]), TypeError);

  const exoticImg = Object.setPrototypeOf(new Map(), Object.prototype);
  exoticImg.kind = 'v5';
  exoticImg.stateRoot = 'sha256-' + 'a'.repeat(64);
  assert.throws(
    () =>
      cortexTraceRoot({
        questionDigest: cortexQuestionDigest('q'),
        image: exoticImg,
        policy: {},
        rounds: [],
        selectedIds: [],
        answerRoot: 'sha256-' + 'a'.repeat(64),
        evidenceRoot: cortexEvidenceRoot([]),
      }),
    TypeError
  );
});
