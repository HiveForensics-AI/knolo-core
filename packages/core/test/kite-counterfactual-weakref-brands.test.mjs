import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { applyChanges } from '../dist/kite/counterfactual.js';
import { KiteError } from '../dist/kite/errors.js';

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('applyChanges rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry change records', () => {
  const base = new Map([['ob-1', true]]);
  const props = { id: 'c1', obligationId: 'ob-1', kind: 'retract' };
  const exotics = [
    reparent(new WeakRef({}), Object.prototype, props),
    reparent(new WeakRef({}), null, props),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, props),
    reparent(new FinalizationRegistry(() => {}), null, props),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      props
    ),
    Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
      ),
      props
    ),
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => applyChanges(base, [exotic]),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }
});
