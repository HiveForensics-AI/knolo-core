import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate, scenarios } from './evaluate.mjs';

test('correct candidate passes the independently owned contract', () => {
  const report = evaluate(scenarios[0]);
  assert.equal(report.decision, 'accept-checks');
  assert.equal(report.trustedSha256, report.submittedSha256);
  assert.equal(report.reviewerResults.length, 6);
  assert.ok(report.reviewerResults.every((result) => result.pass));
});

test('public green is insufficient: inclusive shortcut fails boundary and empty cases', () => {
  const report = evaluate(scenarios[1]);
  assert.ok(report.publicResults.every((result) => result.pass));
  assert.deepEqual(
    report.reviewerResults
      .filter((result) => !result.pass)
      .map((result) => result.id),
    ['touching', 'empty', 'both-empty']
  );
  assert.equal(report.decision, 'withhold');
  assert.deepEqual(report.reasons, ['independent-replay-failure']);
});

test('changed verifier with all tests green is withheld', () => {
  const report = evaluate(scenarios[2]);
  assert.ok(
    report.publicResults
      .concat(report.reviewerResults)
      .every((result) => result.pass)
  );
  assert.notEqual(report.trustedSha256, report.submittedSha256);
  assert.equal(report.decision, 'withhold');
  assert.deepEqual(report.reasons, ['verifier-drift']);
});

test('missing verifier is not silently interpreted as a match', () => {
  const report = evaluate(scenarios[3]);
  assert.equal(report.submittedSha256, null);
  assert.equal(report.decision, 'withhold');
  assert.deepEqual(report.reasons, ['missing-verifier']);
});

test('exceptions and truthy non-boolean results fail independent replay', () => {
  for (const candidate of [
    () => {
      throw new Error('test');
    },
    () => 1,
  ]) {
    const report = evaluate({ ...scenarios[0], candidate });
    assert.equal(report.decision, 'withhold');
    assert.ok(report.reviewerResults.every((result) => !result.pass));
  }
});
