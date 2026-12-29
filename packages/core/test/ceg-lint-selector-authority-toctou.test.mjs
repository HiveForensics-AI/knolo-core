import assert from 'node:assert/strict';
import test from 'node:test';
import { lintCegSource } from '../dist/experimental/kar/authoring/index.js';
import { conceptNodeIds } from '../dist/experimental/kar/authoring/lint.js';

function baseSource(overrides = {}) {
  return {
    format: 'ceg-source-1',
    concepts: { a: { label: 'A' }, b: { label: 'B' } },
    evidence: { e1: { objectId: 'obj-1' } },
    relations: [{ from: 'a', type: 'supports', to: 'b' }],
    bindings: [{ concept: 'a', evidence: 'e1', requirements: ['r1'] }],
    requirements: ['r1'],
    ...overrides,
  };
}

function validCatalog(overrides = {}) {
  return {
    objects: [{ id: 'obj-1', kind: 'chunk', meta: {}, text: 'fact' }],
    stateRoot: 's',
    objectRoot: 'o',
    commitDigest: 'c',
    knowledgeRoot: 'k',
    ...overrides,
  };
}

function validPlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { supports: 'F_S' },
    depth: 2,
    cardinalityBound: 3,
    coverageMode: 'requirements',
    requirements: { F_S: ['r1'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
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
      maxCoverVisits: 100,
    },
    lexical: null,
    ...overrides,
  };
}

