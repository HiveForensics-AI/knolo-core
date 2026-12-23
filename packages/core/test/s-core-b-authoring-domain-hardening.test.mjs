import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLAUSE_MODALS,
  CLAUSE_TEMPLATES,
  POLICY_CLASSES,
  PRODUCER_LIMITS,
  instantiatePlanTemplate,
  interpretDomainPack,
  resolveProducerLimits,
} from '../dist/experimental/kar/authoring/domain.js';

function basePack(overrides = {}) {
  return {
    format: 'ceg-domain-1',
    id: 'test-pack',
    version: '1',
    conceptKinds: [],
    concepts: [{ name: 'contract' }],
    relations: ['supports'],
    rules: [],
    planTemplates: {},
    ...overrides,
  };
}

test('domain runtime allowlists/limits are frozen and reject exotic built-ins, -0 limits, and throwing getters', () => {
  assert.equal(Object.isFrozen(PRODUCER_LIMITS), true);
  assert.equal(Object.isFrozen(POLICY_CLASSES), true);
  assert.equal(Object.isFrozen(CLAUSE_TEMPLATES), true);
  assert.equal(Object.isFrozen(CLAUSE_MODALS), true);

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [
    strippedError,
    argsObj,
    new Date(),
    new Map(),
    Promise.resolve(1),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    const res = interpretDomainPack(exotic);
    assert.equal(res.ok, false);
    const lim = resolveProducerLimits(exotic);
    assert.equal('severity' in lim && lim.code, 'CEG_DOMAIN_INVALID');
    const inst = instantiatePlanTemplate(exotic, 'p1');
    assert.equal(inst.ok, false);
  }

  // -0 limit rejected
  const negZeroLimit = resolveProducerLimits({ maxRules: -0 });
  assert.equal('severity' in negZeroLimit && negZeroLimit.code, 'CEG_PRODUCER_LIMIT');

  // Throwing getter fails closed cleanly
  const throwingPack = basePack();
  Object.defineProperty(throwingPack, 'id', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  const throwingRes = interpretDomainPack(throwingPack);
  assert.equal(throwingRes.ok, false);
  assert.equal(throwingRes.diagnostics[0].code, 'CEG_DOMAIN_INVALID');
});

test('interpretDomainPack rejects sparse arrays and mid-loop array mutation across pack lists', () => {
  const sparseConcepts = [];
  sparseConcepts[0] = { name: 'contract' };
  sparseConcepts[2] = { name: 'party' };
  assert.equal(interpretDomainPack(basePack({ concepts: sparseConcepts })).ok, false);

  const sparseRelations = [];
  sparseRelations[1] = 'supports';
  assert.equal(interpretDomainPack(basePack({ relations: sparseRelations })).ok, false);

  const sparseFixtures = new Array(5);
  assert.equal(interpretDomainPack(basePack({ fixtures: sparseFixtures })).ok, false);

  const mutatingRelations = ['supports'];
  Object.defineProperty(mutatingRelations, 0, {
    enumerable: true,
    get() {
      mutatingRelations.push('opposes');
      return 'supports';
    },
  });
  assert.equal(interpretDomainPack(basePack({ relations: mutatingRelations })).ok, false);
});
