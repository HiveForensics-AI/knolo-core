import { canonicalCbor, digestDomain, type CborValue } from './cbor.js';
import {
  knowledgePolicyRootV5,
  mountKnowledgeImageV5,
  verifyKnowledgeImageV5,
  type KnowledgeImageV5,
  type KnowledgePolicyV1,
} from './knowledge_image_v5.js';
import {
  textQueryMatcherOfV1,
  verifyKnowledgeQueryResultV5,
  type KnowledgeQueryResultV5,
} from './knowledge_query_v5.js';
import {
  collapseUnicode17WhiteSpace,
  foldUnicodeNfkcCasefoldV2,
} from './unicode_nfkc_casefold_v2.js';
import {
  assertPolicyRuleRecords,
  evaluateKnowledgeQueryPolicyV5,
  type KnowledgeAuthorizationResultV1,
} from './knowledge_policy_v5.js';
import { assertWithinSerializationBudget } from './cbor.js';
import { sha256Hex } from './utils/sha256.js';
import { getTextEncoder } from './utils/utf8.js';

// References to built-ins taken when the module loads, as in
// knowledge_query_v5.ts (built-ins are assumed not polluted; a convention, not
// a defence).
const hasOwnPropertyV1 = Function.prototype.call.bind(
  Object.prototype.hasOwnProperty
) as (value: object, key: PropertyKey) => boolean;
const rbReflectGetOwnPropertyDescriptorV1 = Reflect.getOwnPropertyDescriptor;
const arrayIsArrayV1 = Array.isArray;

// The value of an own data property of a record (an object that is not an
// array), read from its descriptor; undefined for anything else. Nothing is
// read from a prototype and no getter runs.
function ownRecordField(value: unknown, key: string): unknown {
  if (value === null || typeof value !== 'object' || arrayIsArrayV1(value))
    return undefined;
  const descriptor = rbReflectGetOwnPropertyDescriptorV1(value, key);
  return descriptor !== undefined && hasOwnPropertyV1(descriptor, 'value')
    ? descriptor.value
    : undefined;
}

export const KNOLO_RECEIPT_BUNDLE_VERSION = 'knolo-receipt-bundle-v1';
export const OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION = 'openclaw-knolo-query-v1';
/**
 * A query record whose plan sets textQuery.matcher to 'unicode-nfkc-v2'.
 * openclaw-knolo-query-v1 records never carry textQuery.matcher, so their
 * digest-covered bytes stay the same (docs/guides/receipt-bundle.md).
 */
export const OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2 =
  'openclaw-knolo-query-v2';
export const KNOLO_MCP_EVIDENCE_RECEIPT_VERSION =
  'knolo-mcp-evidence-receipt-v1';

const QUERY_DIGEST_DOMAIN = 'openclaw-query-receipt';
const HEX_64 = /^[a-f0-9]{64}$/;
const STATE_ROOT = /^sha256-[a-f0-9]{64}$/;
const QUERY_ID = /^qr_[a-f0-9]{24}$/;
const EVIDENCE_ID = /^er_[a-f0-9]{24}$/;
const PACK_REF = /^[a-z0-9-]+\/[a-z0-9-]+@[^@\s]+$/;
const MATCHES = new Set(['all', 'any', 'partial', 'none']);
const EVIDENCE_TOOLS = new Set([
  'knolo_kar_evaluate',
  'knolo_kar_verify',
  'knolo_cortex_verify',
  'knolo_kite_evaluate',
  'knolo_kite_verify',
]);
const QUERY_FIELDS = [
  'version',
  'receiptId',
  'recordDigest',
  'createdAt',
  'imageId',
  'byteSha256',
  'stateRoot',
  'caller',
  'query',
  'match',
  'hitCount',
  'durationMs',
  'queryResult',
  'authorization',
  'returned',
] as const;
const EVIDENCE_FIELDS = [
  'version',
  'receiptId',
  'recordDigest',
  'createdAt',
  'imageId',
  'byteSha256',
  'stateRoot',
  'caller',
  'tool',
  'graphSha256',
  'outcome',
] as const;

export type KnoloReceiptBundleV1 = {
  version: typeof KNOLO_RECEIPT_BUNDLE_VERSION;
  type:
    | typeof OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION
    | typeof OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2
    | typeof KNOLO_MCP_EVIDENCE_RECEIPT_VERSION;
  pack: {
    byteSha256: string;
    stateRoot: string;
    reference?: string;
  };
  principal: string;
  policy: KnowledgePolicyV1;
  redacted: { caller: true } | null;
  receipt: Record<string, unknown>;
};

