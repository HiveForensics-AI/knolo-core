import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkSplitPlanV1,
} from '../dist/index.js';

test('benchmark helpers reject prototype-stripped and cross-realm exotic built-ins as records', () => {
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  strippedDate.id = 't1';
  strippedDate.family = 'billing';
  strippedDate.query = 'refund';
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([strippedDate]),
    /tasks require IDs, families, and queries/i
  );

  const crossRealmMap = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(crossRealmMap, Object.prototype);
  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1(crossRealmMap),
    /Invalid Reflex benchmark split plan/i
  );
});
