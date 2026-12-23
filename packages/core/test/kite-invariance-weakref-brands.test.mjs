import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { KiteError, invarianceRoot } from '../dist/kite/index.js';
import { invarianceValue } from '../dist/kite/invariance.js';

function makeWorld() {
  return {
    format: 'knolo-kite-world-1',
    question: 'Is payment approved?',
    asOf: '2026-01-15',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    obligations: [
      {
        id: 'ob-1',
        kind: 'evidence',
        met: true,
        hitIds: ['hit-1'],
        sources: ['a.txt'],
      },
    ],
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'payment approved',
      support: ['ob-1'],
      oppose: [],
      require: ['ob-1'],
      conflicts: [],
      completeness: [],
    },
    completeness: { format: 'knolo-kite-completeness-1', declarations: [] },
    changes: [],
    bounds: {
      maxCounterfactualChanges: 2,
      maxGraphNodes: 5000,
      maxRetrievals: 64,
      maxVariants: 2048,
    },
  };
}

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('invarianceValue and invarianceRoot reject prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
  const valid = makeWorld();
  const exotics = [
    reparent(new WeakRef({}), Object.prototype, valid),
    reparent(new WeakRef({}), null, valid),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, valid),
    reparent(new FinalizationRegistry(() => {}), null, valid),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      valid
    ),
    Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
      ),
      valid
    ),
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => invarianceValue(exotic),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
    assert.throws(
      () => invarianceRoot(exotic),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
  }
});