export type KnoloReceiptBundleReportV1 = {
  ok: true;
  version: typeof KNOLO_RECEIPT_BUNDLE_VERSION;
  type: KnoloReceiptBundleV1['type'];
  receiptId: string;
  byteSha256: string;
  stateRoot: string;
  principal: string;
  redactedCaller: boolean;
  integrity: 'record-and-replay' | 'record-and-pins';
  decision?: KnowledgeAuthorizationResultV1['decision'];
  tool?: string;
  toolReplayed?: false;
};

/**
 * Verify a portable receipt bundle against image bytes.
 * The image hash and stateRoot are the keys. A local receipt id is not.
 * Evidence checks the record digest and the pins. It does not replay the tool.
 */
export function verifyKnoloReceiptBundleV1(
  bundle: unknown,
  image: ArrayBufferLike | Uint8Array
): KnoloReceiptBundleReportV1 {
  const parsed = parseBundle(bundle);
  const bytes = asBytes(image);
  const byteSha256 = sha256Hex(bytes);
  if (
    byteSha256 !== parsed.pack.byteSha256 ||
    byteSha256 !== parsed.receiptByteSha256
  ) {
    throw new Error('Receipt bundle pack byte digest mismatch.');
  }
  verifyKnowledgeImageV5(bytes);
  const mounted = mountKnowledgeImageV5(bytes);
  if (
    mounted.stateRoot !== parsed.pack.stateRoot ||
    mounted.stateRoot !== parsed.receiptStateRoot
  ) {
    throw new Error('Receipt bundle state root mismatch.');
  }
  if (knowledgePolicyRootV5(parsed.policy) !== mounted.commit.policyRoot) {
    throw new Error('Receipt bundle policy root mismatch.');
  }
  if (isQueryReceiptType(parsed.type)) {
    return verifyQuery(parsed, mounted);
  }
  return verifyEvidence(parsed, mounted);
}

type ParsedBundle = {
  type: KnoloReceiptBundleV1['type'];
  pack: KnoloReceiptBundleV1['pack'];
  principal: string;
  policy: KnowledgePolicyV1;
  redactedCaller: boolean;
  receipt: Record<string, unknown>;
  receiptByteSha256: string;
  receiptStateRoot: string;
};

function isQueryReceiptType(
  type: unknown
): type is
  | typeof OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION
  | typeof OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2 {
  return (
    type === OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION ||
    type === OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2
  );
}

// An openclaw-knolo-query-v1 record predates textQuery.matcher and never
// carries it. An openclaw-knolo-query-v2 record always carries
// matcher 'unicode-nfkc-v2'. Any other combination is rejected.
function assertQueryVersionMatchesPlan(
  type: KnoloReceiptBundleV1['type'],
  queryResult: KnowledgeQueryResultV5
): void {
  // Own data fields of records only: a plan or textQuery that is an array or
  // a primitive has no matcher, and no prototype is consulted.
  const textQuery = ownRecordField(
    ownRecordField(queryResult, 'plan'),
    'textQuery'
  );
  const hasMatcher =
    textQuery !== null &&
    typeof textQuery === 'object' &&
    !arrayIsArrayV1(textQuery) &&
    hasOwnPropertyV1(textQuery, 'matcher');
  const matcher = ownRecordField(textQuery, 'matcher');
  const ok =
    type === OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2
      ? matcher === 'unicode-nfkc-v2'
      : !hasMatcher;
  if (!ok)
    throw new Error(
      'Query receipt version does not match the text query matcher.'
    );
}

function verifyQuery(
  bundle: ParsedBundle,
  image: KnowledgeImageV5
): KnoloReceiptBundleReportV1 {
  const receipt = bundle.receipt;
  requireFields(
    receipt,
    ['query', 'queryResult', 'authorization', 'returned'],
    'Query receipt'
  );
  if (bundle.redactedCaller) {
    rejectFields(receipt, ['caller', 'recordDigest'], 'Redacted query receipt');
    rejectUnknown(receipt, QUERY_FIELDS, 'Redacted query receipt');
  } else {
    requireFields(receipt, ['caller', 'recordDigest'], 'Query receipt');
    rejectUnknown(receipt, QUERY_FIELDS, 'Query receipt');
    const digest = stringField(receipt, 'recordDigest', 'Query receipt');
    if (!STATE_ROOT.test(digest) || digest !== queryRecordDigest(receipt)) {
      throw new Error('Receipt bundle record digest mismatch.');
    }
    parseCaller(receipt.caller);
  }
  const query = stringField(receipt, 'query', 'Query receipt');
  if (!query) throw new Error('Query receipt is missing the query text.');
  // The receipt's query result is part of the bundle snapshot: the replay,
  // the authorization, the query-text check and the match check all see this
  // one copy. The replay runs first, for both receipt versions, so a query
  // result or plan that is not a record (null, a primitive, an array, an EQL
  // string) gets the replay message; after it, the query result and its plan
  // are records and hits is an array of records.
  const queryResult = receipt.queryResult as KnowledgeQueryResultV5;
  try {
    verifyKnowledgeQueryResultV5(image, queryResult);
  } catch (error) {
    throw new Error(
      `Receipt bundle query result mismatch: ${messageOf(error)}`
    );
  }
  assertQueryVersionMatchesPlan(bundle.type, queryResult);
  let expected: KnowledgeAuthorizationResultV1;
  try {
    expected = evaluateKnowledgeQueryPolicyV5(
      image,
      queryResult,
      bundle.policy,
      bundle.principal,
      'query'
    );
  } catch (error) {
    throw new Error(
      `Receipt bundle authorization mismatch: ${messageOf(error)}`
    );
  }
  const authorizationRecord = record(
    receipt.authorization,
    'Receipt bundle authorization'
  );
  if (
    JSON.stringify(canonicalizeJson(expected)) !==
    JSON.stringify(canonicalizeJson(authorizationRecord))
  ) {
    throw new Error('Receipt bundle authorization mismatch.');
  }
  checkQueryExtras(receipt, image, expected, queryResult);
  return {
    ok: true,
    version: KNOLO_RECEIPT_BUNDLE_VERSION,
    type: bundle.type,
    receiptId: stringField(receipt, 'receiptId', 'Query receipt'),
    byteSha256: bundle.pack.byteSha256,
    stateRoot: image.stateRoot,
    principal: bundle.principal,
    redactedCaller: bundle.redactedCaller,
    integrity: 'record-and-replay',
    decision: expected.decision,
  };
}

