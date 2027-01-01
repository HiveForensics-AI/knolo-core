import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { isRouteDecisionV1 } from '../dist/index.js';

test('isRouteDecisionV1 rejects exotic built-ins (including prototype-stripped/cross-realm) and reads candidate score once', () => {
  const baseDecision = {
    type: 'route_decision',
    selected: 'support',
    candidates: [{ agentId: 'support', score: 0.9 }],
  };
  assert.equal(isRouteDecisionV1(baseDecision), true);

  // Exotic built-ins in entities or top-level must fail
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  assert.equal(
    isRouteDecisionV1({ ...baseDecision, entities: strippedDate }),
    false
  );

  const crossRealmMap = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(crossRealmMap, Object.prototype);
  assert.equal(
    isRouteDecisionV1({ ...baseDecision, entities: crossRealmMap }),
    false
  );

  const strippedRegExp = /route/;
  Object.setPrototypeOf(strippedRegExp, Object.prototype);
  Object.assign(strippedRegExp, baseDecision);
  assert.equal(isRouteDecisionV1(strippedRegExp), false);

  // Single-read score check prevents getter TOCTOU between finite/range checks
  let scoreReads = 0;
  const cand = { agentId: 'support' };
  Object.defineProperty(cand, 'score', {
    enumerable: true,
    get() {
      scoreReads += 1;
      return scoreReads === 1 ? 0.5 : 999;
    },
  });
  assert.equal(
    isRouteDecisionV1({
      type: 'route_decision',
      selected: 'support',
      candidates: [cand],
    }),
    true
  );
  assert.equal(scoreReads, 1);
});
