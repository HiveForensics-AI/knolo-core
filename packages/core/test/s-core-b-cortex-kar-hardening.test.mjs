import assert from 'node:assert/strict';
import test from 'node:test';
import { CortexError } from '../dist/cortex/errors.js';
import { evaluateCortexKar, planDigestOf } from '../dist/cortex/kar.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';

test('planDigestOf rejects prototype-stripped exotic built-ins, spoofed toStringTag, and arguments', () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  strippedError.step = 1;

  const tagSpoofedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
  });
  tagSpoofedError.step = 1;

  const protoTagSpoofedError = Object.setPrototypeOf(
    new Error('x'),
    Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
  );
  protoTagSpoofedError.step = 1;

  const argsObj = (function () {
    return arguments;
  })();

  const strippedDate = Object.setPrototypeOf(new Date(), null);
  const strippedMap = Object.setPrototypeOf(new Map(), null);
  const strippedSet = Object.setPrototypeOf(new Set(), null);
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(), null);
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedBoxed = Object.setPrototypeOf(new Number(1), null);

  for (const exotic of [
    strippedError,
    tagSpoofedError,
    protoTagSpoofedError,
    argsObj,
    strippedDate,
    strippedMap,
    strippedSet,
    strippedPromise,
    strippedWeakRef,
    strippedBoxed,
  ]) {
    assert.throws(
      () => planDigestOf(exotic),
      (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
    );
    assert.throws(
      () => planDigestOf({ nested: exotic }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
    );
    assert.throws(
      () => evaluateCortexKar(exotic, 'p'),
      (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
    );
  }

  // Custom prototypes whose parent prototype is null are rejected, while null-prototype records remain valid.
  const customNullParent = Object.assign(Object.create(Object.create(null)), {
    step: 1,
  });
  assert.throws(
    () => planDigestOf(customNullParent),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );
  const nullProtoPlan = Object.assign(Object.create(null), {
    step: 1,
    nested: Object.assign(Object.create(null), { ok: true }),
  });
  assert.equal(
    planDigestOf(nullProtoPlan),
    planDigestOf({ step: 1, nested: { ok: true } })
  );
});

test('planDigestOf bounds DAG expansion, rejects -0, huge sparse arrays, mutating arrays, and revoked proxies', () => {
  // Exponential DAG (2^24 > MAX_KAR_PLAN_NODES) must fail closed quickly.
  let dag = { leaf: 1 };
  for (let i = 0; i < 24; i += 1) {
    dag = { left: dag, right: dag };
  }
  assert.throws(
    () => planDigestOf(dag),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );

  // Reject -0
  assert.throws(
    () => planDigestOf({ x: -0 }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );

  // Huge sparse array fails immediately without hanging.
  assert.throws(
    () => planDigestOf({ list: new Array(10_000_000) }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );

  // Mid-loop array length mutation.
  const mutating = [1];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push(2);
      return 1;
    },
  });
  assert.throws(
    () => planDigestOf({ list: mutating }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );

  // Revoked Proxy and throwing getters throw CortexError instead of raw TypeError/Error.
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(
    () => planDigestOf(proxy),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );
  assert.throws(
    () => evaluateCortexKar(proxy, 'p'),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );

  const throwing = {};
  Object.defineProperty(throwing, 'k', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  assert.throws(
    () => planDigestOf(throwing),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );
});

test('planDigestOf accepts a plan that lists more than 25,000 evidence ids', () => {
  const evidenceIds = Array.from({ length: 30_000 }, (_, i) => `e${i}`);
  const plan = { version: 1, lexical: { frontier: 'F_S', evidenceIds } };
  assert.equal(planDigestOf(plan), digest(plan));

  // Every object needs the slow plain-object checks, so 25,000 is still the limit for them.
  assert.throws(
    () => planDigestOf({ witness: new Array(25_000).fill({ nodeId: 'n1' }) }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );
});
