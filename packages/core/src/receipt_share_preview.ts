type Presence = 'present' | 'absent' | 'unexpected';
type CallerRedaction = 'declared' | 'none' | 'absent' | 'unexpected';
type CountedPresence =
  | { status: 'present'; count: number }
  | { status: 'absent' | 'unexpected' };

export type KnoloQueryReceiptSharePreview =
  | { status: 'unsupported' }
  | { status: 'incomplete' }
  | {
      status: 'recognized';
      callerRedaction: CallerRedaction;
      /** Field presence only, for legacy and committed caller layouts. */
      redactionConsistency: 'matches' | 'conflict' | 'unknown';
      queryReview: 'do-not-share-private-queries';
      fields: {
        caller: Presence;
        callerSalt: Presence;
        callerCommitment: Presence;
        recordDigest: Presence;
        queryText: Presence;
        queryPlan: Presence;
        planSearch: Presence | 'null' | 'empty';
        planTerms: CountedPresence;
        planFilters: CountedPresence;
        principal: Presence;
        policy: Presence;
        authorization: Presence;
        authorizationPrincipal: Presence;
        packMetadata: Presence;
        packReference: Presence;
        receiptId: Presence;
        imageId: Presence;
        createdAt: Presence;
        queryHits: CountedPresence;
        returnedSpans: CountedPresence;
      };
    };

const BUNDLE_VERSION = 'knolo-receipt-bundle-v1';
const QUERY_VERSION = 'openclaw-knolo-query-v1';
const MISSING = Symbol('missing');
const UNREADABLE = Symbol('unreadable');

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownField(record: unknown, key: string): unknown {
  if (record === MISSING) return MISSING;
  if (!isRecord(record)) return UNREADABLE;

  const field = Object.getOwnPropertyDescriptor(record, key);
  if (!field) return MISSING;
  return 'value' in field ? field.value : UNREADABLE;
}

function isNonemptyString(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0;
}

function searchPresence(value: unknown): Presence | 'null' | 'empty' {
  if (value === null) return 'null';
  if (value === '') return 'empty';
  return presence(value, (search) => typeof search === 'string');
}

function presence(
  value: unknown,
  expected: (value: unknown) => boolean
): Presence {
  if (value === MISSING) return 'absent';
  return expected(value) ? 'present' : 'unexpected';
}

function arrayCount(value: unknown): CountedPresence {
  if (value === MISSING) return { status: 'absent' };
  if (Array.isArray(value)) return { status: 'present', count: value.length };
  return { status: 'unexpected' };
}

function callerRedaction(marker: unknown): CallerRedaction {
  if (marker === MISSING) return 'absent';
  if (marker === null) return 'none';
  return ownField(marker, 'caller') === true ? 'declared' : 'unexpected';
}

function compareRedaction(
  marker: CallerRedaction,
  caller: Presence,
  salt: Presence,
  commitment: Presence,
  digest: Presence
): 'matches' | 'conflict' | 'unknown' {
  if (marker !== 'none' && marker !== 'declared') return 'unknown';

  // A redacted legacy receipt drops the digest. A committed receipt
  // retains it. No field contents are compared or verified here.
  const legacy = commitment === 'absent';
  const committed = commitment === 'present';
  if (marker === 'declared') {
    if (caller !== 'absent' || salt !== 'absent') return 'conflict';
    return (legacy && digest === 'absent') || (committed && digest === 'present')
      ? 'matches'
      : 'conflict';
  }
  if (caller !== 'present' || digest !== 'present') return 'conflict';
  return (legacy && salt === 'absent') || (committed && salt === 'present')
    ? 'matches'
    : 'conflict';
}

/**
 * Preview selected categories in a JSON-decoded portable query bundle.
 * "recognized" identifies the format only. Counts are array lengths. No
 * receipt, query term, filter or hit is copied into the preview.
 *
 * Caller redaction retains the query and may retain search terms in the plan.
 * Do not share a receipt for a private query. Use the existing verifier for
 * integrity checks.
 */
export function previewKnoloQueryReceiptSharing(
  bundle: unknown
): KnoloQueryReceiptSharePreview {
  if (
    ownField(bundle, 'version') !== BUNDLE_VERSION ||
    ownField(bundle, 'type') !== QUERY_VERSION
  ) {
    return { status: 'unsupported' };
  }

  const receipt = ownField(bundle, 'receipt');
  if (!isRecord(receipt)) return { status: 'incomplete' };
  const receiptVersion = ownField(receipt, 'version');
  if (receiptVersion === MISSING || receiptVersion === UNREADABLE) {
    return { status: 'incomplete' };
  }
  if (receiptVersion !== QUERY_VERSION) return { status: 'unsupported' };

  const pack = ownField(bundle, 'pack');
  const queryResult = ownField(receipt, 'queryResult');
  const plan = ownField(queryResult, 'plan');
  const textQuery = ownField(plan, 'textQuery');
  const authorization = ownField(receipt, 'authorization');
  const marker = callerRedaction(ownField(bundle, 'redacted'));
  const caller = presence(ownField(receipt, 'caller'), isRecord);
  const callerSalt = presence(ownField(receipt, 'callerSalt'), isNonemptyString);
  const callerCommitment = presence(
    ownField(receipt, 'callerCommitment'),
    isNonemptyString
  );
  const recordDigest = presence(
    ownField(receipt, 'recordDigest'),
    isNonemptyString
  );

  return {
    status: 'recognized',
    callerRedaction: marker,
    redactionConsistency: compareRedaction(
      marker,
      caller,
      callerSalt,
      callerCommitment,
      recordDigest
    ),
    queryReview: 'do-not-share-private-queries',
    fields: {
      caller,
      callerSalt,
      callerCommitment,
      recordDigest,
      queryText: presence(ownField(receipt, 'query'), isNonemptyString),
      queryPlan: presence(plan, isRecord),
      planSearch: searchPresence(ownField(plan, 'search')),
      planTerms: arrayCount(ownField(textQuery, 'terms')),
      planFilters: arrayCount(ownField(plan, 'filters')),
      principal: presence(ownField(bundle, 'principal'), isNonemptyString),
      policy: presence(ownField(bundle, 'policy'), isRecord),
      authorization: presence(authorization, isRecord),
      authorizationPrincipal: presence(
        ownField(authorization, 'principal'),
        isNonemptyString
      ),
      packMetadata: presence(pack, isRecord),
      packReference: presence(ownField(pack, 'reference'), isNonemptyString),
      receiptId: presence(ownField(receipt, 'receiptId'), isNonemptyString),
      imageId: presence(ownField(receipt, 'imageId'), isNonemptyString),
      createdAt: presence(ownField(receipt, 'createdAt'), isNonemptyString),
      queryHits: arrayCount(ownField(queryResult, 'hits')),
      returnedSpans: arrayCount(ownField(receipt, 'returned')),
    },
  };
}