function verifyEvidence(
  bundle: ParsedBundle,
  image: KnowledgeImageV5
): KnoloReceiptBundleReportV1 {
  const receipt = bundle.receipt;
  requireFields(
    receipt,
    ['tool', 'graphSha256', 'outcome'],
    'Evidence receipt'
  );
  if (bundle.redactedCaller) {
    rejectFields(
      receipt,
      ['caller', 'recordDigest'],
      'Redacted evidence receipt'
    );
    rejectUnknown(receipt, EVIDENCE_FIELDS, 'Redacted evidence receipt');
    rejectUnknown(
      record(receipt.outcome, 'Evidence outcome'),
      ['status', 'ok', 'code', 'roots'],
      'Redacted evidence outcome'
    );
  } else {
    requireFields(receipt, ['caller', 'recordDigest'], 'Evidence receipt');
    rejectUnknown(receipt, EVIDENCE_FIELDS, 'Evidence receipt');
    const digest = stringField(receipt, 'recordDigest', 'Evidence receipt');
    if (!HEX_64.test(digest) || digest !== evidenceRecordDigest(receipt)) {
      throw new Error('Receipt bundle record digest mismatch.');
    }
    parseCaller(receipt.caller);
  }
  const tool = stringField(receipt, 'tool', 'Evidence receipt');
  if (!EVIDENCE_TOOLS.has(tool)) {
    throw new Error('Evidence receipt tool is not a Knolo evidence tool.');
  }
  if (!(
    receipt.graphSha256 === null ||
    (typeof receipt.graphSha256 === 'string' &&
      HEX_64.test(receipt.graphSha256))
  )) {
    throw new Error('Evidence receipt graph digest is invalid.');
  }
  parseOutcome(receipt.outcome);
  return {
    ok: true,
    version: KNOLO_RECEIPT_BUNDLE_VERSION,
    type: KNOLO_MCP_EVIDENCE_RECEIPT_VERSION,
    receiptId: stringField(receipt, 'receiptId', 'Evidence receipt'),
    byteSha256: bundle.pack.byteSha256,
    stateRoot: image.stateRoot,
    principal: bundle.principal,
    redactedCaller: bundle.redactedCaller,
    integrity: 'record-and-pins',
    tool,
    toolReplayed: false,
  };
}

const BUNDLE_TOP_LEVEL_KEYS_V1 = new Set([
  'version',
  'type',
  'pack',
  'principal',
  'policy',
  'redacted',
  'receipt',
]);

