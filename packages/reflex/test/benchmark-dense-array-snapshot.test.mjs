import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
  validateReflexBenchmarkSplitPlanV1,
} from '../dist/index.js';

function makeTask(index = 1) {
  return {
    id: `t-${index}`,
    family: 'fam-a',
    query: `query ${index}`,
  };
}

test('benchmark array snapshotting rejects invalid Proxy lengths, -0, and revoked Proxies without RangeError or TypeError', () => {
  for (const badLength of [-0, -1, 1.5, '2', Number.NaN, Infinity, 2 ** 32]) {
    const proxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLength;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => assignReflexBenchmarkSplitsV1(proxy),
      (err) =>
        err instanceof Error &&
        !(err instanceof RangeError) &&
        /tasks require IDs, families, and queries/.test(err.message)
    );
    assert.throws(
      () =>
        validateReflexBenchmarkDatasetEnvelopeV1({
          schema: 'knolo.reflex.benchmark-dataset/v1',
          kind: 'public-seed',
          tasks: proxy,
        }),
      (err) =>
        err instanceof Error &&
        !(err instanceof RangeError) &&
        /tasks require IDs, families, and queries/.test(err.message)
    );
  }

  const throwingLengthProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new TypeError('length trap boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(throwingLengthProxy),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /tasks require IDs, families, and queries/.test(err.message)
  );

  const { proxy: revokedTasks, revoke } = Proxy.revocable([makeTask(1)], {});
  revoke();
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(revokedTasks),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /tasks require IDs, families, and queries/.test(err.message)
  );
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1({
        schema: 'knolo.reflex.benchmark-dataset/v1',
        kind: 'public-seed',
        tasks: revokedTasks,
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /requires a tasks array/.test(err.message)
  );

  const plan = assignReflexBenchmarkSplitsV1([makeTask(1)]);
  assert.throws(
    () => validateReflexBenchmarkSplitPlanV1({ ...plan, tasks: revokedTasks }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Invalid Reflex benchmark split plan/.test(err.message)
  );
});

test('benchmark array snapshotting rejects huge sparse arrays, mid-loop mutation, and throwing traps cleanly', () => {
  const hugeSparse = [];
  hugeSparse.length = 2 ** 32 - 1;
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(hugeSparse),
    /must not be sparse/
  );

  const hugeProxySparse = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 2 ** 32 - 1;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1({
        schema: 'knolo.reflex.benchmark-dataset/v1',
        kind: 'public-seed',
        tasks: hugeProxySparse,
      }),
    /must not be sparse/
  );

  // Mid-loop length oscillation (2 -> 1 -> 2) must fail closed during iteration.
  let oscillationReads = 0;
  const oscillatingProxy = new Proxy([makeTask(1), makeTask(2)], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        oscillationReads += 1;
        return oscillationReads === 2 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(oscillatingProxy),
    /must not be sparse/
  );

  // Post-loop length change on empty Proxy must fail closed.
  let lenReads = 0;
  const unstableEmpty = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : 1;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(unstableEmpty),
    /must not be sparse/
  );

  // Throwing descriptor trap must fail with sparse error rather than raw trap error.
  const throwingDesc = new Proxy([makeTask(1)], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') throw new TypeError('descriptor trap boom');
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(
    () => assignReflexBenchmarkSplitsV1(throwingDesc),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /must not be sparse/.test(err.message)
  );
});
