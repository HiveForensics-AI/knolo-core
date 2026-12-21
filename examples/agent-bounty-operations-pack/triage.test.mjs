import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  compareOfferSnapshots,
  reconcile,
  reconcilePortfolio,
  triageOpportunity,
} from './triage.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) =>
  JSON.parse(readFileSync(path.join(here, 'fixtures', name), 'utf8'));
const asOf = '2026-12-20T14:00:00Z';

test('a published contest is only ready to attempt, with zero earned', () => {
  const result = triageOpportunity(
    fixture('contest.json'),
    fixture('operator.json'),
    asOf
  );
  assert.equal(result.decision, 'ready-to-attempt');
  assert.equal(result.rewardType, 'contest');
  assert.equal(result.advertisedMinor, 100000);
  assert.equal(result.earnedMinor, 0);
  assert.deepEqual(result.commonRails, ['wise-hkd-bank']);
});

test('a stale listing and missing payout rail hold the work for rechecking', () => {
  const offer = fixture('contest.json');
  const operator = { payoutRails: ['wise-cny-alipay'] };
  const result = triageOpportunity(offer, operator, '2026-12-21T15:00:00Z');
  assert.equal(result.decision, 'hold');
  assert.deepEqual(result.reasons, [
    'payout-rail-unavailable',
    'snapshot-older-than-24h',
  ]);
});

test('AI prohibition or passed deadline skips an offer', () => {
  const offer = fixture('contest.json');
  offer.aiAllowed = false;
  const result = triageOpportunity(
    offer,
    fixture('operator.json'),
    '2026-12-29T00:00:00Z'
  );
  assert.equal(result.decision, 'skip');
  assert.ok(result.reasons.includes('ai-disallowed'));
  assert.ok(result.reasons.includes('deadline-passed'));
});

test('ineligible entrants are skipped and unknown eligibility is held', () => {
  const offer = fixture('contest.json');
  offer.entrantEligible = false;
  assert.deepEqual(
    triageOpportunity(offer, fixture('operator.json'), asOf).reasons,
    ['entrant-ineligible']
  );
  offer.entrantEligible = null;
  assert.deepEqual(
    triageOpportunity(offer, fixture('operator.json'), asOf).reasons,
    ['entrant-eligibility-unconfirmed']
  );
});

test('a newer listing that changes AI policy, prize, and acceptance is held', () => {
  const result = compareOfferSnapshots(
    fixture('contest.json'),
    fixture('contest-revised.json')
  );
  assert.equal(result.decision, 'hold-for-recheck');
  assert.deepEqual(result.changedFields, [
    'acceptanceCriteria',
    'aiAllowed',
    'rewardMinor',
  ]);
  assert.equal(result.sourceFactsNotVerifiedByTool, true);
});

test('payout rail order alone does not change the terms', () => {
  const later = fixture('contest.json');
  later.observedAt = '2026-12-20T13:00:00Z';
  later.payoutRails.reverse();
  const result = compareOfferSnapshots(fixture('contest.json'), later);
  assert.equal(result.decision, 'unchanged');
  assert.deepEqual(result.changedFields, []);
});

test('snapshot comparisons require increasing time and the same source', () => {
  const offer = fixture('contest.json');
  assert.throws(() => compareOfferSnapshots(offer, offer), /must be newer/);
  const other = {
    ...offer,
    observedAt: '2026-12-20T13:00:00Z',
    sourceUrl: 'https://example.org/other',
  };
  assert.throws(() => compareOfferSnapshots(offer, other), /same source URL/);
});

test('unknown funding and AI policy block an apparent match', () => {
  const offer = fixture('contest.json');
  offer.funding = 'unverified';
  offer.aiAllowed = null;
  offer.acceptanceCriteria = '';
  const result = triageOpportunity(offer, fixture('operator.json'), asOf);
  assert.equal(result.decision, 'hold');
  assert.deepEqual(result.reasons, [
    'ai-policy-unconfirmed',
    'acceptance-criteria-missing',
    'funding-unverified',
  ]);
});

