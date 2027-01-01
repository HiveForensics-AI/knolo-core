import assert from 'node:assert/strict';
import test from 'node:test';
import {
  asciiTokens,
  coversPlan,
  inspectCoverShape,
  selectCover,
} from '../dist/experimental/kar/cover.js';

function makePlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: {},
    depth: 1,
    cardinalityBound: 2,
    coverageMode: 'requirements',
    requirements: {
      F_S: ['r1'],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: {
      F_S: '1',
      F_O: '0',
      F_Q: '0',
      F_T: '0',
      F_A: '0',
    },
    profile: 'minimum-cover',
    asOf: '2026-06-15',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 10,
      maxCoverVisits: 64,
    },
    lexical: null,
    ...overrides,
  };
}

function makeAdmission(overrides = {}) {
  return {
    evidenceId: 'e1',
    frontier: 'F_S',
    anchorId: 'n1',
    applicable: true,
    requirements: ['r1'],
    path: [],
    ...overrides,
  };
}

test('rejects spoofed or non-intrinsic texts Maps, non-string text values, and non-string asciiTokens input', () => {
  const plan = makePlan();
  const admissions = [makeAdmission()];

  const fakeTagMap = Object.create(Map.prototype);
  Object.defineProperty(fakeTagMap, Symbol.toStringTag, { value: 'Map' });

  const revoked = Proxy.revocable(new Map([['e1', 'ok']]), {});
  revoked.revoke();

  const transparentProxy = new Proxy(new Map([['e1', 'ok']]), {});
  const throwingProxy = new Proxy(new Map(), {
    getPrototypeOf() {
      throw new Error('boom');
    },
  });

  const badMaps = [
    null,
    { get: () => 'spoof' },
    fakeTagMap,
    revoked.proxy,
    transparentProxy,
    throwingProxy,
  ];
  for (const bad of badMaps) {
    assert.throws(() => selectCover(plan, admissions, bad), /must be a Map/i);
    assert.throws(
      () => inspectCoverShape(plan, admissions, bad),
      /must be a Map/i
    );
    assert.throws(
      () => coversPlan(plan, admissions, bad, ['e1']),
      /must be a Map/i
    );
  }

  // Non-string value in a real Map fails closed instead of crashing in asciiTokens.
  assert.throws(
    () => selectCover(plan, admissions, new Map([['e1', 123]])),
    /must be strings/i
  );
  assert.throws(() => asciiTokens(123), /must be a string/i);

  // Intrinsic Map.prototype.get bypasses overridden subclass .get().
  class SpoofedMap extends Map {
    get() {
      throw new Error('override should never run');
    }
  }
  const spoofed = new SpoofedMap([['e1', 'alpha beta']]);
  assert.equal(selectCover(plan, admissions, spoofed).status, 'SATISFIED');
});

