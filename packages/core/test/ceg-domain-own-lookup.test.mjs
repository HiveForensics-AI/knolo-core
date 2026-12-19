import assert from 'node:assert/strict';
import test from 'node:test';
import {
  instantiatePlanTemplate,
  interpretDomainPack,
  resolveProducerLimits,
} from '../dist/experimental/kar/authoring/domain.js';

test('resolveProducerLimits and interpretDomainPack reject Object.prototype limit keys', () => {
  const limitResult = resolveProducerLimits({ toString: 1 });
  assert.equal('severity' in limitResult, true);
  assert.equal(limitResult.code, 'CEG_UNKNOWN_FIELD');

  const interpreted = interpretDomainPack({
    format: 'ceg-domain-1',
    id: 'proto-limits-pack',
    version: '1',
    conceptKinds: [],
    concepts: [],
    relations: [],
    rules: [],
    planTemplates: {},
    limits: { toString: 1, constructor: 2 },
  });
  assert.equal(interpreted.ok, false);
  assert.equal(
    interpreted.diagnostics.some((d) => d.code === 'CEG_UNKNOWN_FIELD'),
    true
  );
});

test('instantiatePlanTemplate requires own planTemplates entries', () => {
  const inheritedTemplate = {
    version: 1,
    question: 'test',
    target: 'c',
    frontierMap: { supports: 'F_S' },
    requirements: { F_S: [], F_O: [], F_Q: [], F_A: [] },
    policy: {
      requireSupport: true,
      oppositionBlocks: false,
      qualificationLimits: false,
      authorityFloor: 0,
    },
  };
  const pack = {
    format: 'ceg-domain-1',
    id: 'proto-template-pack',
    version: '1',
    conceptKinds: [],
    concepts: [],
    relations: [],
    rules: [],
    planTemplates: Object.create({ inherited: inheritedTemplate }),
  };

  const result = instantiatePlanTemplate(pack, 'inherited');
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');
  assert.match(result.diagnostics[0].message, /is missing/);
});
