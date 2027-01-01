import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';
import { invarianceRoot, invarianceValue } from '../dist/kite/invariance.js';

function makeWorld() {
  return {
    format: 'knolo-kite-world-1',
    stateRoot: 'sha256-' + '1'.repeat(64),
    question: 'Approve release?',
    asOf: null,
    semanticRoot: null,
    bounds: {
      maxCounterfactualChanges: 8,
      maxGraphNodes: 64,
      maxRetrievals: 16,
      maxVariants: 8,
    },
    obligations: [
      { id: 'policy', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['policy.md'] },
    ],
    changes: [],
    completeness: { format: 'knolo-kite-completeness-1', declarations: [] },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'approve release',
      support: ['policy'],
      oppose: [],
      require: ['policy'],
      conflicts: [],
      completeness: [],
    },
  };
}

test('invarianceRoot and invarianceValue fail closed with KiteError on throwing getters, NUL bytes, huge sparse arrays, and -0 Proxy lengths', () => {
  const world = makeWorld();
  assert.match(invarianceRoot(world), /^sha256-[0-9a-f]{64}$/);

  // Throwing getter on own property fails closed as KiteError
  const throwingWorld = makeWorld();
  Object.defineProperty(throwingWorld, 'question', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  assert.throws(
    () => invarianceValue(throwingWorld),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // NUL bytes rejected in strings
  assert.throws(
    () => invarianceValue({ ...makeWorld(), question: 'bad\u0000question' }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
  assert.throws(
    () => invarianceValue({ ...makeWorld(), asOf: '2026-01-01\u0000' }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // Huge sparse arrays fail fast without OOM
  assert.throws(
    () => invarianceValue({ ...makeWorld(), obligations: new Array(10_000_000) }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
  assert.throws(
    () => invarianceValue({ ...makeWorld(), changes: new Array(10_000_000) }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
  assert.throws(
    () =>
      invarianceValue({
        ...makeWorld(),
        rules: { ...makeWorld().rules, support: new Array(10_000_000) },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // -0 Proxy length rejected
  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => invarianceValue({ ...makeWorld(), changes: negZeroArr }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
});
