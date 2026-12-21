// Deterministic, offline decision support for a public bounty snapshot.
// This does not decide whether a sponsor is trustworthy or whether payment is due.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const rails = new Set(['wise-hkd-bank', 'wise-cny-alipay', 'paypal']);
const fundingStates = new Set(['escrowed', 'promised', 'unverified']);

function isoDate(value, field) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(value)) {
    throw new TypeError(`${field} must be an ISO date-time`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new TypeError(`${field} is invalid`);
  return date;
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function requireObject(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${field} must be an object`);
  }
  return value;
}

/**
 * A ready decision permits investigation and work. It is never a promise of an
 * award or payment. Every input must be a dated snapshot supplied by the user.
 */
export function triageOpportunity(input, operator, asOf) {
  const offer = requireObject(input, 'offer');
  const person = requireObject(operator, 'operator');
  const clock = isoDate(asOf, 'asOf');
  const observed = isoDate(offer.observedAt, 'observedAt');
  const deadline = isoDate(offer.deadline, 'deadline');
  if (observed > clock) throw new RangeError('observedAt is after asOf');
  if (!Array.isArray(offer.payoutRails) || !Array.isArray(person.payoutRails)) {
    throw new TypeError('payoutRails must be arrays');
  }
  if (
    !offer.payoutRails.every((rail) => rails.has(rail)) ||
    !person.payoutRails.every((rail) => rails.has(rail))
  ) {
    throw new TypeError('unknown payout rail');
  }
  if (!fundingStates.has(offer.funding))
    throw new TypeError('invalid funding state');
  if (![true, false, null].includes(offer.aiAllowed)) {
    throw new TypeError('aiAllowed must be true, false, or null');
  }
  if (![true, false, null].includes(offer.entrantEligible)) {
    throw new TypeError('entrantEligible must be true, false, or null');
  }
  if (!['fixed', 'contest'].includes(offer.rewardType)) {
    throw new TypeError('rewardType must be fixed or contest');
  }
  if (!Number.isSafeInteger(offer.rewardMinor) || offer.rewardMinor < 0) {
    throw new TypeError('rewardMinor must be a nonnegative safe integer');
  }
  if (!/^[A-Z]{3}$/.test(offer.currency ?? '')) {
    throw new TypeError('currency must be an ISO-style three-letter code');
  }

  const skip = [];
  const hold = [];
  const commonRails = offer.payoutRails.filter((rail) =>
    person.payoutRails.includes(rail)
  );
  if (offer.aiAllowed === false) skip.push('ai-disallowed');
  if (offer.entrantEligible === false) skip.push('entrant-ineligible');
  if (deadline <= clock) skip.push('deadline-passed');
  if (offer.aiAllowed === null) hold.push('ai-policy-unconfirmed');
  if (offer.entrantEligible === null)
    hold.push('entrant-eligibility-unconfirmed');
  if (!/^https:\/\//.test(text(offer.sourceUrl)))
    hold.push('source-url-missing');
  if (!text(offer.acceptanceCriteria)) hold.push('acceptance-criteria-missing');
  if (offer.funding === 'unverified') hold.push('funding-unverified');
  if (commonRails.length === 0) hold.push('payout-rail-unavailable');
  if (offer.competingWork === true) hold.push('competing-work-check');
  if (clock - observed > 24 * 60 * 60 * 1000)
    hold.push('snapshot-older-than-24h');

  return {
    version: 'agent-bounty-triage-v1',
    decision: skip.length ? 'skip' : hold.length ? 'hold' : 'ready-to-attempt',
    reasons: [...skip, ...hold],
    commonRails,
    rewardType: offer.rewardType,
    funding: offer.funding,
    currency: offer.currency,
    advertisedMinor: offer.rewardMinor,
    earnedMinor: 0,
    observedAt: observed.toISOString(),
    asOf: clock.toISOString(),
    sourceUrl: text(offer.sourceUrl),
  };
}

/** Compare two dated reports about the same public offer; neither is authenticated here. */
export function compareOfferSnapshots(previousInput, currentInput) {
  const previous = requireObject(previousInput, 'previous offer');
  const current = requireObject(currentInput, 'current offer');
  const before = isoDate(previous.observedAt, 'previous observedAt');
  const after = isoDate(current.observedAt, 'current observedAt');
  if (after <= before)
    throw new RangeError('current observation must be newer');
  const sourceUrl = text(previous.sourceUrl);
  if (!sourceUrl || sourceUrl !== text(current.sourceUrl)) {
    throw new Error('snapshots must name the same source URL');
  }
  const fields = [
    'deadline',
    'acceptanceCriteria',
    'aiAllowed',
    'entrantEligible',
    'funding',
    'rewardType',
    'rewardMinor',
    'currency',
    'payoutRails',
  ];
  const normalize = (field, value) =>
    field === 'payoutRails'
      ? Array.isArray(value)
        ? [...value].sort()
        : value
      : field === 'acceptanceCriteria'
        ? text(value)
        : value;
  const changedFields = fields.filter(
    (field) =>
      JSON.stringify(normalize(field, previous[field])) !==
      JSON.stringify(normalize(field, current[field]))
  );
  return {
    version: 'agent-bounty-snapshot-drift-v1',
    decision: changedFields.length ? 'hold-for-recheck' : 'unchanged',
    changedFields,
    sourceUrl,
    previousObservedAt: before.toISOString(),
    currentObservedAt: after.toISOString(),
    sourceFactsNotVerifiedByTool: true,
  };
}

/** Reconcile one submission's events without treating an award as cash. */
export function reconcile(events) {
  if (!Array.isArray(events)) throw new TypeError('events must be an array');
  let submitted = false;
  let awarded = null;
  let awardCurrency = null;
  let applied = 0;
  const receivedByCurrency = new Map();
  const paymentRefs = new Set();
  for (const event of events) {
    requireObject(event, 'event');
    if (!text(event.reference))
      throw new TypeError('each event needs an evidence reference');
    if (event.type === 'submitted') {
      if (submitted) throw new Error('submission recorded twice');
      submitted = true;
    } else if (event.type === 'awarded') {
      if (!submitted || awarded !== null)
        throw new Error('award needs one prior submission');
      if (!Number.isSafeInteger(event.amountMinor) || event.amountMinor < 0) {
        throw new TypeError('award amountMinor must be nonnegative');
      }
      if (!/^[A-Z]{3}$/.test(event.currency ?? '')) {
        throw new TypeError(
          'award currency must be an ISO-style three-letter code'
        );
      }
      awarded = event.amountMinor;
      awardCurrency = event.currency;
    } else if (event.type === 'payment') {
      if (awarded === null) throw new Error('payment needs a prior award');
      if (paymentRefs.has(event.reference))
        throw new Error('payment reference recorded twice');
      if (
        !Number.isSafeInteger(event.appliedAwardMinor) ||
        event.appliedAwardMinor <= 0 ||
        !Number.isSafeInteger(event.receivedMinor) ||
        event.receivedMinor <= 0
      ) {
        throw new TypeError('payment amounts must be positive safe integers');
      }
      if (!/^[A-Z]{3}$/.test(event.receivedCurrency ?? '')) {
        throw new TypeError(
          'receivedCurrency must be an ISO-style three-letter code'
        );
      }
      if (
        !Number.isSafeInteger(applied + event.appliedAwardMinor) ||
        applied + event.appliedAwardMinor > awarded
      )
        throw new Error('payment exceeds award');
      const newReceived =
        (receivedByCurrency.get(event.receivedCurrency) ?? 0) +
        event.receivedMinor;
      if (!Number.isSafeInteger(newReceived))
        throw new Error('received amount overflow');
      paymentRefs.add(event.reference);
      applied += event.appliedAwardMinor;
      receivedByCurrency.set(event.receivedCurrency, newReceived);
    } else {
      throw new TypeError(`unknown event type: ${event.type}`);
    }
  }
  return {
    version: 'agent-bounty-ledger-v1',
    state:
      applied > 0
        ? applied >= awarded
          ? 'paid'
          : 'partly-paid'
        : awarded !== null
          ? 'awarded-unpaid'
          : submitted
            ? 'submitted'
            : 'found',
    awardCurrency,
    awardedMinor: awarded ?? 0,
    appliedAwardMinor: applied,
    outstandingAwardMinor: (awarded ?? 0) - applied,
    received: Object.fromEntries(
      [...receivedByCurrency].sort(([a], [b]) => a.localeCompare(b))
    ),
    evidenceNotVerifiedByTool: true,
  };
}

/** Aggregate separately identified opportunities without reusing evidence. */
export function reconcilePortfolio(entries) {
  if (!Array.isArray(entries)) throw new TypeError('entries must be an array');
  const ids = new Set();
  const paymentOwners = new Map();
  const awardedByCurrency = new Map();
  const receivedByCurrency = new Map();
  const opportunities = [];
  const add = (totals, currency, amount) => {
    const next = (totals.get(currency) ?? 0) + amount;
    if (!Number.isSafeInteger(next))
      throw new Error('portfolio amount overflow');
    totals.set(currency, next);
  };
  for (const rawEntry of entries) {
    const entry = requireObject(rawEntry, 'opportunity');
    const id = text(entry.id);
    if (!id || ids.has(id))
      throw new Error('opportunity ID missing or repeated');
    ids.add(id);
    const result = reconcile(entry.events);
    for (const event of entry.events) {
      if (event.type !== 'payment') continue;
      const reference = text(event.reference);
      const owner = paymentOwners.get(reference);
      if (owner && owner !== id)
        throw new Error('payment reference reused across opportunities');
      paymentOwners.set(reference, id);
    }
    if (result.awardCurrency)
      add(awardedByCurrency, result.awardCurrency, result.awardedMinor);
    for (const [currency, amount] of Object.entries(result.received)) {
      add(receivedByCurrency, currency, amount);
    }
    opportunities.push({
      id,
      state: result.state,
      awardedMinor: result.awardedMinor,
      awardCurrency: result.awardCurrency,
      received: result.received,
    });
  }
  return {
    version: 'agent-bounty-portfolio-v1',
    opportunities,
    awardedByCurrency: Object.fromEntries(
      [...awardedByCurrency].sort(([a], [b]) => a.localeCompare(b))
    ),
    receivedByCurrency: Object.fromEntries(
      [...receivedByCurrency].sort(([a], [b]) => a.localeCompare(b))
    ),
    evidenceNotVerifiedByTool: true,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [offerPath, operatorPath, asOf] = process.argv.slice(2);
  if (!offerPath || !operatorPath || !asOf) {
    console.error(
      'usage: node triage.mjs <offer.json> <operator.json> <as-of-ISO>'
    );
    process.exitCode = 2;
  } else {
    const offer = JSON.parse(readFileSync(offerPath, 'utf8'));
    const operator = JSON.parse(readFileSync(operatorPath, 'utf8'));
    console.log(
      JSON.stringify(triageOpportunity(offer, operator, asOf), null, 2)
    );
  }
}