test('validates admissions strictly and snapshots getter fields exactly once', () => {
  const plan = makePlan();
  const texts = new Map([['e1', 'alpha']]);

  assert.throws(() => selectCover(plan, null, texts), /must be an array/i);

  const sparse = [];
  sparse[1] = makeAdmission();
  assert.throws(() => selectCover(plan, sparse, texts), /sparse holes/i);

  const mutating = [null];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push(makeAdmission({ evidenceId: 'e2' }));
      return makeAdmission();
    },
  });
  assert.throws(
    () => selectCover(plan, mutating, texts),
    /mutated during validation/i
  );

  const tagged = {};
  Object.defineProperty(tagged, Symbol.toStringTag, { value: 'Object' });
  const disguisedMap = Object.setPrototypeOf(new Map(), Object.prototype);
  const disguisedUint8 = Object.setPrototypeOf(
    new Uint8Array(1),
    Object.prototype
  );
  const disguisedDate = Object.setPrototypeOf(new Date(), Object.prototype);
  const disguisedRegex = Object.setPrototypeOf(/a/, Object.prototype);

  for (const bad of [
    null,
    [],
    new Error('not an admission'),
    tagged,
    disguisedMap,
    disguisedUint8,
    disguisedDate,
    disguisedRegex,
  ]) {
    assert.throws(
      () => selectCover(plan, [bad], texts),
      /must be a plain object/i
    );
  }

  // Non-frontier string cannot cause comma-delimiter collisions in nonempty maskKey.
  assert.throws(
    () =>
      selectCover(
        makePlan({ coverageMode: 'nonempty' }),
        [makeAdmission({ frontier: 'F_S,F_O' })],
        texts
      ),
    /not a valid frontier/i
  );

  assert.throws(
    () => selectCover(plan, [makeAdmission({ applicable: 'yes' })], texts),
    /must be a boolean/i
  );
  assert.throws(
    () => selectCover(plan, [makeAdmission({ evidenceId: 7 })], texts),
    /must be a string/i
  );

  const sparseReqs = [];
  sparseReqs[1] = 'r1';
  assert.throws(
    () =>
      selectCover(plan, [makeAdmission({ requirements: sparseReqs })], texts),
    /sparse holes/i
  );
  assert.throws(
    () => selectCover(plan, [makeAdmission({ requirements: [42] })], texts),
    /only strings/i
  );

  // Duplicate requirements inside one admission remain valid.
  assert.equal(
    selectCover(plan, [makeAdmission({ requirements: ['r1', 'r1'] })], texts)
      .status,
    'SATISFIED'
  );

  // Non-applicable entries skip remaining field reads.
  const skipped = {
    applicable: false,
    get evidenceId() {
      throw new Error('must not be read');
    },
  };
  assert.equal(
    selectCover(plan, [skipped], texts).status,
    'UNSATISFIED_EVIDENCE_REQUIREMENTS'
  );

  // Single-read TOCTOU getter assertions for applicable admission fields.
  const counts = { applicable: 0, evidenceId: 0, frontier: 0, requirements: 0 };
  const getterAdmission = {
    get applicable() {
      counts.applicable += 1;
      return counts.applicable === 1;
    },
    get evidenceId() {
      counts.evidenceId += 1;
      return counts.evidenceId === 1 ? 'e1' : 'forged';
    },
    get frontier() {
      counts.frontier += 1;
      return counts.frontier === 1 ? 'F_S' : 'F_O';
    },
    get requirements() {
      counts.requirements += 1;
      return counts.requirements === 1 ? ['r1'] : ['forged'];
    },
  };
  const out = selectCover(plan, [getterAdmission], texts);
  assert.equal(out.status, 'SATISFIED');
  assert.deepEqual(out.evidenceIds, ['e1']);
  assert.deepEqual(counts, {
    applicable: 1,
    evidenceId: 1,
    frontier: 1,
    requirements: 1,
  });
});