function parseBundle(value: unknown): ParsedBundle {
  record(value, 'Receipt bundle');
  const bundle = snapshotBundleValue(value, new Set(), '', 0, {
    visits: 0,
    primitives: 0,
  }) as Record<string, unknown>;
  rejectUnknown(
    bundle,
    ['version', 'type', 'pack', 'principal', 'policy', 'redacted', 'receipt'],
    'Receipt bundle'
  );
  if (
    !own(bundle, 'version') ||
    bundle.version !== KNOLO_RECEIPT_BUNDLE_VERSION
  ) {
    throw new Error('Unsupported receipt bundle.');
  }
  if (
    !own(bundle, 'type') ||
    (!isQueryReceiptType(bundle.type) &&
      bundle.type !== KNOLO_MCP_EVIDENCE_RECEIPT_VERSION)
  ) {
    throw new Error('Unsupported receipt bundle type.');
  }
  const pack = record(
    own(bundle, 'pack') ? bundle.pack : undefined,
    'Receipt bundle pack'
  );
  rejectUnknown(
    pack,
    ['byteSha256', 'stateRoot', 'reference'],
    'Receipt bundle pack'
  );
  const byteSha256 = stringField(pack, 'byteSha256', 'Receipt bundle pack');
  const stateRoot = stringField(pack, 'stateRoot', 'Receipt bundle pack');
  if (!HEX_64.test(byteSha256) || !STATE_ROOT.test(stateRoot)) {
    throw new Error('Receipt bundle pack pin is invalid.');
  }
  if (own(pack, 'reference') && pack.reference !== undefined) {
    const reference = stringField(pack, 'reference', 'Receipt bundle pack');
    if (!PACK_REF.test(reference)) {
      throw new Error('Receipt bundle pack reference is invalid.');
    }
  }
  const principal = stringField(bundle, 'principal', 'Receipt bundle');
  if (!principal) throw new Error('Receipt bundle principal is empty.');
  const policy = (
    own(bundle, 'policy') ? bundle.policy : undefined
  ) as KnowledgePolicyV1;
  try {
    // A record first (an array or a primitive is rejected before any field
    // is read), then rules that are an array of records.
    assertPolicyRuleRecords(policy);
    knowledgePolicyRootV5(policy);
  } catch (error) {
    throw new Error(`Receipt bundle policy is invalid: ${messageOf(error)}`);
  }
  const redactedCaller = parseRedacted(
    own(bundle, 'redacted') ? bundle.redacted : undefined
  );
  const receipt = record(
    own(bundle, 'receipt') ? bundle.receipt : undefined,
    'Receipt'
  );
  const version = stringField(receipt, 'version', 'Receipt');
  if (version !== bundle.type) {
    throw new Error('Receipt version does not match the bundle type.');
  }
  const receiptId = stringField(receipt, 'receiptId', 'Receipt');
  const idPattern = isQueryReceiptType(bundle.type) ? QUERY_ID : EVIDENCE_ID;
  if (!idPattern.test(receiptId)) throw new Error('Receipt id is invalid.');
  const createdAt = stringField(receipt, 'createdAt', 'Receipt');
  if (!createdAt) throw new Error('Receipt createdAt is empty.');
  const imageId = stringField(receipt, 'imageId', 'Receipt');
  if (!imageId) throw new Error('Receipt imageId is empty.');
  const receiptByteSha256 = stringField(receipt, 'byteSha256', 'Receipt');
  const receiptStateRoot = stringField(receipt, 'stateRoot', 'Receipt');
  if (!HEX_64.test(receiptByteSha256) || !STATE_ROOT.test(receiptStateRoot)) {
    throw new Error('Receipt image pin is invalid.');
  }
  if (
    own(receipt, 'match') &&
    receipt.match !== undefined &&
    (typeof receipt.match !== 'string' || !MATCHES.has(receipt.match))
  ) {
    throw new Error('Query receipt match is invalid.');
  }
  return {
    type: bundle.type,
    pack: pack as ParsedBundle['pack'],
    principal,
    policy,
    redactedCaller,
    receipt,
    receiptByteSha256,
    receiptStateRoot,
  };
}

function parseRedacted(value: unknown): boolean {
  if (value === null) return false;
  const redacted = record(value, 'Receipt bundle redaction');
  rejectUnknown(redacted, ['caller'], 'Receipt bundle redaction');
  if (!own(redacted, 'caller') || redacted.caller !== true) {
    throw new Error('Receipt bundle redaction must name the caller.');
  }
  return true;
}

