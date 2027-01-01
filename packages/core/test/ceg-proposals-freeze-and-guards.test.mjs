import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROPOSAL_STATES,
  applyProducerDecisions,
  explainCegProposal,
} from '../dist/experimental/kar/authoring/proposals.js';

test('PROPOSAL_STATES is frozen at runtime and cannot be mutated to accept bogus decision states', () => {
  assert.equal(Object.isFrozen(PROPOSAL_STATES), true);
  assert.deepEqual([...PROPOSAL_STATES], [
    'PROPOSED',
    'ACCEPTED',
    'REJECTED',
    'NEEDS_REVIEW',
  ]);
  assert.throws(() => {
    PROPOSAL_STATES.push('FORGED');
  }, TypeError);

  const res = applyProducerDecisions(
    {},
    { format: 'ceg-decisions-1', decisions: [{ id: 'p1', state: 'FORGED' }] }
  );
  assert.equal(res.ok, false);
});

test('explainCegProposal fails closed with a diagnostic on non-string or empty proposalId', () => {
  for (const badId of ['', null, undefined, 123, {}]) {
    const res = explainCegProposal({}, badId);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_PRODUCER_OUTPUT_INVALID');
    assert.equal(res.diagnostics[0].path, 'proposalId');
  }
});
