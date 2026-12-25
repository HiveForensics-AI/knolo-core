import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyProducerDecisions } from '../dist/experimental/kar/authoring/index.js';

const file = new URL(
  '../../../examples/kar-producers/contracts/proposals.json',
  import.meta.url
);
const readRun = () => JSON.parse(readFileSync(file, 'utf8'));
const decide = (...decisions) => ({ format: 'ceg-decisions-1', decisions });

test('a proposal with an unknown state is an error, not a dropped proposal', () => {
  const accepted = applyProducerDecisions(readRun(), decide());
  assert.equal(accepted.ok, true);
  assert.equal(accepted.source.relations.length, 3);

  for (const state of ['accepted', 'ACCEPT', '', undefined, null, 1]) {
    const run = readRun();
    run.proposals[2].state = state;
    const applied = applyProducerDecisions(run, decide());
    assert.equal(applied.ok, false, String(state));
    assert.deepEqual(applied.diagnostics, [
      {
        severity: 'error',
        code: 'CEG_PRODUCER_OUTPUT_INVALID',
        path: 'proposals[2].state',
        message:
          'Proposal state must be one of PROPOSED, ACCEPTED, REJECTED, NEEDS_REVIEW.',
      },
    ]);
  }
});

test('every known proposal state still applies as documented', () => {
  for (const state of ['PROPOSED', 'NEEDS_REVIEW', 'REJECTED']) {
    const run = readRun();
    for (const proposal of run.proposals) proposal.state = state;
    const dropped = applyProducerDecisions(run, decide());
    assert.equal(dropped.ok, true, state);
    assert.equal(dropped.source.relations.length, 0, state);
    const chosen = applyProducerDecisions(
      run,
      decide(...run.proposals.map(({ id }) => ({ id, state: 'ACCEPTED' })))
    );
    assert.equal(chosen.ok, true, state);
    assert.equal(chosen.source.relations.length, 3, state);
  }
});

test('a decision with an unknown state names the known ones', () => {
  const run = readRun();
  const [{ id }] = run.proposals;
  const applied = applyProducerDecisions(
    run,
    decide({ id, state: 'accepted' })
  );
  assert.equal(applied.ok, false);
  assert.match(
    applied.diagnostics[0].message,
    /a state: PROPOSED, ACCEPTED, REJECTED, NEEDS_REVIEW\.$/
  );
});