test('the ledger keeps a USD award distinct from an HKD credit', () => {
  const result = reconcile(fixture('ledger.json'));
  assert.equal(result.state, 'paid');
  assert.equal(result.awardCurrency, 'USD');
  assert.equal(result.awardedMinor, 10000);
  assert.equal(result.appliedAwardMinor, 10000);
  assert.deepEqual(result.received, { HKD: 77500 });
  assert.equal(result.evidenceNotVerifiedByTool, true);
});

test('an announcement without a credit stays awarded and unpaid', () => {
  const events = fixture('ledger.json').slice(0, 2);
  const result = reconcile(events);
  assert.equal(result.state, 'awarded-unpaid');
  assert.deepEqual(result.received, {});
  assert.equal(result.outstandingAwardMinor, 10000);
});

test('a payment without an award and duplicate credit references fail closed', () => {
  const events = fixture('ledger.json');
  assert.throws(() => reconcile([events[2]]), /prior award/);
  assert.throws(() => reconcile([...events, events[2]]), /recorded twice/);
});

test('payment amounts cannot exceed the award or lose fractional units', () => {
  const events = fixture('ledger.json');
  const overpay = { ...events[2], appliedAwardMinor: 10001 };
  const fraction = { ...events[2], receivedMinor: 77500.5 };
  assert.throws(
    () => reconcile([...events.slice(0, 2), overpay]),
    /exceeds award/
  );
  assert.throws(
    () => reconcile([...events.slice(0, 2), fraction]),
    /safe integers/
  );
});

test('portfolio totals keep an unpaid submission separate from a paid award', () => {
  const result = reconcilePortfolio([
    {
      id: 'still-under-review',
      events: [
        {
          type: 'submitted',
          reference: 'https://example.org/submission/second',
        },
      ],
    },
    { id: 'synthetic-winner', events: fixture('ledger.json') },
  ]);
  assert.deepEqual(
    result.opportunities.map((item) => item.state),
    ['submitted', 'paid']
  );
  assert.deepEqual(result.awardedByCurrency, { USD: 10000 });
  assert.deepEqual(result.receivedByCurrency, { HKD: 77500 });
  assert.equal(result.evidenceNotVerifiedByTool, true);
});

test('portfolio refuses duplicate IDs and one credit reused for two jobs', () => {
  const events = fixture('ledger.json');
  const first = { id: 'first', events };
  assert.throws(
    () => reconcilePortfolio([first, { id: 'first', events }]),
    /ID missing or repeated/
  );
  const second = {
    id: 'second',
    events: [
      { ...events[0], reference: 'https://example.org/submission/second' },
      { ...events[1], reference: 'https://example.org/results/second' },
      events[2],
    ],
  };
  assert.throws(() => reconcilePortfolio([first, second]), /reference reused/);
});

test('two awards may cite the same public results page', () => {
  const shared = 'https://example.org/results/contest-round';
  const entry = (id) => ({
    id,
    events: [
      { type: 'submitted', reference: `https://example.org/submission/${id}` },
      {
        type: 'awarded',
        reference: shared,
        amountMinor: 10000,
        currency: 'USD',
      },
    ],
  });
  const result = reconcilePortfolio([entry('first'), entry('second')]);
  assert.deepEqual(result.awardedByCurrency, { USD: 20000 });
  assert.deepEqual(result.receivedByCurrency, {});
});

test('portfolio rejects totals beyond safe integer minor units', () => {
  const award = (id, amountMinor) => ({
    id,
    events: [
      { type: 'submitted', reference: `https://example.org/submission/${id}` },
      {
        type: 'awarded',
        reference: `https://example.org/results/${id}`,
        amountMinor,
        currency: 'USD',
      },
    ],
  });
  assert.throws(
    () =>
      reconcilePortfolio([award('a', Number.MAX_SAFE_INTEGER), award('b', 1)]),
    /overflow/
  );
});
