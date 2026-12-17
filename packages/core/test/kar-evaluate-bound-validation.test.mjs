import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateBound } from '../dist/experimental/kar/evaluate.js';

test('evaluateBound rejects non-object inputs and invalid explicit root overrides', () => {
  for (const bad of [null, undefined, [], 'bad', 123]) {
    assert.throws(() => evaluateBound(bad), TypeError);
  }

  for (const badRoot of ['', '   ', 123, null]) {
    assert.throws(
      () =>
        evaluateBound({
          prepared: null,
          graph: null,
          indexes: null,
          imageInput: null,
          graphInput: null,
          query: 'q',
          planInput: null,
          knowledgeRoot: badRoot,
        }),
      TypeError
    );
    assert.throws(
      () =>
        evaluateBound({
          prepared: null,
          graph: null,
          indexes: null,
          imageInput: null,
          graphInput: null,
          query: 'q',
          planInput: null,
          semanticRoot: badRoot,
        }),
      TypeError
    );
  }
});

test('evaluateBound ignores inherited properties on BoundInputs', () => {
  const inherited = Object.create({
    query: 'inherited-query',
    knowledgeRoot: 'sha256-' + '1'.repeat(64),
    semanticRoot: 'sha256-' + '2'.repeat(64),
  });
  const res = evaluateBound(inherited);
  assert.equal(res.status, 'PLAN_INVALID');
  assert.notEqual(res.roots.knowledgeRoot, 'sha256-' + '1'.repeat(64));
  assert.notEqual(res.roots.semanticRoot, 'sha256-' + '2'.repeat(64));
});