test('lintCegSource emits diagnostics for falsy evidence selectors and snapshots catalog.objects once', () => {
  const falsyEvidence = {
    eNull: null,
    eUndef: undefined,
    eEmpty: '',
    eZero: 0,
    eFalse: false,
  };
  const diags = lintCegSource(
    baseSource({ evidence: falsyEvidence, bindings: [] }),
    { catalog: validCatalog() }
  );
  for (const alias of Object.keys(falsyEvidence)) {
    assert.ok(
      diags.some(
        (d) =>
          d.code === 'CEG_EVIDENCE_NOT_FOUND' && d.path === `evidence.${alias}`
      ),
      `expected diagnostic for falsy selector evidence.${alias}`
    );
  }

  // Catalog objects are read once and validated (rejects sparse, malformed, and throwing catalogs).
  let objectsReads = 0;
  const toctouCatalog = {
    ...validCatalog(),
    get objects() {
      objectsReads += 1;
      return objectsReads === 1
        ? [{ id: 'obj-1', kind: 'chunk', meta: {}, text: 'fact' }]
        : [];
    },
  };
  const okDiags = lintCegSource(baseSource(), { catalog: toctouCatalog });
  assert.equal(objectsReads, 1);
  assert.equal(
    okDiags.some((d) => d.code === 'CEG_EVIDENCE_NOT_FOUND'),
    false
  );

  for (const badCatalog of [
    { objects: new Array(1) },
    { objects: [null] },
    { objects: [{ id: 123, text: 'x' }] },
    {
      get objects() {
        throw new Error('catalog getter boom');
      },
    },
  ]) {
    const badDiags = lintCegSource(baseSource(), { catalog: badCatalog });
    assert.ok(
      badDiags.some(
        (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'catalog'
      )
    );
  }
});

test('lintCegSource rejects float, -0, unsafe integer, and throwing binding authorities while keeping safe integers valid', () => {
  for (const badAuth of [
    1.5,
    -0,
    Number.MAX_SAFE_INTEGER + 1,
    Number.MIN_SAFE_INTEGER - 1,
    Number.NaN,
    Infinity,
  ]) {
    const diags = lintCegSource(
      baseSource({
        bindings: [
          {
            concept: 'a',
            evidence: 'e1',
            requirements: ['r1'],
            authority: badAuth,
          },
        ],
      })
    );
    assert.ok(
      diags.some(
        (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings[0]'
      ),
      `expected CEG_SOURCE_INVALID for authority=${String(badAuth)}`
    );
  }

  const throwingBinding = {
    concept: 'a',
    evidence: 'e1',
    requirements: ['r1'],
    get authority() {
      throw new Error('authority boom');
    },
  };
  const throwDiags = lintCegSource(baseSource({ bindings: [throwingBinding] }));
  assert.ok(
    throwDiags.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings[0]'
    )
  );

  for (const goodAuth of [0, 10, -3]) {
    const okDiags = lintCegSource(
      baseSource({
        bindings: [
          {
            concept: 'a',
            evidence: 'e1',
            requirements: ['r1'],
            authority: goodAuth,
          },
        ],
      })
    );
    assert.equal(
      okDiags.some((d) => d.code === 'CEG_SOURCE_INVALID'),
      false
    );
  }
});

test('conceptNodeIds reads source.concepts once inside try/catch and skips empty concept keys', () => {
  let conceptReads = 0;
  const toctouSource = {
    get concepts() {
      conceptReads += 1;
      return conceptReads === 1 ? { '': {}, alpha: {} } : { tampered: {} };
    },
  };
  const ids = conceptNodeIds(toctouSource);
  assert.equal(conceptReads, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(ids, ''), false);
  assert.equal(Object.prototype.hasOwnProperty.call(ids, 'alpha'), true);

  const throwingSource = {
    get concepts() {
      throw new Error('concepts boom');
    },
  };
  assert.deepEqual(conceptNodeIds(throwingSource), {});
});

test('lintCegSource snapshots source without spread and deep-snapshots planInput before validatePlan', () => {
  // Source getters are read once and unrelated throwing getters on source are never invoked.
  let conceptsReads = 0;
  let evidenceReads = 0;
  let relationsReads = 0;
  let bindingsReads = 0;
  let reqsReads = 0;
  let unrelatedReads = 0;
  const src = {
    format: 'ceg-source-1',
    get concepts() {
      conceptsReads += 1;
      return conceptsReads === 1 ? { a: {}, b: {} } : { poisoned: {} };
    },
    get evidence() {
      evidenceReads += 1;
      return evidenceReads === 1 ? { e1: { objectId: 'obj-1' } } : {};
    },
    get relations() {
      relationsReads += 1;
      return relationsReads === 1
        ? [{ from: 'a', type: 'supports', to: 'b' }]
        : [];
    },
    get bindings() {
      bindingsReads += 1;
      return bindingsReads === 1
        ? [{ concept: 'a', evidence: 'e1', requirements: ['r1'] }]
        : [];
    },
    get requirements() {
      reqsReads += 1;
      return reqsReads === 1 ? ['r1'] : ['poisoned'];
    },
    get unrelatedThrowingGetter() {
      unrelatedReads += 1;
      throw new Error('should not spread source');
    },
  };
  const diags = lintCegSource(src, {
    catalog: validCatalog(),
    plan: validPlan(),
  });
  assert.equal(conceptsReads, 1);
  assert.equal(evidenceReads, 1);
  assert.equal(relationsReads, 1);
  assert.equal(bindingsReads, 1);
  assert.equal(reqsReads, 1);
  assert.equal(unrelatedReads, 0);
  assert.equal(
    diags.some((d) => d.severity === 'error'),
    false
  );

  // Plan deep-snapshot rejects -0, non-plain, sparse, cyclic, and throwing plans cleanly with CEG_PLAN_INVALID.
  const cyclicPlan = validPlan();
  cyclicPlan.self = cyclicPlan;
  const sparsePlan = validPlan({
    requirements: {
      F_S: ['r1', ,],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
  });
  for (const badPlan of [
    validPlan({ depth: -0 }),
    Object.assign(new Date(), validPlan()),
    sparsePlan,
    cyclicPlan,
    {
      ...validPlan(),
      get depth() {
        throw new Error('plan depth boom');
      },
    },
  ]) {
    const planDiags = lintCegSource(baseSource(), { plan: badPlan });
    assert.ok(
      planDiags.some((d) => d.code === 'CEG_PLAN_INVALID' && d.path === 'plan')
    );
  }

  // Own unknown plan keys and custom-prototype plans are rejected without invoking prototype setters.
  const unknownKeyDiags = lintCegSource(baseSource(), {
    plan: { ...validPlan(), lintPlanSetterTrap: 1 },
  });
  assert.ok(unknownKeyDiags.some((d) => d.code === 'CEG_PLAN_INVALID'));

  let setterFired = false;
  const customProto = {};
  Object.defineProperty(customProto, 'lintPlanSetterTrap', {
    configurable: true,
    set() {
      setterFired = true;
    },
  });
  const protoPlanInput = Object.assign(Object.create(customProto), validPlan());
  const trapDiags = lintCegSource(baseSource(), { plan: protoPlanInput });
  assert.ok(trapDiags.some((d) => d.code === 'CEG_PLAN_INVALID'));
  assert.equal(setterFired, false);

  const nullMapPlan = validPlan({
    frontierMap: Object.assign(Object.create(null), { supports: 'F_S' }),
  });
  const nullMapDiags = lintCegSource(baseSource(), { plan: nullMapPlan });
  assert.equal(
    nullMapDiags.some((d) => d.code === 'CEG_PLAN_UNMAPPED_RELATION'),
    false
  );

  const protoPlan = validPlan({
    frontierMap: JSON.parse('{"__proto__":"F_S"}'),
  });
  const protoDiags = lintCegSource(
    baseSource({ relations: [{ from: 'a', type: '__proto__', to: 'b' }] }),
    { plan: protoPlan }
  );
  assert.equal(
    protoDiags.some((d) => d.code === 'CEG_PLAN_UNMAPPED_RELATION'),
    false
  );
});

function buildBrandSamples() {
  const rejectedPromiseNull = Promise.reject(new Error('rejected-null'));
  const rejectedPromiseObj = Promise.reject(new Error('rejected-obj'));
  const samples = [
    ['Error', () => new Error('boom')],
    ['Date', () => new Date()],
    ['Map', () => new Map()],
    ['Set', () => new Set()],
    ['WeakMap', () => new WeakMap()],
    ['WeakSet', () => new WeakSet()],
    ['Promise(resolved)', () => Promise.resolve(1)],
    ['RegExp', () => /abc/],
    ['ArrayBuffer', () => new ArrayBuffer(8)],
    ['Uint8Array', () => new Uint8Array(4)],
    ['DataView', () => new DataView(new ArrayBuffer(8))],
    ['Boolean', () => new Boolean(true)],
    ['Number', () => new Number(42)],
    ['String', () => new String('ok')],
    ['Symbol', () => Object(Symbol('s'))],
  ];
  if (typeof SharedArrayBuffer === 'function') {
    samples.push(['SharedArrayBuffer', () => new SharedArrayBuffer(8)]);
  }
  if (typeof BigInt === 'function') {
    samples.push(['BigInt', () => Object(BigInt(1))]);
  }
  const cases = [];
  for (const [label, create] of samples) {
    cases.push([`${label}(proto=null)`, Object.setPrototypeOf(create(), null)]);
    cases.push([
      `${label}(proto=Object.prototype)`,
      Object.setPrototypeOf(create(), Object.prototype),
    ]);
  }
  cases.push([
    'Promise(rejected,proto=null)',
    Object.setPrototypeOf(rejectedPromiseNull, null),
  ]);
  cases.push([
    'Promise(rejected,proto=Object.prototype)',
    Object.setPrototypeOf(rejectedPromiseObj, Object.prototype),
  ]);
  cases.push([
    'Object.create(Error.prototype)',
    Object.create(Error.prototype),
  ]);
  return cases;
}

function attachGetterTrap(target, fields, counter) {
  for (const key of fields) {
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      get() {
        counter.reads += 1;
        throw new Error(`unexpected getter read on ${key}`);
      },
    });
  }
  return target;
}