function checkQueryExtras(
  receipt: Record<string, unknown>,
  image: KnowledgeImageV5,
  authorization: KnowledgeAuthorizationResultV1,
  queryResult: KnowledgeQueryResultV5
): void {
  checkQueryText(receipt, queryResult);
  checkQueryMatch(receipt, queryResult, authorization.allowedHits.length);
  if (own(receipt, 'hitCount') && receipt.hitCount !== undefined) {
    if (
      !isNonNegativeSafeInt(receipt.hitCount) ||
      receipt.hitCount !== authorization.allowedHits.length
    ) {
      throw new Error('Receipt bundle hit count mismatch.');
    }
  }
  if (
    own(receipt, 'durationMs') &&
    receipt.durationMs !== undefined &&
    !isNonNegativeSafeInt(receipt.durationMs)
  ) {
    throw new Error('Receipt bundle duration is invalid.');
  }
  if (!Array.isArray(receipt.returned)) {
    throw new Error('Query receipt returned entries are invalid.');
  }
  // The snapshot copy is an ordinary array whose holes are absent indices.
  // Walking its own keys, not its length, keeps this bounded when a Proxy
  // reported a huge length and no index.
  const returnedKeys = Reflect.ownKeys(receipt.returned);
  const returnedPresent =
    returnedKeys[returnedKeys.length - 1] === 'length'
      ? returnedKeys.length - 1
      : returnedKeys.length;
  for (let index = 0; index < receipt.returned.length; index += 1) {
    if (
      (index >= returnedPresent || returnedKeys[index] !== `${index}`) &&
      (index >= returnedPresent || !own(receipt.returned, index))
    ) {
      throw new Error('Query receipt returned entries are invalid.');
    }
    const entry = receipt.returned[index];
    const span = record(entry, 'Query receipt span');
    rejectUnknown(span, ['objectId', 'start', 'end'], 'Query receipt span');
    const objectId = stringField(span, 'objectId', 'Query receipt span');
    const start = own(span, 'start') ? span.start : undefined;
    const end = own(span, 'end') ? span.end : undefined;
    if (
      !authorization.allowedHits.some((hit) => hit.objectId === objectId) ||
      !isNonNegativeSafeInt(start) ||
      !isNonNegativeSafeInt(end)
    ) {
      throw new Error('Receipt bundle returned an unauthorized object.');
    }
    const object = image.objects.find((candidate) => candidate.id === objectId);
    if (!object || end < start || end > object.bytes.length) {
      throw new Error('Receipt bundle evidence range is invalid.');
    }
  }
}

/**
 * The plan is replayed and its roots are checked, but the human-readable
 * `query` is a separate field. A caller-redacted bundle has no record digest,
 * so nothing else binds that text to the plan: without this check a reader
 * could be shown "refund policy" next to a plan that searched for something
 * else, and the bundle would still verify.
 *
 * Necessary consistency check: every term in the plan must appear (after
 * folding) as a substring of the recorded query text (or its unescaped form).
 * Words the search drops (stopwords, short words, `or`) may be absent from the
 * plan, so this does not prove the plan was derived from the query; it catches
 * obvious query/plan mismatches while replay verifies the plan and hits.
 */
