import assert from 'node:assert/strict';
import test from 'node:test';
import { isRouteDecisionV1, validateRouteDecisionV1 } from '../dist/index.js';

test('router rejects prototype-stripped WeakRef, FinalizationRegistry, and revoked Proxy fail-closed', () => {
  const baseDecision = {
    type: 'route_decision',
    selected: 'support',
    candidates: [{ agentId: 'support', score: 0.9 }],
  };

  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  assert.equal(
    isRouteDecisionV1({ ...baseDecision, entities: strippedWeakRef }),
    false
  );

  const strippedFinReg = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  assert.equal(
    isRouteDecisionV1({ ...baseDecision, entities: strippedFinReg }),
    false
  );

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(isRouteDecisionV1(revoked.proxy), false);
  assert.equal(
    isRouteDecisionV1({ ...baseDecision, entities: revoked.proxy }),
    false
  );
  const res = validateRouteDecisionV1(baseDecision, revoked.proxy);
  assert.equal(res.ok, false);
});
