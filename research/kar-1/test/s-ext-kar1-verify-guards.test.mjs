import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { evaluate } from '../dist/evaluate.js';
import { verify } from '../dist/verify.js';

test('verify fails closed on null, non-plain, exotic, circular, sparse, -0, and throwing-getter claimed results', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const baseline = evaluate(null, null, 'q', null);
    assert.deepEqual(verify(null, null, 'q', null, baseline), {
      ok: true,
      reason: '',
    });

    const nullProtoBaseline = Object.assign(Object.create(null), baseline);
    assert.deepEqual(verify(null, null, 'q', null, nullProtoBaseline), {
      ok: true,
      reason: '',
    });

    const strippedErr = Object.assign(
      Object.setPrototypeOf(new Error('x'), null),
      baseline
    );
    const tagSpoofedErr = Object.assign(
      Object.defineProperty(
        Object.setPrototypeOf(new Error('y'), null),
        Symbol.toStringTag,
        { value: 'Object', configurable: true }
      ),
      baseline
    );
    const crossRealmErr = Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new Error("z"), null)'),
      baseline
    );
    const crossRealmWeakRef = Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      baseline
    );
    const crossRealmFR = Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
      ),
      baseline
    );
    const crossRealmRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );
    Object.assign(crossRealmRejected, baseline);

    const argsObj = Object.assign(
      (function () {
        return arguments;
      })(1),
      baseline
    );
    class CustomResult {
      constructor() {
        Object.assign(this, baseline);
      }
    }

    const { proxy: revokedClaimed, revoke: revokeClaimed } = Proxy.revocable(
      baseline,
      {}
    );
    revokeClaimed();
    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const strippedExotics = [
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), baseline),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        baseline
      ),
      Object.assign(Object.setPrototypeOf(Promise.resolve(1), null), baseline),
      Object.assign(Object.setPrototypeOf(rejected, null), baseline),
      Object.assign(Object.setPrototypeOf(new Date(), null), baseline),
      Object.assign(Object.setPrototypeOf(new Map(), null), baseline),
      Object.assign(Object.setPrototypeOf(new Set(), null), baseline),
      Object.assign(Object.setPrototypeOf(new WeakMap(), null), baseline),
      Object.assign(Object.setPrototypeOf(new WeakSet(), null), baseline),
      Object.assign(Object.setPrototypeOf(/re/, null), baseline),
      Object.assign(Object.setPrototypeOf(new Uint8Array(1), null), baseline),
      Object.assign(Object.setPrototypeOf(new ArrayBuffer(1), null), baseline),
      Object.assign(
        Object.setPrototypeOf(new DataView(new ArrayBuffer(1)), null),
        baseline
      ),
      Object.assign(Object.setPrototypeOf(new Number(1), null), baseline),
      Object.assign(Object.setPrototypeOf(new String('a'), null), baseline),
      Object.assign(Object.setPrototypeOf(new Boolean(true), null), baseline),
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.test'), null),
        baseline
      ),
      Object.assign(
        Object.setPrototypeOf(
          new URL('https://example.test'),
          Object.prototype
        ),
        baseline
      ),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), null),
        baseline
      ),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
        baseline
      ),
      Object.assign(
        Object.setPrototypeOf(new DOMException('d'), null),
        baseline
      ),
    ];

    for (const badClaimed of [
      null,
      undefined,
      'PLAN_INVALID',
      [],
      Object.assign(new Date(), baseline),
      new CustomResult(),
      Object.create({ status: 'PLAN_INVALID' }),
      strippedErr,
      tagSpoofedErr,
      crossRealmErr,
      crossRealmWeakRef,
      crossRealmFR,
      crossRealmRejected,
      argsObj,
      revokedClaimed,
      ...strippedExotics,
    ]) {
      const res = verify(null, null, 'q', null, badClaimed);
      assert.equal(res.ok, false);
      assert.match(res.reason, /plain object/);
    }

    const missingStatus = {};
    const resMissing = verify(null, null, 'q', null, missingStatus);
    assert.equal(resMissing.ok, false);
    assert.match(resMissing.reason, /own string status/);

    const negZeroDecision = {
      ...baseline,
      decision: { ...baseline.decision, cardinality: -0 },
    };
    assert.equal(verify(null, null, 'q', null, negZeroDecision).ok, false);

    const nestedExotic = {
      ...baseline,
      roots: Object.assign(
        Object.setPrototypeOf(new WeakRef({}), null),
        baseline.roots
      ),
    };
    assert.equal(verify(null, null, 'q', null, nestedExotic).ok, false);

    const sparse10m = new Array(10_000_000);
    const sparseTail = [];
    sparseTail[10_000_000] = 'e1';
    const t0 = Date.now();
    assert.equal(
      verify(null, null, 'q', null, { ...baseline, evidenceIds: sparse10m }).ok,
      false
    );
    assert.equal(
      verify(null, null, 'q', null, { ...baseline, evidenceIds: sparseTail })
        .ok,
      false
    );
    assert.equal(verify(sparse10m, null, 'q', null, baseline).ok, false);
    assert.equal(verify(null, sparseTail, 'q', null, baseline).ok, false);
    assert.equal(verify(null, null, 'q', sparse10m, baseline).ok, false);
    assert.ok(Date.now() - t0 < 500, 'sparse 10M rejection must be O(1)');

    const circular = { status: 'PLAN_INVALID' };
    circular.self = circular;
    assert.equal(verify(null, null, 'q', null, circular).ok, false);

    const throwingGetter = {};
    Object.defineProperty(throwingGetter, 'status', {
      enumerable: true,
      get() {
        const hostileErr = new Error('trap');
        Object.defineProperty(hostileErr, 'message', {
          get() {
            throw new Error('nested-trap');
          },
        });
        throw hostileErr;
      },
    });
    assert.equal(verify(null, null, 'q', null, throwingGetter).ok, false);

    let statusReads = 0;
    const toctouClaimed = { ...baseline };
    Object.defineProperty(toctouClaimed, 'status', {
      enumerable: true,
      get() {
        statusReads += 1;
        return statusReads === 1 ? baseline.status : 'SATISFIED';
      },
    });
    assert.equal(verify(null, null, 'q', null, toctouClaimed).ok, true);
    assert.equal(statusReads, 1);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
