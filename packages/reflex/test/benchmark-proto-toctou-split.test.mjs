import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
  validateReflexBenchmarkSplitPlanV1,
} from '../dist/index.js';

const withProto = (obj, value = { polluted: true }) =>
  JSON.parse(
    `${JSON.stringify(obj).slice(0, -1)},"__proto__":${JSON.stringify(value)}}`
  );

function validEnvelope(tasks) {
  return {
    schema: 'knolo.reflex.benchmark-dataset/v1',
    kind: 'public-seed',
    tasks,
  };
}

test('benchmark snapshot rejects own __proto__ keys at top level, nested objects, and arrays', () => {
  const baseTask = {
    id: 't-1',
    family: 'support',
    query: 'how do I cancel?',
    expectation: { mode: 'answer', requiredTerms: ['cancel'] },
  };
  const plan = assignReflexBenchmarkSplitsV1([baseTask]);
  validateReflexBenchmarkSplitPlanV1(plan);

  // Top-level own __proto__ on input task and on validated split plan task.
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([withProto(baseTask)]),
    /__proto__/
  );
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1(
        validEnvelope([withProto(baseTask)])
      ),
    /__proto__/
  );
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({
        ...plan,
        tasks: [withProto(plan.tasks[0])],
      }),
    /__proto__/
  );

  // Nested object own __proto__.
  const nestedProtoTask = {
    ...baseTask,
    expectation: withProto(baseTask.expectation),
  };
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([nestedProtoTask]),
    /__proto__/
  );
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({
        ...plan,
        tasks: [
          {
            ...plan.tasks[0],
            expectation: withProto(plan.tasks[0].expectation),
          },
        ],
      }),
    /__proto__/
  );

  // Nested array own __proto__ (non-enumerable as well as enumerable).
  const protoArray = ['cancel'];
  Object.defineProperty(protoArray, '__proto__', {
    value: { injected: true },
    enumerable: false,
    configurable: true,
  });
  assert.throws(
    () =>
      assignReflexBenchmarkSplitsV1([
        {
          ...baseTask,
          expectation: { mode: 'answer', requiredTerms: protoArray },
        },
      ]),
    /__proto__/
  );

  // Outer tasks array with own __proto__.
  const protoTasks = [baseTask];
  Object.defineProperty(protoTasks, '__proto__', {
    value: { injected: true },
    enumerable: true,
    configurable: true,
  });
  assert.throws(() => assignReflexBenchmarkSplitsV1(protoTasks), /__proto__/);
});

test('benchmark snapshot reads nested getters once, isolates mutations, and skips Object.prototype setters', () => {
  let termReads = 0;
  let modeReads = 0;
  const requiredTerms = [];
  Object.defineProperty(requiredTerms, 0, {
    enumerable: true,
    get() {
      termReads += 1;
      return termReads === 1 ? 'refund' : 'tampered';
    },
  });
  const expectation = { requiredTerms, label: 'v1' };
  Object.defineProperty(expectation, 'mode', {
    enumerable: true,
    get() {
      modeReads += 1;
      return modeReads === 1 ? 'answer' : 'abstain';
    },
  });
  const extraBytes = new Uint8Array([1, 2, 3]);
  const task = {
    id: 't-1',
    family: 'billing',
    query: 'refund please',
    expectation,
    extraBytes,
  };

  Object.defineProperty(task.expectation, '__knoloBenchmarkSetterProbe__', {
    value: 'safe',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  let protoSetterCalls = 0;
  Object.defineProperty(Object.prototype, '__knoloBenchmarkSetterProbe__', {
    configurable: true,
    set() {
      protoSetterCalls += 1;
    },
  });
  try {
    const plan = assignReflexBenchmarkSplitsV1([task]);
    assert.equal(modeReads, 1);
    assert.equal(termReads, 1);
    assert.equal(protoSetterCalls, 0);
    assert.equal(plan.tasks[0].expectation.mode, 'answer');
    assert.deepEqual(plan.tasks[0].expectation.requiredTerms, ['refund']);

    // Mutating caller nested containers after assignment does not affect the returned plan.
    requiredTerms.push('late-mutation');
    expectation.label = 'mutated';
    extraBytes[0] = 99;
    assert.deepEqual(plan.tasks[0].expectation.requiredTerms, ['refund']);
    assert.equal(plan.tasks[0].expectation.label, 'v1');
    assert.equal(plan.tasks[0].extraBytes[0], 1);
    validateReflexBenchmarkSplitPlanV1(plan);
  } finally {
    delete Object.prototype.__knoloBenchmarkSetterProbe__;
  }
});

test('benchmark snapshot rejects sparse nested arrays, length mutation, cycles, deep nesting, pre-set split, and own undefined', () => {
  // Huge sparse nested array fails fast without pre-allocating length.
  const hugeSparse = [];
  hugeSparse[50_000_000] = 'late';
  const started = performance.now();
  assert.throws(
    () =>
      assignReflexBenchmarkSplitsV1([
        {
          id: 't-1',
          family: 'a',
          query: 'q',
          expectation: { mode: 'answer', requiredTerms: hugeSparse },
        },
      ]),
    /must not be sparse/
  );
  assert.ok(performance.now() - started < 500);

  // Mid-iteration length mutation on nested array is rejected.
  const mutatingTerms = ['a'];
  Object.defineProperty(mutatingTerms, 0, {
    enumerable: true,
    get() {
      mutatingTerms.push('b');
      return 'a';
    },
  });
  assert.throws(
    () =>
      assignReflexBenchmarkSplitsV1([
        {
          id: 't-1',
          family: 'a',
          query: 'q',
          expectation: { mode: 'answer', requiredTerms: mutatingTerms },
        },
      ]),
    /must not be sparse/
  );

  // Circular reference is rejected explicitly.
  const cyclic = { id: 't-1', family: 'a', query: 'q' };
  cyclic.self = cyclic;
  assert.throws(() => assignReflexBenchmarkSplitsV1([cyclic]), /circular/);

  // Excessive nesting is rejected explicitly.
  let deep = { leaf: 1 };
  for (let i = 0; i < 40; i += 1) {
    deep = { child: deep };
  }
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1(
        validEnvelope([{ id: 't-1', family: 'a', query: 'q', deep }])
      ),
    /nesting exceeds/
  );

  // Input tasks carrying an own split property are rejected before breaking round-trip digests.
  assert.throws(
    () =>
      assignReflexBenchmarkSplitsV1([
        { id: 't-1', family: 'a', query: 'q', split: 'test' },
      ]),
    /must not include a split field/
  );
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1(
        validEnvelope([
          { id: 't-1', family: 'a', query: 'q', split: 'calibration' },
        ])
      ),
    /must not include a split field/
  );

  // Own undefined values on task records and nested structures are rejected consistently with canonicalCbor.
  assert.throws(
    () =>
      assignReflexBenchmarkSplitsV1([
        { id: 't-1', family: 'a', query: 'q', expectedIntent: undefined },
      ]),
    /must not contain undefined/
  );
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1(
        validEnvelope([
          { id: 't-1', family: 'a', query: 'q', expectedIntent: undefined },
        ])
      ),
    /must not contain undefined/
  );
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1(
        validEnvelope([
          {
            id: 't-1',
            family: 'a',
            query: 'q',
            expectation: { mode: 'answer', requiredTerms: [undefined] },
          },
        ])
      ),
    /must not contain undefined/
  );
});
