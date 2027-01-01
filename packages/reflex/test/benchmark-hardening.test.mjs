import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
  validateReflexBenchmarkDatasetV1,
  validateReflexBenchmarkSplitPlanV1,
} from '../dist/index.js';

function makeTasks(count = 10) {
  return Array.from({ length: count }, (_, index) => ({
    id: `t-${String(index + 1).padStart(3, '0')}`,
    family: `fam-${index % 5}`,
    query: `query ${index + 1}`,
  }));
}

test('validateReflexBenchmarkSplitPlanV1 blocks inherited counts, toJSON split spoofing, -0 counts, and inherited plan fields', () => {
  const plan = assignReflexBenchmarkSplitsV1(makeTasks(10));

  // 1) Inherited split counts paired with 3 bogus own keys must fail closed.
  const forgedCounts = Object.assign(Object.create(plan.counts), {
    x: 1,
    y: 2,
    z: 3,
  });
  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1({ ...plan, counts: forgedCounts }),
    /split counts/
  );

  // 2) Non-enumerable toJSON() masking a tampered task.split must fail closed.
  const tamperedTasks = plan.tasks.map((task, index) => {
    if (index !== 0) return task;
    const tampered = {
      ...task,
      split: task.split === 'calibration' ? 'test' : 'calibration',
    };
    Object.defineProperty(tampered, 'toJSON', {
      enumerable: false,
      value: () => task,
    });
    return tampered;
  });
  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1({ ...plan, tasks: tamperedTasks }),
    /split plan digest mismatch/
  );

  // 3) -0 and unsafe integers in counts must fail closed.
  const twoTaskPlan = assignReflexBenchmarkSplitsV1(makeTasks(2));
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({
        ...twoTaskPlan,
        counts: { calibration: 2, development: -0, test: -0 },
      }),
    /split counts/
  );

  // 4) Prototype-inherited plan fields must fail closed.
  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1(Object.create(plan)),
    /Invalid Reflex benchmark split plan/
  );
});

test('validateReflexBenchmarkDatasetV1 closes getter TOCTOU, null options crash, and inherited minimumTasks bypass', () => {
  const smallPlan = assignReflexBenchmarkSplitsV1(makeTasks(10));

  // 1) Getter flipping tasks/counts after split-plan check cannot bypass the 500-task floor.
  let tasksReads = 0;
  let countsReads = 0;
  const toctouPlan = {
    schema: smallPlan.schema,
    taskDigest: smallPlan.taskDigest,
    splitDigest: smallPlan.splitDigest,
  };
  Object.defineProperty(toctouPlan, 'tasks', {
    enumerable: true,
    get() {
      tasksReads += 1;
      return tasksReads === 1 ? smallPlan.tasks : new Array(500);
    },
  });
  Object.defineProperty(toctouPlan, 'counts', {
    enumerable: true,
    get() {
      countsReads += 1;
      return countsReads === 1
        ? smallPlan.counts
        : { calibration: 300, development: 100, test: 100 };
    },
  });
  assert.throws(
    () => validateReflexBenchmarkDatasetV1(toctouPlan),
    /requires at least 500 tasks/
  );
  assert.equal(tasksReads, 1);
  assert.equal(countsReads, 1);

  // 2) null options must throw an explicit validation error (not TypeError).
  assert.throws(
    () => validateReflexBenchmarkDatasetV1(smallPlan, null),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );

  // 3) Inherited minimumTasks must not bypass the 500-task production floor.
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetV1(
        smallPlan,
        Object.create({ minimumTasks: 1 })
      ),
    /requires at least 500 tasks/
  );

  // 4) Unsafe integer minimumTasks must fail closed.
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetV1(smallPlan, {
        minimumTasks: Number.MAX_SAFE_INTEGER + 1,
      }),
    /positive integer/
  );
});

test('assignReflexBenchmarkSplitsV1 and envelope validation reject sparse arrays, inherited task fields, and getter multi-reads', () => {
  // Sparse tasks rejected with explicit error (not raw TypeError or CBOR crash).
  const sparse = makeTasks(3);
  delete sparse[0];
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(sparse),
    /must not be sparse/
  );
  const plan = assignReflexBenchmarkSplitsV1(makeTasks(3));
  const sparsePlanTasks = plan.tasks.slice();
  delete sparsePlanTasks[0];
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({ ...plan, tasks: sparsePlanTasks }),
    /must not be sparse/
  );

  // Inherited task fields fail closed instead of dropping properties during spread.
  const inheritedTask = Object.create({
    id: 't-1',
    family: 'a',
    query: 'one',
  });
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([inheritedTask]),
    /require IDs, families, and queries/
  );
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1({
        schema: 'knolo.reflex.benchmark-dataset/v1',
        kind: 'public-seed',
        tasks: [inheritedTask],
      }),
    /require IDs, families, and queries/
  );

  // Single-read of source fields and task fields in envelope validation and split assignment.
  let sourceIdReads = 0;
  const source = { revision: '2026-12-18', owner: 'knolo' };
  Object.defineProperty(source, 'id', {
    enumerable: true,
    get() {
      sourceIdReads += 1;
      return sourceIdReads === 1 ? 'src-1' : 123;
    },
  });
  let intentReads = 0;
  const intentTask = { id: 't-1', family: 'a', query: 'one' };
  Object.defineProperty(intentTask, 'expectedIntent', {
    enumerable: true,
    get() {
      intentReads += 1;
      return intentReads === 1 ? 'refund' : 123;
    },
  });
  assert.doesNotThrow(() =>
    validateReflexBenchmarkDatasetEnvelopeV1({
      schema: 'knolo.reflex.benchmark-dataset/v1',
      kind: 'production',
      taskType: 'intent-classification',
      source,
      tasks: [intentTask],
    })
  );
  assert.equal(sourceIdReads, 1);
  assert.equal(intentReads, 1);

  let queryReads = 0;
  const toctouTask = { id: 't-1', family: 'a' };
  Object.defineProperty(toctouTask, 'query', {
    enumerable: true,
    get() {
      queryReads += 1;
      return queryReads === 1 ? 'stable query' : 'tampered query';
    },
  });
  const assigned = assignReflexBenchmarkSplitsV1([toctouTask]);
  assert.equal(queryReads, 1);
  assert.equal(assigned.tasks[0].query, 'stable query');
  validateReflexBenchmarkSplitPlanV1(assigned);
});
