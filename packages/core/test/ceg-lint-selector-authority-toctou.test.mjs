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
