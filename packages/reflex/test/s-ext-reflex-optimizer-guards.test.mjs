import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  enumerateReflexMRSSubsetsV1,
  optimizeMinimumReflexSetV1,
  validateReflexMRSProblemV1,
} from '../dist/optimizer.js';

const baseFields = {
  atoms: [{ id: 'a', tokenCost: 5, contribution: 2 }],
  intercept: 0,
  successThreshold: 0.7,
};

test('optimizer rejects exotic, prototype-stripped, Web/generator, custom-class, and tag-spoofed built-ins without unhandledRejection', async () => {
  let unhandledCount = 0;
  const onUnhandled = () => {
    unhandledCount += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const strippedErr = Object.assign(new Error('x'), baseFields);
    Object.setPrototypeOf(strippedErr, null);
    const tagSpoofedErr = Object.assign(new Error('x'), baseFields, {
      [Symbol.toStringTag]: 'Object',
    });
    const reparentedDate = Object.assign(new Date(), baseFields);
    Object.setPrototypeOf(reparentedDate, Object.prototype);
    const fakeArgs = (function () {
      return Object.assign(arguments, baseFields);
    })();
    const handledRejected = Promise.reject(new Error('probe'));
    handledRejected.catch(() => {});
    // Unhandled rejected Promise must be safely rejected without triggering unhandledRejection.
    const unhandledRejected = Object.assign(
      Object.setPrototypeOf(Promise.reject(new Error('unhandled-probe')), null),
      baseFields
    );
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();

    class CustomProblem {
      constructor() {
        Object.assign(this, baseFields);
      }
    }
    function ForgedObject() {}
    Object.defineProperty(ForgedObject, 'name', { value: 'Object' });
    const forgedCtorProto = Object.create(null);
    Object.defineProperty(forgedCtorProto, 'constructor', {
      value: ForgedObject,
      enumerable: false,
    });
    const forgedObj = Object.assign(Object.create(forgedCtorProto), baseFields);
    const derivedFromDate = Object.assign(
      Object.create(new Date()),
      baseFields
    );

    const gen = (function* () {
      yield 1;
    })();
    Object.setPrototypeOf(gen, null);
    Object.assign(gen, baseFields);

    const strippedWebExotics = [
      new Map().entries(),
      new Set().values(),
      [1][Symbol.iterator](),
      'a'[Symbol.iterator](),
      'a'.matchAll(/a/g),
      new Event('x'),
      new ReadableStream(),
      new Intl.DateTimeFormat(),
      new DOMException('x'),
      new URL('https://example.com'),
      new URLSearchParams('a=1'),
      new AbortController(),
      new AbortController().signal,
      new Blob(['x']),
      new TextEncoder(),
      new TextDecoder(),
    ].map((instance) =>
      Object.assign(Object.setPrototypeOf(instance, null), baseFields)
    );

    for (const bad of [
      strippedErr,
      tagSpoofedErr,
      reparentedDate,
      fakeArgs,
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), baseFields),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        baseFields
      ),
      Object.assign(Object.setPrototypeOf(Promise.resolve(), null), baseFields),
      Object.assign(Object.setPrototypeOf(handledRejected, null), baseFields),
      unhandledRejected,
      revoked.proxy,
      new CustomProblem(),
      forgedObj,
      derivedFromDate,
      gen,
      ...strippedWebExotics,
    ]) {
      assert.throws(
        () => validateReflexMRSProblemV1(bad),
        (err) =>
          err instanceof Error &&
          !(err instanceof TypeError) &&
          /MRS atoms are required/.test(err.message)
      );
      assert.throws(
        () => optimizeMinimumReflexSetV1(bad),
        (err) =>
          err instanceof Error &&
          !(err instanceof TypeError) &&
          /MRS atoms are required/.test(err.message)
      );
    }

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandledCount, 0);

    // Plain Object.create({...}) and cross-realm plain objects are accepted.
    const inheritedPlain = Object.assign(
      Object.create({ maxSearchAtoms: 0, maxTokenCost: 0 }),
      baseFields
    );
    assert.equal(optimizeMinimumReflexSetV1(inheritedPlain).status, 'optimal');

    const crossRealmProblem = vm.runInNewContext(
      '({ atoms: [{ id: "a", tokenCost: 5, contribution: 2 }], intercept: 0, successThreshold: 0.7 })'
    );
    assert.equal(
      optimizeMinimumReflexSetV1(crossRealmProblem).status,
      'optimal'
    );

    const crossRealmClass = vm.runInNewContext(
      'new (class Foreign { constructor() { this.atoms = [{ id: "a", tokenCost: 5, contribution: 2 }]; this.intercept = 0; this.successThreshold = 0.7; } })()'
    );
    assert.throws(
      () => validateReflexMRSProblemV1(crossRealmClass),
      /MRS atoms are required/
    );

    assert.throws(
      () => validateReflexMRSProblemV1({ ...baseFields, atoms: revoked.proxy }),
      /MRS atoms are required/
    );
    assert.throws(
      () =>
        validateReflexMRSProblemV1({
          ...baseFields,
          requiredAtomIds: revoked.proxy,
        }),
      /MRS requiredAtomIds must be an array/
    );
    assert.throws(
      () =>
        validateReflexMRSProblemV1({
          ...baseFields,
          interactions: revoked.proxy,
        }),
      /MRS interactions must be an array/
    );

    const exoticAtom = Object.assign(new Map(), {
      id: 'a',
      tokenCost: 5,
      contribution: 2,
    });
    Object.setPrototypeOf(exoticAtom, Object.prototype);
    assert.throws(
      () => validateReflexMRSProblemV1({ ...baseFields, atoms: [exoticAtom] }),
      /MRS atom must be an object/
    );

    const exoticInteraction = Object.assign(new Set(), {
      atomIds: ['a', 'b'],
      contribution: 1,
    });
    Object.setPrototypeOf(exoticInteraction, Object.prototype);
    assert.throws(
      () =>
        validateReflexMRSProblemV1({
          atoms: [
            { id: 'a', tokenCost: 5, contribution: 2 },
            { id: 'b', tokenCost: 5, contribution: 2 },
          ],
          intercept: 0,
          successThreshold: 0.7,
          interactions: [exoticInteraction],
        }),
      /Invalid MRS interaction/
    );
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('optimizer reads problem and atom getters exactly once (closing TOCTOU across 2^N subset enumeration and search_limit)', () => {
  let thresholdReads = 0;
  let tokenCostReads = 0;
  let maxCostReads = 0;
  const atomA = {
    id: 'a',
    get tokenCost() {
      tokenCostReads += 1;
      return tokenCostReads === 1 ? 10 : Number.NaN;
    },
    contribution: 2,
  };
  const problem = {
    atoms: [atomA, { id: 'b', tokenCost: 20, contribution: 1 }],
    intercept: 0,
    get successThreshold() {
      thresholdReads += 1;
      return thresholdReads === 1 ? 0.8 : 0.99999;
    },
    get maxTokenCost() {
      maxCostReads += 1;
      return maxCostReads === 1 ? 15 : 0;
    },
  };

  const result = optimizeMinimumReflexSetV1(problem);
  assert.equal(result.status, 'optimal');
  assert.deepEqual(result.selectedAtomIds, ['a']);
  assert.equal(result.threshold, 0.8);
  assert.equal(thresholdReads, 1);
  assert.equal(tokenCostReads, 1);
  assert.equal(maxCostReads, 1);

  let limitThresholdReads = 0;
  const limitProblem = {
    atoms: [
      { id: 'a', tokenCost: 5, contribution: 2 },
      { id: 'b', tokenCost: 5, contribution: 2 },
    ],
    intercept: 0,
    maxSearchAtoms: 1,
    get successThreshold() {
      limitThresholdReads += 1;
      return limitThresholdReads === 1 ? 0.7 : 0.1;
    },
  };
  const limited = optimizeMinimumReflexSetV1(limitProblem);
  assert.equal(limited.status, 'search_limit');
  assert.equal(limited.threshold, 0.7);
  assert.equal(limitThresholdReads, 1);

  let enumReads = 0;
  const enumProblem = {
    atoms: [{ id: 'a', tokenCost: 10, contribution: 2 }],
    get intercept() {
      enumReads += 1;
      return enumReads === 1 ? 0 : -1000;
    },
    successThreshold: 0.8,
  };
  const enumerated = enumerateReflexMRSSubsetsV1(enumProblem);
  assert.equal(enumerated.subsets.length, 1);
  assert.equal(enumReads, 1);
});