function checkQueryText(
  receipt: Record<string, unknown>,
  queryResult: KnowledgeQueryResultV5
): void {
  const query = receipt.query;
  const textQuery = queryResult.plan.textQuery;
  const terms = textQuery?.terms;
  if (typeof query !== 'string' || terms === undefined) return;
  // Cap receipt.query before Unicode folding so untrusted external bundles
  // cannot trigger multi-megabyte folding work during verification.
  const MAX_RECEIPT_QUERY_BYTES = 64 * 1024;
  if (
    query.length > MAX_RECEIPT_QUERY_BYTES ||
    getTextEncoder().encode(query).byteLength > MAX_RECEIPT_QUERY_BYTES
  ) {
    throw new Error('Receipt bundle query text exceeds maximum byte length.');
  }
  const unescaped = query.replace(/\\(["\\])/g, '$1');
  const v2 = textQueryMatcherOfV1(textQuery) === 'unicode-nfkc-v2';
  // The recorded query and its unescaped form are folded once each, before
  // the loop. A legacy-v1 term is compared as written, as on main. A
  // unicode-nfkc-v2 term is folded once, and its folded form once more only
  // when it is not found (the non-idempotent case in queryTextHasTermV2).
  const fold = v2 ? foldTextV2 : foldTextLegacy;
  const foldedQuery = fold(query);
  const foldedUnescaped = fold(unescaped);
  for (let index = 0; index < terms.length; index++) {
    const text = terms[index].text;
    const found = v2
      ? queryTextHasTermV2(query, unescaped, foldedQuery, foldedUnescaped, text)
      : foldedQuery.includes(text) || foldedUnescaped.includes(text);
    if (!found)
      throw new Error('Receipt bundle query text does not match its plan.');
  }
}

function foldTextLegacy(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, ' ');
}

// unicode-nfkc-v2 compares with the frozen Unicode 17.0 fold, never the
// host's toLowerCase or normalize. A term matches when its fold is in the fold
// of the recorded query or of its unescaped form (\" and \\ escapes
// removed). The one other case is a word that folding changes again (more
// than 30 combining marks in a row, see KIP-0007): the plan then holds the
// word as the caller wrote it and the recorded query may hold it folded; the
// folded term may then appear in the recorded query or in its unescaped
// form, without further folding.
// Contract of the unicode-nfkc-v2 query-text check: it is a necessary
// consistency check, not a proof that the plan was derived from the query.
// It guarantees that every plan term appears, after folding, as a substring of
// the folded recorded query or of its folded unescaped form, or, when folding
// the folded term changes it again, as a substring of the recorded query or of
// its unescaped form without further folding; a term that folds to nothing is
// rejected. It does not guarantee that the term is a whole word,
// nor that the mode, the phrase flags or the set of terms are those the query
// would produce. The result itself is checked by replaying the plan.
function queryTextHasTermV2(
  query: string,
  unescaped: string,
  foldedQuery: string,
  foldedUnescaped: string,
  term: string
): boolean {
  const folded = foldTextV2(term);
  // A term that folds to nothing matches nothing, so it never comes from a
  // query word.
  if (folded === '') return false;
  if (foldedQuery.includes(folded) || foldedUnescaped.includes(folded))
    return true;
  // The plan may hold the word as the caller wrote it, because folding the
  // folded word again would change it (more than 30 combining marks in a
  // row). The recorded query is already folded. Only then is the folded form
  // of the term compared with the recorded text as it is.
  return (
    foldTextV2(folded) !== folded &&
    (query.includes(folded) || unescaped.includes(folded))
  );
}

function foldTextV2(text: string): string {
  return collapseUnicode17WhiteSpace(foldUnicodeNfkcCasefoldV2(text));
}

/**
 * `match` summarizes the replayed result, so it cannot be chosen freely. For a
 * text query it is `none` when nothing was found or every word was dropped,
 * and otherwise the plan's own mode. Older receipts that searched with a
 * plain expression only have to keep `match` and `hitCount` consistent.
 */
function checkQueryMatch(
  receipt: Record<string, unknown>,
  queryResult: KnowledgeQueryResultV5,
  allowedHitCount: number
): void {
  const match = own(receipt, 'match') ? receipt.match : undefined;
  if (match === undefined) return;
  const textQuery = queryResult.plan.textQuery;
  if (textQuery) {
    const none = queryResult.hits.length === 0 || textQuery.terms.length === 0;
    if (match !== (none ? 'none' : textQuery.mode)) {
      throw new Error('Receipt bundle match does not agree with its result.');
    }
    return;
  }
  const hitCount = own(receipt, 'hitCount') ? receipt.hitCount : undefined;
  const count = typeof hitCount === 'number' ? hitCount : allowedHitCount;
  if ((match === 'none') !== (count === 0)) {
    throw new Error('Receipt bundle match does not agree with its result.');
  }
}

function queryRecordDigest(receipt: Record<string, unknown>): string {
  const body = { ...receipt };
  delete body.recordDigest;
  return digestDomain(
    QUERY_DIGEST_DOMAIN,
    canonicalCbor(body as never as CborValue)
  );
}

function evidenceRecordDigest(receipt: Record<string, unknown>): string {
  const body = { ...receipt };
  delete body.recordDigest;
  // Same bytes as the evidence writer: SHA-256 of sorted-key JSON, raw hex.
  return sha256Hex(
    getTextEncoder().encode(JSON.stringify(canonicalizeJson(body)))
  );
}

function canonicalizeJson(value: unknown): unknown {
  assertWithinSerializationBudget(value);
  return canonicalizeJsonInner(value, new Set<object>());
}

function canonicalizeJsonInner(value: unknown, seen: Set<object>): unknown {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Receipt bundle contains non-finite number.');
    }
    return value;
  }
  if (
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint' ||
    value === undefined
  ) {
    throw new Error('Receipt bundle contains non-JSON value.');
  }
  if (typeof value !== 'object') {
    throw new Error('Receipt bundle contains non-JSON value.');
  }
  if (seen.has(value)) {
    throw new Error('Receipt bundle contains circular reference.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: unknown[] = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        if (!own(value, i)) {
          throw new Error('Receipt bundle contains sparse array.');
        }
        out[i] = canonicalizeJsonInner(value[i], seen);
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (
      (proto !== Object.prototype && proto !== null) ||
      typeof (value as { toJSON?: unknown }).toJSON === 'function'
    ) {
      throw new Error('Receipt bundle contains non-plain object.');
    }
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(source).sort()) {
      const entry = source[key];
      if (entry !== undefined) {
        Object.defineProperty(sorted, key, {
          value: canonicalizeJsonInner(entry, seen),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
    return sorted;
  } finally {
    seen.delete(value);
  }
}

function parseCaller(value: unknown): void {
  const caller = record(value, 'Receipt caller');
  rejectUnknown(caller, ['agentId', 'runId', 'sessionId'], 'Receipt caller');
  const agentId = stringField(caller, 'agentId', 'Receipt caller');
  if (!agentId) throw new Error('Receipt caller agentId is empty.');
  for (const key of ['runId', 'sessionId']) {
    if (
      own(caller, key) &&
      caller[key] !== undefined &&
      typeof caller[key] !== 'string'
    ) {
      throw new Error(`Receipt caller ${key} is invalid.`);
    }
  }
}

function parseOutcome(value: unknown): void {
  const outcome = record(value, 'Evidence outcome');
  rejectUnknown(outcome, ['status', 'ok', 'code', 'roots'], 'Evidence outcome');
  if (
    own(outcome, 'status') &&
    outcome.status !== undefined &&
    typeof outcome.status !== 'string'
  ) {
    throw new Error('Evidence outcome status is invalid.');
  }
  if (
    own(outcome, 'ok') &&
    outcome.ok !== undefined &&
    typeof outcome.ok !== 'boolean'
  ) {
    throw new Error('Evidence outcome ok is invalid.');
  }
  if (
    own(outcome, 'code') &&
    outcome.code !== undefined &&
    typeof outcome.code !== 'string'
  ) {
    throw new Error('Evidence outcome code is invalid.');
  }
  if (own(outcome, 'roots') && outcome.roots !== undefined) {
    const roots = record(outcome.roots, 'Evidence outcome roots');
    for (const root of Object.values(roots)) {
      if (typeof root !== 'string') {
        throw new Error('Evidence outcome roots are invalid.');
      }
    }
  }
}

function requireFields(
  value: Record<string, unknown>,
  fields: string[],
  label: string
): void {
  for (const field of fields) {
    if (!own(value, field) || value[field] === undefined)
      throw new Error(`${label} is missing ${field}.`);
  }
}

function rejectFields(
  value: Record<string, unknown>,
  fields: string[],
  label: string
): void {
  // An indexed loop over the field list.
  for (let index = 0; index < fields.length; index++) {
    const field = fields[index];
    if (hasOwnPropertyV1(value, field))
      throw new Error(`${label} still contains ${field}.`);
  }
}

function rejectUnknown(
  value: Record<string, unknown>,
  allowed: readonly string[],
  label: string
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key))
      throw new Error(`${label} has unknown field ${key}.`);
  }
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function stringField(
  value: Record<string, unknown>,
  key: string,
  label: string
): string {
  if (!own(value, key) || typeof value[key] !== 'string')
    throw new Error(`${label} ${key} must be a string.`);
  return value[key] as string;
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;

function isExoticObject(value: object): boolean {
  return (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof Error ||
    ArrayBuffer.isView(value) ||
    isArrayBuffer(value) ||
    isSharedArrayBuffer(value)
  );
}

const BUNDLE_SNAPSHOT_MAX_VISITS = 1_000_000;
const BUNDLE_SNAPSHOT_MAX_PRIMITIVES = 5_000_000;
const BUNDLE_SNAPSHOT_MAX_DEPTH = 1024;

function snapshotBundleValue(
  value: unknown,
  seen: Set<object>,
  path: string,
  depth: number,
  state: { visits: number; primitives: number }
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    state.primitives += 1;
    if (state.primitives > BUNDLE_SNAPSHOT_MAX_PRIMITIVES) {
      throw new Error('Receipt bundle must be a plain object.');
    }
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Receipt bundle contains non-finite number.');
    }
    state.primitives += 1;
    if (state.primitives > BUNDLE_SNAPSHOT_MAX_PRIMITIVES) {
      throw new Error('Receipt bundle must be a plain object.');
    }
    return value;
  }
  if (
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint' ||
    typeof value !== 'object'
  ) {
    throw new Error('Receipt bundle contains non-JSON value.');
  }
  if (depth >= BUNDLE_SNAPSHOT_MAX_DEPTH) {
    throw new Error('Receipt bundle must be a plain object.');
  }
  state.visits += 1;
  if (state.visits > BUNDLE_SNAPSHOT_MAX_VISITS) {
    throw new Error('Receipt bundle must be a plain object.');
  }
  if (seen.has(value)) {
    throw new Error('Receipt bundle contains circular reference.');
  }
  seen.add(value);
  try {
    let isArr: boolean;
    try {
      isArr = Array.isArray(value);
    } catch {
      throw new Error('Receipt bundle must be a plain object.');
    }
    if (isArr) {
      let length: number;
      try {
        length = (value as unknown[]).length;
      } catch {
        throw new Error('Receipt bundle must be a plain object.');
      }
      if (path === 'receipt.returned' && length > 0) {
        let hasZero: boolean;
        try {
          hasZero = own(value, 0);
        } catch {
          throw new Error('Receipt bundle must be a plain object.');
        }
        if (!hasZero) {
          throw new Error('Query receipt returned entries are invalid.');
        }
      }
      const remaining =
        BUNDLE_SNAPSHOT_MAX_PRIMITIVES -
        state.primitives +
        (BUNDLE_SNAPSHOT_MAX_VISITS - state.visits);
      if (length > remaining) {
        throw new Error('Receipt bundle must be a plain object.');
      }
      const out: unknown[] = new Array(length);
      for (let i = 0; i < length; i += 1) {
        let hasIdx: boolean;
        try {
          hasIdx = own(value, i);
        } catch {
          throw new Error('Receipt bundle must be a plain object.');
        }
        if (!hasIdx) {
          if (path === 'receipt.returned') {
            throw new Error('Query receipt returned entries are invalid.');
          }
          throw new Error('Receipt bundle contains sparse array.');
        }
        let rawItem: unknown;
        try {
          rawItem = (value as unknown[])[i];
        } catch {
          throw new Error('Receipt bundle must be a plain object.');
        }
        const item = snapshotBundleValue(
          rawItem,
          seen,
          `${path}[${i}]`,
          depth + 1,
          state
        );
        if (item === undefined) {
          throw new Error('Receipt bundle contains non-JSON value.');
        }
        out[i] = item;
      }
      return out;
    }
    let exoticOrToJson: boolean;
    try {
      const toJsonDesc = Object.getOwnPropertyDescriptor(value, 'toJSON');
      const hasOwnToJson =
        toJsonDesc !== undefined &&
        ('get' in toJsonDesc ||
          'set' in toJsonDesc ||
          typeof toJsonDesc.value === 'function');
      const proto = Object.getPrototypeOf(value);
      const hasInheritedToJson =
        proto !== null &&
        proto !== Object.prototype &&
        typeof (proto as { toJSON?: unknown }).toJSON === 'function';
      exoticOrToJson =
        isExoticObject(value) || hasOwnToJson || hasInheritedToJson;
    } catch {
      throw new Error('Receipt bundle must be a plain object.');
    }
    if (exoticOrToJson) {
      throw new Error('Receipt bundle contains non-plain object.');
    }
    const source = value as Record<string, unknown>;
    let ownKeys: (string | symbol)[];
    try {
      ownKeys = Reflect.ownKeys(source);
    } catch {
      throw new Error('Receipt bundle must be a plain object.');
    }
    const entries: Array<[string, PropertyDescriptor]> = [];
    for (const key of ownKeys) {
      if (typeof key !== 'string') continue;
      let desc: PropertyDescriptor | undefined;
      try {
        desc = Reflect.getOwnPropertyDescriptor(source, key);
      } catch {
        throw new Error('Receipt bundle must be a plain object.');
      }
      if (!desc || !desc.enumerable) continue;
      if (path === '' && !BUNDLE_TOP_LEVEL_KEYS_V1.has(key)) {
        throw new Error(`Receipt bundle has unknown field ${key}.`);
      }
      entries.push([key, desc]);
    }
    const out: Record<string, unknown> = {};
    for (const [key, desc] of entries) {
      const childPath = path ? `${path}.${key}` : key;
      let rawChild: unknown;
      if ('get' in desc || 'set' in desc) {
        // Preserve origin/main #1598 single-read getter TOCTOU contract on receipt.query;
        // reject accessors everywhere else without invoking caller getters.
        if (childPath === 'receipt.query') {
          try {
            rawChild = source[key];
          } catch {
            throw new Error('Receipt bundle must be a plain object.');
          }
        } else {
          throw new Error('Receipt bundle must be a plain object.');
        }
      } else {
        rawChild = desc.value;
      }
      const child = snapshotBundleValue(
        rawChild,
        seen,
        childPath,
        depth + 1,
        state
      );
      Object.defineProperty(out, key, {
        value: child,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof ArrayBuffer) return true;
  try {
    return typeof arrayBufferByteLengthGetter?.call(value) === 'number';
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !sharedArrayBufferByteLengthGetter ||
    !value ||
    typeof value !== 'object'
  ) {
    return false;
  }
  if (
    typeof SharedArrayBuffer !== 'undefined' &&
    value instanceof SharedArrayBuffer
  ) {
    return true;
  }
  try {
    return typeof sharedArrayBufferByteLengthGetter.call(value) === 'number';
  } catch {
    return false;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof Uint8Array) return true;
  try {
    return typedArrayTagGetter?.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function assertAttachedBuffer(buf: ArrayBuffer): void {
  try {
    arrayBufferSlice.call(buf, 0, 0);
  } catch {
    throw new Error('Receipt bundle image buffer is detached.');
  }
}

function asBytes(input: ArrayBufferLike | Uint8Array): Uint8Array {
  if (isUint8Array(input)) {
    if (isArrayBuffer(input.buffer)) {
      assertAttachedBuffer(input.buffer);
    } else if (!isSharedArrayBuffer(input.buffer)) {
      throw new Error(
        'Receipt bundle image must be a non-detached Uint8Array or ArrayBuffer.'
      );
    }
    return Uint8Array.from(input);
  }
  if (isArrayBuffer(input)) {
    assertAttachedBuffer(input);
    return Uint8Array.from(new Uint8Array(input));
  }
  if (isSharedArrayBuffer(input)) {
    return Uint8Array.from(new Uint8Array(input));
  }
  throw new Error(
    'Receipt bundle image must be a non-detached Uint8Array or ArrayBuffer.'
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
