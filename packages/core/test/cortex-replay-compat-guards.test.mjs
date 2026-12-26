import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { replayHashBeforeSortedPlans } from '../dist/cortex/replay_compat.js';

test('replayHashBeforeSortedPlans returns undefined on non-plain or exotic receipt and plan inputs', () => {
  assert.equal(replayHashBeforeSortedPlans(null), undefined);
  assert.equal(replayHashBeforeSortedPlans({}), undefined);
  assert.equal(replayHashBeforeSortedPlans({ plan: null }), undefined);
  assert.equal(
    replayHashBeforeSortedPlans({ plan: { analyzer: null } }),
    undefined
  );
  const stripped = new WeakRef({});
  Object.setPrototypeOf(stripped, Object.prototype);
  Object.assign(stripped, { plan: { version: 4 } });
  assert.equal(replayHashBeforeSortedPlans(stripped), undefined);
  const crossMap = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(crossMap, Object.prototype);
  Object.assign(crossMap, { version: 4 });
  assert.equal(replayHashBeforeSortedPlans({ plan: crossMap }), undefined);
});
