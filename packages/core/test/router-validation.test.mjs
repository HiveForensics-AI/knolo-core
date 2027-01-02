import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isRouteDecisionV1,
  selectAgentIdFromRouteDecisionV1,
  validateRouteDecisionV1,
} from '../dist/index.js';

function validDecision(overrides = {}) {
  return {
    type: 'route_decision',
    selected: 'agent-a',
    candidates: [{ agentId: 'agent-a', score: 0.9 }],
    ...overrides,
  };
}

test('isRouteDecisionV1 rejects arrays, sparse lists, invalid optional fields, inherited properties, and -0 score', () => {
  assert.equal(isRouteDecisionV1(validDecision()), true);
  assert.equal(
    isRouteDecisionV1(
      validDecision({
        intent: 'billing',
        entities: { id: 1 },
        risk: 'low',
        needsTools: ['search'],
      })
    ),
    true
  );

  // Arrays as top-level or candidate objects
  const arrDecision = Object.assign([], validDecision());
  assert.equal(isRouteDecisionV1(arrDecision), false);

  const arrCandidate = Object.assign([], { agentId: 'agent-a', score: 0.5 });
  assert.equal(
    isRouteDecisionV1(validDecision({ candidates: [arrCandidate] })),
    false
  );

  // Sparse needsTools and sparse candidates
  const sparseTools = [];
  sparseTools.length = 1;
  assert.equal(
    isRouteDecisionV1(validDecision({ needsTools: sparseTools })),
    false
  );
  const sparseCandidates = [];
  sparseCandidates.length = 1;
  assert.equal(
    isRouteDecisionV1(validDecision({ candidates: sparseCandidates })),
    false
  );

  // Invalid optional fields
  assert.equal(isRouteDecisionV1(validDecision({ intent: 42 })), false);
  assert.equal(isRouteDecisionV1(validDecision({ entities: [] })), false);
  assert.equal(isRouteDecisionV1(validDecision({ risk: 'critical' })), false);

  // -0 score
  assert.equal(
    isRouteDecisionV1(
      validDecision({ candidates: [{ agentId: 'agent-a', score: -0 }] })
    ),
    false
  );

  // Inherited decision fields
  assert.equal(isRouteDecisionV1(Object.create(validDecision())), false);
});

test('isRouteDecisionV1 treats a null optional field as left out', () => {
  // A strict JSON schema has every field, so the model writes null.
  const answer = JSON.parse(`{
    "type": "route_decision",
    "intent": null,
    "entities": null,
    "candidates": [
      { "agentId": "agent-a", "score": 0.9, "why": null },
      { "agentId": "agent-b", "score": 0.4, "why": "second choice" }
    ],
    "selected": "agent-a",
    "needsTools": null,
    "risk": null
  }`);
  assert.equal(isRouteDecisionV1(answer), true);
  const registry = {
    'agent-a': { id: 'agent-a' },
    'agent-b': { id: 'agent-b' },
  };
  assert.deepEqual(validateRouteDecisionV1(answer, registry), { ok: true });

  for (const field of ['intent', 'entities', 'needsTools', 'risk']) {
    const decision = validDecision({ [field]: null });
    assert.equal(isRouteDecisionV1(decision), true, field);
  }

  // Required fields and other wrong values still fail.
  for (const field of ['type', 'candidates', 'selected']) {
    const decision = validDecision({ [field]: null });
    assert.equal(isRouteDecisionV1(decision), false, field);
  }
  for (const field of ['agentId', 'score']) {
    const candidate = { agentId: 'agent-a', score: 0.9, [field]: null };
    const decision = validDecision({ candidates: [candidate] });
    assert.equal(isRouteDecisionV1(decision), false, field);
  }
  for (const field of ['entities', 'needsTools', 'risk']) {
    for (const value of ['', 0, false]) {
      const decision = validDecision({ [field]: value });
      assert.equal(isRouteDecisionV1(decision), false, `${field}: ${value}`);
    }
  }
});

test('selectAgentIdFromRouteDecisionV1 breaks equal-score ties deterministically by code unit and handles non-object registry', () => {
  const decision = {
    type: 'route_decision',
    selected: 'missing',
    candidates: [
      { agentId: 'b-agent', score: 0.8 },
      { agentId: 'Z-agent', score: 0.8 },
    ],
  };
  const registry = {
    'b-agent': { id: 'b-agent' },
    'Z-agent': { id: 'Z-agent' },
  };
  // In deterministic UTF-16 code-unit order, 'Z' (90) < 'b' (98).
  const picked = selectAgentIdFromRouteDecisionV1(decision, registry);
  assert.deepEqual(picked, { agentId: 'Z-agent', reason: 'top_candidate' });

  // Non-object registry fails closed instead of throwing TypeError.
  assert.deepEqual(validateRouteDecisionV1(validDecision(), null), {
    ok: false,
    error: 'selected agent is not registered: agent-a',
  });
});
