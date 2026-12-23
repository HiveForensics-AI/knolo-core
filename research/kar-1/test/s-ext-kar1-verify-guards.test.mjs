import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate } from '../dist/evaluate.js';
import { verify } from '../dist/verify.js';

test('verify fails closed on null, non-plain, exotic, circular, and throwing-getter claimed results', () => {
  const baseline = evaluate(null, null, 'q', null);
  assert.deepEqual(verify(null, null, 'q', null, baseline), { ok: true, reason: '' });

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
  const argsObj = Object.assign(
    (function () {
      return arguments;
    })(1),
    baseline
  );

  const { proxy: revokedClaimed, revoke: revokeClaimed } = Proxy.revocable(
    baseline,
    {}
  );
  revokeClaimed();
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    baseline
  );
  const strippedRegistry = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    baseline
  );
  const strippedPromise = Object.assign(
    Object.setPrototypeOf(Promise.resolve(1), null),
    baseline
  );

  for (const badClaimed of [
    null,
    undefined,
    'PLAN_INVALID',
    [],
    Object.assign(new Date(), baseline),
    strippedErr,
    tagSpoofedErr,
    argsObj,
    revokedClaimed,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
  ]) {
    const res = verify(null, null, 'q', null, badClaimed);
    assert.equal(res.ok, false);
    assert.match(res.reason, /plain object/);
  }

  const inheritedStatus = Object.create({ status: 'PLAN_INVALID' });
  const resInherited = verify(null, null, 'q', null, inheritedStatus);
  assert.equal(resInherited.ok, false);
  assert.match(resInherited.reason, /own string status/);

  const circular = { status: 'PLAN_INVALID' };
  circular.self = circular;
  const resCircular = verify(null, null, 'q', null, circular);
  assert.equal(resCircular.ok, false);

  const throwingGetter = {};
  Object.defineProperty(throwingGetter, 'status', {
    enumerable: true,
    get() {
      throw new Error('trap');
    },
  });
  const resThrow = verify(null, null, 'q', null, throwingGetter);
  assert.equal(resThrow.ok, false);
});
