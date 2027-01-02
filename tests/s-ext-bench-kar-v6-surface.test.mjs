import test from 'node:test';
import assert from 'node:assert/strict';
import { median, runBench, time } from '../scripts/bench-kar-v6-surface.mjs';

test('median averages the two middle elements for even-length inputs and rejects malformed inputs', () => {
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([10, 2, 8, 4]), 6);
  assert.equal(median([5, 1, 9]), 5);
  assert.equal(median([Number.MAX_VALUE, Number.MAX_VALUE]), Number.MAX_VALUE);
  assert.throws(() => median([]), RangeError);
  assert.throws(() => median('not-array'), RangeError);
  assert.throws(() => median([1, Number.NaN, 3]), RangeError);
  assert.throws(() => median([1, Number.POSITIVE_INFINITY]), RangeError);
  assert.throws(() => median([-0]), RangeError);
  assert.throws(() => median([1, -0]), RangeError);

  const sparse = new Array(2);
  sparse[0] = 1;
  assert.throws(() => median(sparse), TypeError);

  const hugeSparse = new Array(10_000_000);
  assert.throws(() => median(hugeSparse), TypeError);
});

test('median guards revoked Proxies, throwing traps, -0 length, mutating length, and exotic inputs', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rev = Proxy.revocable([1, 2], {});
    rev.revoke();
    assert.throws(() => median(rev.proxy), RangeError);

    const throwingLen = new Proxy([1], {
      get(target, prop, receiver) {
        if (prop === 'length') throw new Error('boom-len');
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(() => median(throwingLen), TypeError);

    const negZeroLen = new Proxy([1], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(() => median(negZeroLen), RangeError);

    const throwingElem = [1];
    Object.defineProperty(throwingElem, 0, {
      enumerable: true,
      get() {
        throw new Error('boom-elem');
      },
    });
    assert.throws(() => median(throwingElem), TypeError);

    const mutating = [1, 2];
    Object.defineProperty(mutating, 1, {
      enumerable: true,
      get() {
        mutating.push(3);
        return 2;
      },
    });
    assert.throws(() => median(mutating), TypeError);

    const rejected = Promise.reject(new Error('nope'));
    rejected.catch(() => {});
    const exotics = [
      new Date(),
      new Map(),
      new Set(),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      rejected,
      Object.setPrototypeOf(new Error('x'), null),
    ];
    for (const exotic of exotics) {
      assert.throws(() => median(exotic), RangeError);
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('time and runBench validate counts/samples including -0 and return finite SATISFIED output', () => {
  assert.throws(() => time('not-fn', 2), TypeError);
  assert.throws(() => time(() => 1, 0), RangeError);
  assert.throws(() => time(() => 1, -0), RangeError);
  assert.throws(() => time(() => -0, 1), RangeError);
  assert.throws(() => time(() => -1, 1), RangeError);
  assert.throws(() => time(() => Number.NaN, 1), RangeError);
  assert.throws(() => runBench(0), RangeError);
  assert.throws(() => runBench(-0), RangeError);

  const out = runBench(2);
  assert.equal(out.reps, 2);
  assert.equal(out.status, 'SATISFIED');
  assert.equal(Number.isFinite(out.compileMs), true);
  assert.equal(Number.isFinite(out.sessionMs), true);
  assert.equal(Number.isFinite(out.warmEvalMs), true);
  assert.equal(Number.isFinite(out.coldVerifyMs), true);
});
