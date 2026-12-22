import assert from 'node:assert/strict';
import test from 'node:test';
import {
  interpretDomainPack,
  resolveProducerLimits,
} from '../dist/experimental/kar/authoring/domain.js';

test('interpretDomainPack and resolveProducerLimits reject exotic built-ins', () => {
  const validPack = {
    format: 'ceg-domain-1',
    id: 'demo',
    version: '1.0.0',
    conceptKinds: [],
    concepts: [],
    relations: ['requires'],
    rules: [],
    planTemplates: {},
  };
  assert.equal(interpretDomainPack(validPack).ok, true);

  const exoticPack = Object.assign(new Date(), validPack);
  Object.setPrototypeOf(exoticPack, Object.prototype);
  assert.equal(interpretDomainPack(exoticPack).ok, false);

  const exoticLimits = Object.assign(new Map(), { maxRules: 10 });
  Object.setPrototypeOf(exoticLimits, Object.prototype);
  const res = resolveProducerLimits(exoticLimits);
  assert.equal('severity' in res, true);
});