test('optimizer rejects O(1) huge sparse arrays, 0 -> -0 mutating length, throwing getters, and mid-read revoked proxies cleanly', () => {
  const hugeSparse = new Array(10_000_000);
  const startMs = Date.now();
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...baseFields,
        atoms: hugeSparse,
      }),
    /MRS atoms must not be sparse/
  );
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...baseFields,
        requiredAtomIds: hugeSparse,
      }),
    /MRS requiredAtomIds must contain strings/
  );
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...baseFields,
        interactions: hugeSparse,
      }),
    /Invalid MRS interaction/
  );
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...baseFields,
        atoms: [
          { id: 'a', tokenCost: 5, contribution: 2, requires: hugeSparse },
        ],
      }),
    /MRS atom requires must contain strings/
  );
  assert.ok(Date.now() - startMs < 2000, 'huge sparse rejection must be O(1)');

  // 0 -> -0 mutating length Proxy must be rejected.
  let lenReads = 0;
  const mutLenArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...baseFields,
        requiredAtomIds: mutLenArr,
      }),
    /MRS requiredAtomIds must contain strings/
  );

  // Mid-read Proxy revocation produces domain Error, never raw revoked-Proxy TypeError.
  const revocable = Proxy.revocable(
    {
      atoms: [{ id: 'a', tokenCost: 5, contribution: 2 }],
      get intercept() {
        revocable.revoke();
        return 0;
      },
      successThreshold: 0.7,
    },
    {}
  );
  assert.throws(
    () => validateReflexMRSProblemV1(revocable.proxy),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /MRS success threshold/.test(err.message)
  );

  // Throwing getter on atom produces domain Error, not raw getter error.
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...baseFields,
        atoms: [
          {
            id: 'a',
            get tokenCost() {
              throw new TypeError('boom');
            },
            contribution: 2,
          },
        ],
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Invalid token cost for MRS atom: a/.test(err.message)
  );
});
