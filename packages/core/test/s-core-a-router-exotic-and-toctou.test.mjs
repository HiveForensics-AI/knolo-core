import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isRouteDecisionV1,
  selectAgentIdFromRouteDecisionV1,
  validateRouteDecisionV1,
} from '../dist/index.js';

const validDecision = {
  type: 'route_decision',
  selected: 'agent-a',
  candidates: [{ agentId: 'agent-a', score: 0.9 }],
};

function makeExotics(fields) {
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), fields);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, fields);
  })();
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  return [strippedError, tagSpoofedError, argsObj, revoked.proxy];
}

test('isRouteDecisionV1 rejects exotic built-ins, inherited properties, sparse arrays, -0 scores, and double-getter TOCTOU', () => {
  assert.equal(isRouteDecisionV1(validDecision), true);

  for (const bad of [...makeExotics(validDecision), Object.create(validDecision)]) {
    assert.equal(isRouteDecisionV1(bad), false);
  }
  for (const badCand of [...makeExotics({ agentId: 'agent-a', score: 0.8 }), Object.create({ agentId: 'agent-a', score: 0.8 })]) {
    assert.equal(
      isRouteDecisionV1({ ...validDecision, candidates: [badCand] }),
      false
    );
  }

  // -0 score must be rejected.
  assert.equal(
    isRouteDecisionV1({
      ...validDecision,
      candidates: [{ agentId: 'agent-a', score: -0 }],
    }),
    false
  );

  // Sparse candidate / needsTools arrays with local prototype holes must fail closed.
  const localProto = Object.create(Array.prototype);
  localProto[0] = { agentId: 'agent-a', score: 0.8 };
  const sparseCands = Object.setPrototypeOf([, { agentId: 'agent-b', score: 0.5 }], localProto);
  assert.equal(isRouteDecisionV1({ ...validDecision, candidates: sparseCands }), false);

  const localToolsProto = Object.create(Array.prototype);
  localToolsProto[0] = 'search';
  const sparseTools = Object.setPrototypeOf([, 'read'], localToolsProto);
  assert.equal(isRouteDecisionV1({ ...validDecision, needsTools: sparseTools }), false);

  // Optional fields intent/entities/risk must be type-checked cleanly.
  assert.equal(isRouteDecisionV1({ ...validDecision, risk: 'critical' }), false);
  assert.equal(isRouteDecisionV1({ ...validDecision, entities: Object.setPrototypeOf(new Error('x'), null) }), false);

  // Single-read getter on selected and score must be evaluated once.
  let selectedReads = 0;
  let scoreReads = 0;
  const cand = { agentId: 'agent-a' };
  Object.defineProperty(cand, 'score', {
    enumerable: true,
    get() {
      scoreReads += 1;
      return scoreReads === 1 ? 0.8 : -1;
    },
  });
  const dec = { type: 'route_decision', candidates: [cand] };
  Object.defineProperty(dec, 'selected', {
    enumerable: true,
    get() {
      selectedReads += 1;
      return selectedReads === 1 ? 'agent-a' : '';
    },
  });
  assert.equal(isRouteDecisionV1(dec), true);
  assert.equal(selectedReads, 1);
  assert.equal(scoreReads, 1);
});

test('validateRouteDecisionV1 and selectAgentIdFromRouteDecisionV1 guard exotic registries, inherited options, and missing fields', () => {
  const registry = { 'agent-a': { id: 'agent-a' }, 'agent-b': { id: 'agent-b' } };
  assert.deepEqual(validateRouteDecisionV1(validDecision, registry), { ok: true });
  assert.equal(validateRouteDecisionV1(validDecision, null).ok, false);
  assert.equal(validateRouteDecisionV1(validDecision, Object.setPrototypeOf(new Error('x'), null)).ok, false);
  assert.equal(validateRouteDecisionV1(Object.create(validDecision), registry).ok, false);

  assert.deepEqual(
    selectAgentIdFromRouteDecisionV1(
      { ...validDecision, selected: 'missing', candidates: [{ agentId: 'missing', score: 0.9 }] },
      registry,
      Object.create({ fallbackAgentId: 'agent-b' })
    ),
    { agentId: 'agent-a', reason: 'fallback' }
  );
  assert.deepEqual(
    selectAgentIdFromRouteDecisionV1(validDecision, null),
    { agentId: '', reason: 'fallback' }
  );
});
