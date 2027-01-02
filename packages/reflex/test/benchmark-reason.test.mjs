import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
  validateReflexBenchmarkSplitPlanV1,
} from '../dist/index.js';

const validTasks = [
  { id: 't-1', family: 'a', query: 'one' },
  { id: 't-2', family: 'a', query: 'two' },
  { id: 't-3', family: 'b', query: 'three' },
  { id: 't-4', family: 'b', query: 'four' },
  { id: 't-5', family: 'c', query: 'five' },
];

test('assignReflexBenchmarkSplitsV1 and validateReflexBenchmarkDatasetEnvelopeV1 name which task or field failed', () => {
  assert.throws(
    () => assignReflexBenchmarkSplitsV1('not-array'),
    /Reflex benchmark tasks require IDs, families, and queries\. tasks must be an array\./
  );
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([null]),
    /Reflex benchmark tasks require IDs, families, and queries\. tasks\[0\] must be an object\./
  );
  assert.throws(
    () =>
      assignReflexBenchmarkSplitsV1([
        { id: 't-1', family: 'a', query: 'one' },
        { id: '', family: 'a', query: 'two' },
      ]),
    /Reflex benchmark tasks require IDs, families, and queries\. tasks\[1\]\.id must be a non-empty string\./
  );
  assert.throws(
    () =>
      assignReflexBenchmarkSplitsV1([{ id: 't-1', family: ' ', query: 'one' }]),
    /Reflex benchmark tasks require IDs, families, and queries\. tasks\[0\]\.family must be a non-empty string\./
  );
  assert.throws(
    () =>
      assignReflexBenchmarkSplitsV1([{ id: 't-1', family: 'a', query: '' }]),
    /Reflex benchmark tasks require IDs, families, and queries\. tasks\[0\]\.query must be a non-empty string\./
  );
  assert.throws(
    () =>
      assignReflexBenchmarkSplitsV1([
        { id: 't-1', family: 'a', query: 'one' },
        { id: 't-1', family: 'b', query: 'two' },
      ]),
    /Reflex benchmark task IDs must be unique\. tasks\[1\]\.id \(t-1\) is duplicated\./
  );

  assert.throws(
    () => validateReflexBenchmarkDatasetEnvelopeV1(null),
    /Invalid Reflex benchmark dataset envelope schema\. envelope must be an object\./
  );
  assert.throws(
    () => validateReflexBenchmarkDatasetEnvelopeV1({ schema: 'wrong' }),
    /Invalid Reflex benchmark dataset envelope schema\. schema must be "knolo\.reflex\.benchmark-dataset\/v1"\./
  );
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1({
        schema: 'knolo.reflex.benchmark-dataset/v1',
        kind: 'synthetic-test',
        taskType: 'intent-classification',
        tasks: [
          { id: 't-1', family: 'a', query: 'one', expectedIntent: 'ok' },
          { id: 't-2', family: 'a', query: 'two' },
        ],
      }),
    /Intent-classification datasets require expectedIntent on every task\. tasks\[1\] is missing expectedIntent\./
  );
});

test('validateReflexBenchmarkSplitPlanV1 names which split plan, count, or digest field failed', () => {
  const plan = assignReflexBenchmarkSplitsV1(validTasks);

  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1(null),
    /Invalid Reflex benchmark split plan\. split plan must be an object\./
  );
  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1({ ...plan, schema: 'bad' }),
    /Invalid Reflex benchmark split plan\. schema must be "knolo\.reflex\.benchmark-splits\/v1"\./
  );
  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1({ ...plan, tasks: 'bad' }),
    /Invalid Reflex benchmark split plan\. tasks must be an array\./
  );
  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1({ ...plan, counts: null }),
    /Invalid Reflex benchmark split counts\. counts must be an object\./
  );
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({
        ...plan,
        counts: { ...plan.counts, development: -1 },
      }),
    /Invalid Reflex benchmark split counts\. counts\.development must be a non-negative safe integer\./
  );
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({
        ...plan,
        counts: { ...plan.counts, test: plan.counts.test + 1 },
      }),
    /Reflex benchmark split counts do not match tasks\. Sum of counts \(6\) != tasks\.length \(5\)\./
  );
  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1({ ...plan, taskDigest: 'bad' }),
    /Invalid Reflex benchmark split digests\. taskDigest must be a sha256 digest\./
  );
  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1({ ...plan, splitDigest: 'bad' }),
    /Invalid Reflex benchmark split digests\. splitDigest must be a sha256 digest\./
  );
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({
        ...plan,
        splitDigest: `sha256-${'0'.repeat(64)}`,
      }),
    /Reflex benchmark split plan digest mismatch\. splitDigest does not match the assigned splits\./
  );
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({
        ...plan,
        counts: {
          calibration: plan.counts.calibration - 1,
          development: plan.counts.development + 1,
          test: plan.counts.test,
        },
      }),
    /Reflex benchmark split counts do not match task splits\. counts\.calibration is /
  );
});

test('benchmark validators fail closed on revoked proxies, throwing traps, and -0 array lengths', () => {
  const plan = assignReflexBenchmarkSplitsV1(validTasks);
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedArr = Proxy.revocable([], {});
  revokedArr.revoke();

  assert.throws(
    () => assignReflexBenchmarkSplitsV1(revokedArr.proxy),
    /Reflex benchmark tasks require IDs, families, and queries\. tasks must be an array\./
  );
  const negZeroTasks = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(negZeroTasks),
    /Reflex benchmark tasks require IDs, families, and queries\. tasks must be an array\./
  );
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([revokedObj.proxy]),
    /Reflex benchmark tasks require IDs, families, and queries\. tasks\[0\] must be an object\./
  );
  const throwingTask = new Proxy(
    { id: 't-1', family: 'a', query: 'one' },
    {
      ownKeys() {
        throw new TypeError('task-ownKeys-boom');
      },
    }
  );
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([throwingTask]),
    /Reflex benchmark tasks require IDs, families, and queries\. tasks\[0\] must be an object\./
  );

  assert.throws(
    () => validateReflexBenchmarkDatasetEnvelopeV1(revokedObj.proxy),
    /Invalid Reflex benchmark dataset envelope schema\. envelope must be an object\./
  );
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1({
        schema: 'knolo.reflex.benchmark-dataset/v1',
        kind: 'synthetic-test',
        tasks: revokedArr.proxy,
      }),
    /Benchmark dataset envelope requires a tasks array\./
  );

  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1(revokedObj.proxy),
    /Invalid Reflex benchmark split plan\. split plan must be an object\./
  );
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({ ...plan, tasks: revokedArr.proxy }),
    /Invalid Reflex benchmark split plan\. tasks must be an array\./
  );
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({ ...plan, counts: revokedObj.proxy }),
    /Invalid Reflex benchmark split counts\. counts must be an object\./
  );
  const throwingCounts = new Proxy(plan.counts, {
    ownKeys() {
      throw new TypeError('counts-ownKeys-boom');
    },
  });
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({ ...plan, counts: throwingCounts }),
    /Invalid Reflex benchmark split counts\. counts must be an object\./
  );
});
