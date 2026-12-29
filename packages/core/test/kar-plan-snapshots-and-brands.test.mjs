import assert from 'node:assert/strict';
import test from 'node:test';

import { validatePlan } from '../dist/experimental/kar/plan.js';
import { FRONTIERS, PROFILES } from '../dist/experimental/kar/types.js';

function makeValidPlan() {
  const requirements = {};
  const floors = {};
  for (const f of FRONTIERS) {
    requirements[f] = [];
    floors[f] = '0';
  }
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: {},
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements,
    floors,
    profile: PROFILES[0],
    asOf: '2026-12-21',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 10,
      maxCoverVisits: 10,
    },
    lexical: null,
  };
}

function attachProps(target, props, proto = null) {
  Object.setPrototypeOf(target, proto);
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

test('validatePlan rejects exotic built-ins including prototype-stripped Error', () => {
  const exoticPlan = attachProps(new Map(), makeValidPlan());
  assert.equal(validatePlan(exoticPlan), null);

  const exoticBounds = attachProps(
    new Error('boom'),
    makeValidPlan().bounds,
    Object.prototype
  );
  Object.defineProperty(exoticBounds, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });
  assert.equal(
    validatePlan({ ...makeValidPlan(), bounds: exoticBounds }),
    null
  );
});

test('validatePlan reads fields once and rejects inherited frontier keys and sparse/mutating arrays', () => {
  const plan = makeValidPlan();
  let depthReads = 0;
  Object.defineProperty(plan, 'depth', {
    enumerable: true,
    configurable: true,
    get() {
      depthReads += 1;
      return 2;
    },
  });
  const validated = validatePlan(plan);
  assert.ok(validated);
  assert.equal(depthReads, 1);

  // Inherited frontier key must be rejected
  const protoReq = {};
  for (const f of FRONTIERS) protoReq[f] = [];
  const inheritedReq = Object.create(protoReq);
  assert.equal(
    validatePlan({ ...makeValidPlan(), requirements: inheritedReq }),
    null
  );

  // Mid-loop array length mutation in lexical.evidenceIds must be rejected
  const ids = ['ev-1', 'ev-2'];
  Object.defineProperty(ids, 0, {
    enumerable: true,
    configurable: true,
    get() {
      ids.length = 1;
      return 'ev-1';
    },
  });
  assert.equal(
    validatePlan({
      ...makeValidPlan(),
      lexical: { frontier: FRONTIERS[0], evidenceIds: ids },
    }),
    null
  );
});
