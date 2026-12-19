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

test('assignReflexBenchmarkSplitsV1 deep-snapshots nested task fields once (anti-TOCTOU)', () => {
  let reads = 0;
  const meta = {};
  Object.defineProperty(meta, 'tag', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'stable' : 'tampered';
    },
  });
  const tasks = [
    { id: 't-001', family: 'fam-0', query: 'query 1', meta },
    ...makeTasks(4).slice(1),
  ];

  const plan = assignReflexBenchmarkSplitsV1(tasks);
  assert.equal(reads, 1);
  assert.equal(plan.tasks.find((t) => t.id === 't-001').meta.tag, 'stable');
  assert.doesNotThrow(() => validateReflexBenchmarkSplitPlanV1(plan));
});

test('benchmark task snapshots reject own __proto__ keys instead of mutating copy prototype', () => {
  const polluted = JSON.parse(
    '{"id":"t-001","family":"fam-0","query":"q1","__proto__":{"split":"calibration"}}'
  );
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([polluted]),
    /__proto__|Invalid|prototype/i
  );

  const envelope = {
    schema: 'knolo.reflex.benchmark-dataset/v1',
    kind: 'public-seed',
    tasks: [polluted],
  };
  assert.throws(
    () => validateReflexBenchmarkDatasetEnvelopeV1(envelope),
    /__proto__|Invalid|prototype/i
  );
});

test('validateReflexBenchmarkSplitPlanV1 rejects non-enumerable split counts paired with bogus enumerable keys', () => {
  const plan = assignReflexBenchmarkSplitsV1(makeTasks(10));
  const spoofedCounts = { bogusA: 1, bogusB: 2, bogusC: 3 };
  for (const split of ['calibration', 'development', 'test']) {
    Object.defineProperty(spoofedCounts, split, {
      value: plan.counts[split],
      enumerable: false,
      configurable: true,
    });
  }
  assert.throws(
    () =>
      validateReflexBenchmarkSplitPlanV1({ ...plan, counts: spoofedCounts }),
    /split counts/i
  );
});

test('assignReflexBenchmarkSplitsV1 rejects mid-loop array length mutation and revoked Proxies', () => {
  const base2 = makeTasks(3);
  let reads = 0;
  const oscillatingTasks = new Proxy(base2, {
    get(target, prop, receiver) {
      if (prop === 'length') {
        reads += 1;
        // 1st read: initial length (3), 2nd read (inside loop): 4, later reads: 3
        if (reads === 2) return 4;
        return 3;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(oscillatingTasks),
    /sparse|length|changed/i
  );

  const rev = Proxy.revocable(makeTasks(2), {});
  rev.revoke();
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(rev.proxy),
    /Reflex benchmark tasks/i
  );

  const plan = assignReflexBenchmarkSplitsV1(makeTasks(10));
  const revOpts = Proxy.revocable({}, {});
  revOpts.revoke();
  assert.throws(
    () => validateReflexBenchmarkDatasetV1(plan, revOpts.proxy),
    /options must be an object/i
  );
});

test('benchmark task snapshots reject bigint, symbol, detached Uint8Array, non-plain objects, sparse nested arrays, cycles, and excessive depth', () => {
  const baseTask = { id: 't-001', family: 'fam-0', query: 'q1' };

  assert.throws(
    () => assignReflexBenchmarkSplitsV1([{ ...baseTask, extra: 1n }]),
    /bigint|symbol|unsupported|invalid/i
  );
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([{ ...baseTask, extra: Symbol('s') }]),
    /bigint|symbol|unsupported|invalid/i
  );

  // Detached Uint8Array (Node 20+ compatible via structuredClone transfer)
  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([{ ...baseTask, blob: view }]),
    /Uint8Array|detached|invalid/i
  );

  // Spoofed Uint8Array
  assert.throws(
    () =>
      assignReflexBenchmarkSplitsV1([
        { ...baseTask, blob: Object.create(Uint8Array.prototype) },
      ]),
    /Uint8Array|plain|invalid/i
  );

  // Non-plain object (Date)
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([{ ...baseTask, when: new Date(0) }]),
    /plain|unsupported|invalid/i
  );

  // Sparse nested array
  const sparse = [1, , 3];
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([{ ...baseTask, items: sparse }]),
    /sparse|dense|invalid/i
  );

  // Cycle
  const cyclic = { ...baseTask };
  cyclic.self = cyclic;
  assert.throws(() => assignReflexBenchmarkSplitsV1([cyclic]), /cycle/i);

  // Excessive depth (> 64)
  let deep = { leaf: 1 };
  for (let i = 0; i < 70; i += 1) deep = { next: deep };
  assert.throws(
    () => assignReflexBenchmarkSplitsV1([{ ...baseTask, deep }]),
    /depth/i
  );
});

test('benchmark task snapshots reject fabricated or invalid array lengths without O(length) allocation', () => {
  const lengthProxy = (base, len) =>
    new Proxy(base, {
      get(t, prop, receiver) {
        if (prop === 'length') return len;
        return Reflect.get(t, prop, receiver);
      },
    });
  for (const len of [-1, 1.5, 2 ** 32, '0', 'evil', NaN, Symbol('len')]) {
    assert.throws(
      () => assignReflexBenchmarkSplitsV1(lengthProxy([], len)),
      /Reflex benchmark/i
    );
    const tasks = makeTasks(10);
    tasks[0] = { ...tasks[0], tags: lengthProxy([], len) };
    assert.throws(
      () => assignReflexBenchmarkSplitsV1(tasks),
      /Reflex benchmark/i
    );
  }
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(new Array(1e8)),
    /Reflex benchmark/i
  );
  const tasks = makeTasks(10);
  tasks[1] = { ...tasks[1], tags: new Array(1e8) };
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(tasks),
    /Reflex benchmark/i
  );
});