test('rejects -0, NaN, Infinity, invalid floors, duplicate/inherited requirements, and snapshots plan getters once', () => {
  const admissions = [makeAdmission()];
  const texts = new Map([['e1', 'alpha']]);

  for (const badLimit of [
    -0,
    -1,
    NaN,
    Infinity,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.throws(
      () =>
        selectCover(
          makePlan({
            bounds: { ...makePlan().bounds, maxCoverVisits: badLimit },
          }),
          admissions,
          texts
        ),
      /maxCoverVisits must be a non-negative safe integer/i
    );
    assert.throws(
      () =>
        selectCover(
          makePlan({ cardinalityBound: badLimit }),
          admissions,
          texts
        ),
      /cardinalityBound must be a non-negative safe integer/i
    );
    assert.throws(
      () =>
        inspectCoverShape(
          makePlan({
            bounds: { ...makePlan().bounds, maxCoverVisits: badLimit },
          }),
          admissions,
          texts
        ),
      /maxCoverVisits must be a non-negative safe integer/i
    );
  }

  // +0 remains accepted for both bounds.
  assert.equal(
    selectCover(
      makePlan({ bounds: { ...makePlan().bounds, maxCoverVisits: 0 } }),
      admissions,
      texts
    ).status,
    'SEARCH_BOUND_EXCEEDED'
  );
  assert.equal(
    selectCover(makePlan({ cardinalityBound: 0 }), admissions, texts).status,
    'UNSATISFIED_EVIDENCE_REQUIREMENTS'
  );

  // Invalid or inherited floors fail closed instead of silently falling back to 0.
  for (const badFloor of ['', '-1', 'invalid', '0.5x', 1]) {
    const plan = makePlan({
      floors: { ...makePlan().floors, F_S: badFloor },
    });
    assert.throws(() => selectCover(plan, admissions, texts), /floors\.F_S/);
    assert.throws(
      () => coversPlan(plan, admissions, texts, ['e1']),
      /floors\.F_S/
    );
  }
  const inheritedFloors = Object.create({ F_S: '1' });
  Object.assign(inheritedFloors, { F_O: '0', F_Q: '0', F_T: '0', F_A: '0' });
  assert.throws(
    () => selectCover(makePlan({ floors: inheritedFloors }), admissions, texts),
    /must be a plain object/i
  );
  assert.throws(
    () =>
      selectCover(
        makePlan({
          floors: { F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
        }),
        admissions,
        texts
      ),
    /missing required own property "F_S"/i
  );

  // Duplicate or inherited plan requirements are rejected.
  assert.throws(
    () =>
      selectCover(
        makePlan({
          requirements: {
            ...makePlan().requirements,
            F_S: ['r1', 'r1', 'r2'],
          },
          floors: { ...makePlan().floors, F_S: '0.6' },
        }),
        admissions,
        texts
      ),
    /duplicate entries/i
  );
  const inheritedReqs = Object.create({ F_S: ['r1'] });
  Object.assign(inheritedReqs, { F_O: [], F_Q: [], F_T: [], F_A: [] });
  assert.throws(
    () =>
      selectCover(makePlan({ requirements: inheritedReqs }), admissions, texts),
    /must be a plain object/i
  );
  assert.throws(
    () =>
      selectCover(
        makePlan({
          requirements: { F_O: [], F_Q: [], F_T: [], F_A: [] },
        }),
        admissions,
        texts
      ),
    /missing required own property "F_S"/i
  );

  // inspectCoverShape does not require floors when omitted.
  const noFloorsPlan = makePlan();
  delete noFloorsPlan.floors;
  const shape = inspectCoverShape(noFloorsPlan, admissions, texts);
  assert.equal(shape.candidates, 1);

  // Single-read TOCTOU getter assertions on plan fields.
  const reads = {
    coverageMode: 0,
    profile: 0,
    cardinalityBound: 0,
    bounds: 0,
    maxCoverVisits: 0,
    requirements: 0,
    reqFS: 0,
    floors: 0,
    floorFS: 0,
  };
  const getterPlan = {
    get coverageMode() {
      reads.coverageMode += 1;
      return reads.coverageMode === 1 ? 'requirements' : 'nonempty';
    },
    get profile() {
      reads.profile += 1;
      return reads.profile === 1 ? 'minimum-cover' : 'exp1-lexicographic';
    },
    get cardinalityBound() {
      reads.cardinalityBound += 1;
      return reads.cardinalityBound === 1 ? 1 : 0;
    },
    get bounds() {
      reads.bounds += 1;
      return {
        get maxCoverVisits() {
          reads.maxCoverVisits += 1;
          return reads.maxCoverVisits === 1 ? 16 : 0;
        },
      };
    },
    get requirements() {
      reads.requirements += 1;
      return {
        get F_S() {
          reads.reqFS += 1;
          return reads.reqFS === 1 ? ['r1'] : ['forged'];
        },
        F_O: [],
        F_Q: [],
        F_T: [],
        F_A: [],
      };
    },
    get floors() {
      reads.floors += 1;
      return {
        get F_S() {
          reads.floorFS += 1;
          return reads.floorFS === 1 ? '1' : 'invalid';
        },
        F_O: '0',
        F_Q: '0',
        F_T: '0',
        F_A: '0',
      };
    },
  };
  assert.equal(selectCover(getterPlan, admissions, texts).status, 'SATISFIED');
  assert.deepEqual(reads, {
    coverageMode: 1,
    profile: 1,
    cardinalityBound: 1,
    bounds: 1,
    maxCoverVisits: 1,
    requirements: 1,
    reqFS: 1,
    floors: 1,
    floorFS: 1,
  });
});

test('Node 20/22 Error.isError absence fallback still rejects Error objects', async () => {
  const plan = makePlan();
  const texts = new Map([['e1', 'alpha']]);
  const descriptor = Object.getOwnPropertyDescriptor(Error, 'isError');
  try {
    if (descriptor?.configurable) {
      delete Error.isError;
    }
    const { selectCover: selectCoverNode20 } =
      await import('../dist/experimental/kar/cover.js?node20-sim=1');
    assert.throws(
      () => selectCoverNode20(plan, [new Error('boom')], texts),
      /must be a plain object/i
    );
    assert.equal(
      selectCoverNode20(plan, [makeAdmission()], texts).status,
      'SATISFIED'
    );
  } finally {
    if (descriptor && descriptor.configurable) {
      Object.defineProperty(Error, 'isError', descriptor);
    }
  }
});

test('selectCover rounds a minimum-cover-redundancy-v1 rational that exceeds the safe integer range', () => {
  // Hub + 13 leaf items: each leaf shares 1 token with the hub so pairwise unions
  // equal distinct primes 17..67 (product >> 2^53 - 1).
  const hubPrimes = [17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67];
  const ids = [];
  const reqs = [];
  const admissions = [];
  for (let i = 0; i < hubPrimes.length + 1; i += 1) {
    const id = `e${String(i).padStart(2, '0')}`;
    const req = `r${i}`;
    ids.push(id);
    reqs.push(req);
    admissions.push(makeAdmission({ evidenceId: id, requirements: [req] }));
  }
  const tokens0 = hubPrimes.map((_, i) => `h${i}`);
  const texts = new Map([[ids[0], tokens0.join(' ')]]);
  for (let i = 0; i < hubPrimes.length; i += 1) {
    const targetUnion = hubPrimes[i];
    const leafTokens = [`h${i}`];
    const extrasNeeded = targetUnion - tokens0.length;
    for (let k = 0; k < extrasNeeded; k += 1) leafTokens.push(`u${i}x${k}`);
    texts.set(ids[i + 1], leafTokens.join(' '));
  }
  const plan = makePlan({
    profile: 'minimum-cover-redundancy-v1',
    cardinalityBound: ids.length,
    requirements: { F_S: reqs, F_O: [], F_Q: [], F_T: [], F_A: [] },
    bounds: { ...makePlan().bounds, maxCoverVisits: 100000 },
  });
  const outcome = selectCover(plan, admissions, texts);
  assert.equal(outcome.status, 'SATISFIED');
  assert.deepEqual(outcome.evidenceIds, ids);

  // The mean over all 91 pairs. Only the 13 hub pairs share a token.
  const product = hubPrimes.reduce((all, prime) => all * BigInt(prime), 1n);
  const sum = hubPrimes.reduce(
    (all, prime) => all + product / BigInt(prime),
    0n
  );
  let [gcd, rest] = [sum, 91n * product];
  while (rest > 0n) [gcd, rest] = [rest, gcd % rest];
  assert.ok((91n * product) / gcd > BigInt(Number.MAX_SAFE_INTEGER));
  assert.deepEqual(outcome.decision.redundancy, {
    numerator: Number(sum / gcd),
    denominator: Number((91n * product) / gcd),
  });
});

test('rejects prototype-stripped WeakMap, WeakSet, Promise, and boxed primitives with zero getter reads, no unhandled rejections, and zero structuredClone calls', async () => {
  const plan = makePlan();
  const texts = new Map([['e1', 'alpha']]);
  const unhandled = [];
  const onUnhandled = (reason) => {
    unhandled.push(reason);
  };
  const originalStructuredClone = Object.getOwnPropertyDescriptor(
    globalThis,
    'structuredClone'
  );
  let cloneCalls = 0;

  process.on('unhandledRejection', onUnhandled);
  Object.defineProperty(globalThis, 'structuredClone', {
    configurable: true,
    writable: true,
    value() {
      cloneCalls += 1;
      throw new Error('structuredClone must not be called');
    },
  });

  try {
    let getterReads = 0;
    const attachCoverGetters = (obj) => {
      for (const key of [
        'applicable',
        'evidenceId',
        'frontier',
        'requirements',
        'coverageMode',
        'floors',
        'bounds',
        'profile',
        'cardinalityBound',
      ]) {
        Object.defineProperty(obj, key, {
          enumerable: true,
          configurable: true,
          get() {
            getterReads += 1;
            throw new Error(`unexpected getter read: ${key}`);
          },
        });
      }
      return obj;
    };

    const makeDisguised = (factory, proto) =>
      attachCoverGetters(Object.setPrototypeOf(factory(), proto));

    for (const proto of [Object.prototype, null]) {
      const disguised = [
        ['WeakMap', () => new WeakMap()],
        ['WeakSet', () => new WeakSet()],
        ['resolved Promise', () => Promise.resolve('ok')],
        ['rejected Promise', () => Promise.reject(new Error('rejected-probe'))],
        ['Symbol', () => Object(Symbol('s'))],
        ['BigInt', () => Object(1n)],
        ['Number', () => new Number(1)],
        ['String', () => new String('a')],
        ['Boolean', () => new Boolean(true)],
      ];

      for (const [label, factory] of disguised) {
        const badAdmission = makeDisguised(factory, proto);
        assert.throws(
          () => selectCover(plan, [badAdmission], texts),
          /must be a plain object/i,
          `${label} admission (proto=${String(proto)})`
        );
        assert.throws(
          () => inspectCoverShape(plan, [badAdmission], texts),
          /must be a plain object/i,
          `${label} inspectCoverShape admission (proto=${String(proto)})`
        );
        assert.throws(
          () => coversPlan(plan, [badAdmission], texts, ['e1']),
          /must be a plain object/i,
          `${label} coversPlan admission (proto=${String(proto)})`
        );

        const badPlan = makeDisguised(factory, proto);
        assert.throws(
          () => selectCover(badPlan, [makeAdmission()], texts),
          /must be a plain object/i,
          `${label} plan (proto=${String(proto)})`
        );
      }
    }

    // Flush microtasks and one timer turn to catch any unhandled rejections.
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(getterReads, 0);
    assert.deepEqual(unhandled, []);
    assert.equal(cloneCalls, 0);

    // Legitimate null-prototype cover inputs remain accepted.
    const nullReqs = Object.create(null);
    Object.assign(nullReqs, {
      F_S: ['r1'],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    });
    const nullFloors = Object.create(null);
    Object.assign(nullFloors, {
      F_S: '1',
      F_O: '0',
      F_Q: '0',
      F_T: '0',
      F_A: '0',
    });
    const nullBounds = Object.create(null);
    nullBounds.maxCoverVisits = 64;
    const nullPlan = Object.create(null);
    Object.assign(nullPlan, {
      coverageMode: 'requirements',
      requirements: nullReqs,
      floors: nullFloors,
      profile: 'minimum-cover',
      cardinalityBound: 2,
      bounds: nullBounds,
    });
    const nullAdmission = Object.create(null);
    Object.assign(nullAdmission, makeAdmission());

    assert.equal(
      selectCover(nullPlan, [nullAdmission], texts).status,
      'SATISFIED'
    );
    assert.equal(cloneCalls, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    if (originalStructuredClone) {
      Object.defineProperty(
        globalThis,
        'structuredClone',
        originalStructuredClone
      );
    } else {
      delete globalThis.structuredClone;
    }
  }
});