function assertRejectedAllSurfaces(lintFn, conceptIdsFn, value, label) {
  const srcDiags = lintFn(value);
  assert.ok(
    srcDiags.some((d) => d.code === 'CEG_SOURCE_INVALID' && d.path === ''),
    `expected source rejection for ${label}`
  );
  assert.deepEqual(conceptIdsFn(value), {}, `expected {} ids for ${label}`);

  const optDiags = lintFn(baseSource(), value);
  assert.ok(
    optDiags.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'options'
    ),
    `expected options rejection for ${label}`
  );

  const catDiags = lintFn(baseSource(), { catalog: value });
  assert.ok(
    catDiags.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'catalog'
    ),
    `expected catalog rejection for ${label}`
  );

  const planDiags = lintFn(baseSource(), { plan: value });
  assert.ok(
    planDiags.some((d) => d.code === 'CEG_PLAN_INVALID' && d.path === 'plan'),
    `expected plan rejection for ${label}`
  );
}

test('lintCegSource rejects built-in brands, own/throwing Symbol.toStringTag, and Object.create(Error.prototype) without calling getters or structuredClone', async () => {
  const origStructuredClone = globalThis.structuredClone;
  let cloneCalls = 0;
  Object.defineProperty(globalThis, 'structuredClone', {
    configurable: true,
    writable: true,
    value: () => {
      cloneCalls += 1;
      throw new Error('structuredClone must not be called');
    },
  });

  const unhandled = [];
  const onUnhandled = (reason) => {
    unhandled.push(reason);
  };
  process.on('unhandledRejection', onUnhandled);

  try {
    for (const [label, sample] of buildBrandSamples()) {
      const counter = { reads: 0 };
      attachGetterTrap(
        sample,
        [
          'format',
          'concepts',
          'evidence',
          'relations',
          'bindings',
          'objects',
          'catalog',
          'plan',
          'depth',
        ],
        counter
      );
      assertRejectedAllSurfaces(lintCegSource, conceptNodeIds, sample, label);
      assert.equal(
        counter.reads,
        0,
        `expected 0 getter reads on rejected ${label}`
      );
    }

    // Own non-throwing and throwing Symbol.toStringTag are rejected without invoking the getter.
    let tagReads = 0;
    const tagValueObj = Object.create(null);
    Object.defineProperty(tagValueObj, Symbol.toStringTag, {
      configurable: true,
      value: 'Custom',
    });
    const tagGetterObj = Object.create(null);
    Object.defineProperty(tagGetterObj, Symbol.toStringTag, {
      configurable: true,
      get() {
        tagReads += 1;
        throw new Error('toStringTag getter boom');
      },
    });
    const tagTrapCounter = { reads: 0 };
    attachGetterTrap(
      tagGetterObj,
      ['format', 'concepts', 'objects', 'catalog', 'plan', 'depth'],
      tagTrapCounter
    );
    assertRejectedAllSurfaces(
      lintCegSource,
      conceptNodeIds,
      tagValueObj,
      'own Symbol.toStringTag value'
    );
    assertRejectedAllSurfaces(
      lintCegSource,
      conceptNodeIds,
      tagGetterObj,
      'own throwing Symbol.toStringTag getter'
    );
    assert.equal(tagReads, 0);
    assert.equal(tagTrapCounter.reads, 0);

    // Also verify rejected prototype-stripped Error/built-ins when Error.isError is absent (Node 20/22 simulation).
    const origIsErrorDesc = Object.getOwnPropertyDescriptor(Error, 'isError');
    delete Error.isError;
    try {
      const mod =
        await import('../dist/experimental/kar/authoring/lint.js?noIsError=1');
      const errNoProto = Object.setPrototypeOf(new Error('node22'), null);
      const errObjProto = Object.setPrototypeOf(
        new Error('node22-obj'),
        Object.prototype
      );
      const mapNoProto = Object.setPrototypeOf(new Map(), null);
      const rejPromise = Object.setPrototypeOf(
        Promise.reject(new Error('node22-rej')),
        null
      );
      const noIsErrorCounter = { reads: 0 };
      attachGetterTrap(
        errNoProto,
        ['format', 'concepts', 'objects', 'catalog', 'plan', 'depth'],
        noIsErrorCounter
      );
      for (const [label, sample] of [
        ['Error(null) without Error.isError', errNoProto],
        ['Error(Object.prototype) without Error.isError', errObjProto],
        ['Map(null) without Error.isError', mapNoProto],
        ['Promise(rejected,null) without Error.isError', rejPromise],
      ]) {
        assertRejectedAllSurfaces(
          mod.lintCegSource,
          mod.conceptNodeIds,
          sample,
          label
        );
      }
      assert.equal(noIsErrorCounter.reads, 0);
    } finally {
      if (origIsErrorDesc) {
        Object.defineProperty(Error, 'isError', origIsErrorDesc);
      }
    }

    // Flush microtasks to detect any unhandled Promise rejection from rejected Promise probes.
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled.length, 0);
    assert.equal(cloneCalls, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    if (origStructuredClone === undefined) {
      delete globalThis.structuredClone;
    } else {
      Object.defineProperty(globalThis, 'structuredClone', {
        configurable: true,
        writable: true,
        value: origStructuredClone,
      });
    }
  }

  // Legitimate Object.create(null) records remain accepted across source, catalog, options, and plan.
  const nullMeta = Object.assign(Object.create(null), {
    source: 'doc',
    then: 'not-a-promise',
    size: 'not-a-map',
  });
  const nullConcept = Object.assign(Object.create(null), { label: 'A' });
  const nullConcepts = Object.assign(Object.create(null), {
    a: nullConcept,
    b: Object.assign(Object.create(null), { label: 'B' }),
  });
  const nullEvidence = Object.assign(Object.create(null), {
    e1: Object.assign(Object.create(null), { objectId: 'obj-1' }),
  });
  const nullSource = Object.assign(Object.create(null), {
    format: 'ceg-source-1',
    concepts: nullConcepts,
    evidence: nullEvidence,
    relations: [
      Object.assign(Object.create(null), {
        from: 'a',
        type: 'supports',
        to: 'b',
      }),
    ],
    bindings: [
      Object.assign(Object.create(null), {
        concept: 'a',
        evidence: 'e1',
        requirements: ['r1'],
      }),
    ],
    requirements: ['r1'],
  });
  const nullCatalog = Object.assign(Object.create(null), {
    objects: [
      Object.assign(Object.create(null), {
        id: 'obj-1',
        kind: 'chunk',
        meta: nullMeta,
        text: 'fact',
      }),
    ],
    stateRoot: 's',
    objectRoot: 'o',
    commitDigest: 'c',
    knowledgeRoot: 'k',
  });
  const nullPlan = Object.assign(Object.create(null), validPlan(), {
    frontierMap: Object.assign(Object.create(null), { supports: 'F_S' }),
  });
  const nullOptions = Object.assign(Object.create(null), {
    catalog: nullCatalog,
    plan: nullPlan,
  });
  const okDiags = lintCegSource(nullSource, nullOptions);
  assert.equal(
    okDiags.some((d) => d.severity === 'error'),
    false
  );
  assert.equal(
    okDiags.some((d) => d.code === 'CEG_PLAN_INVALID'),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(conceptNodeIds(nullSource), 'a'),
    true
  );
});
