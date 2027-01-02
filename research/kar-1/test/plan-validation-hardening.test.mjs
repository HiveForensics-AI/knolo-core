import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlan } from '../dist/plan.js';
import { BOUNDS } from './support.mjs';

function validPlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: { supports: 'F_S' },
    depth: 1,
    cardinalityBound: 2,
    coverageMode: 'requirements',
    requirements: { F_S: ['req-a'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-15',
    minAuthority: null,
    bounds: { ...BOUNDS },
    lexical: null,
    ...overrides,
  };
}

test('validatePlan rejects -0 integers, sparse arrays, inherited fields, and impossible calendar dates', () => {
  assert.notEqual(validatePlan(validPlan()), null);
  assert.equal(validatePlan(validPlan({ depth: -0 })), null);
  assert.equal(validatePlan(validPlan({ cardinalityBound: -0 })), null);
  assert.equal(validatePlan(validPlan({ minAuthority: -0 })), null);
  assert.equal(validatePlan(validPlan({ asOf: '2026-02-30' })), null);
  assert.equal(validatePlan(validPlan({ asOf: '2026-13-01' })), null);
  const sparseReqs = new Array(1);
  assert.equal(validatePlan(validPlan({ requirements: { F_S: sparseReqs, F_O: [], F_Q: [], F_T: [], F_A: [] } })), null);
  const sparseWitness = new Array(1);
  assert.equal(validatePlan(validPlan({ anchor: { mode: 'supplied', witness: sparseWitness } })), null);
  const inheritedReqs = Object.assign(Object.create({ F_A: [] }), { F_S: ['req-a'], F_O: [], F_Q: [], F_T: [] });
  assert.equal(validatePlan(validPlan({ requirements: inheritedReqs })), null);
  assert.equal(validatePlan(new Date()), null);
});
