import { canonicalCbor, digestDomain, type CborValue } from './cbor.js';
import {
  knowledgePolicyRootV5,
  mountKnowledgeImageV5,
  verifyKnowledgeImageV5,
  type Digest,
  type KnowledgeImageV5,
  type KnowledgePolicyV1,
} from './knowledge_image_v5.js';
import {
  verifyKnowledgeQueryResultV5,
  type KnowledgeQueryResultV1,
} from './knowledge_query_v5.js';
import {
  evaluateKnowledgeQueryPolicyV5,
  type KnowledgeAuthorizationResultV1,
} from './knowledge_policy_v5.js';
import { sha256Hex } from './utils/sha256.js';
import { getTextEncoder } from './utils/utf8.js';

export const KNOLO_RECEIPT_BUNDLE_VERSION = 'knolo-receipt-bundle-v1';
export const OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION = 'openclaw-knolo-query-v1';
export const KNOLO_MCP_EVIDENCE_RECEIPT_VERSION =
  'knolo-mcp-evidence-receipt-v1';
export const KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1 = 'salted-v1';
export const KNOLO_REDACTION_MODE_LEGACY = 'legacy-redacted';
export const REDACTABLE_FIELD_SALT_BYTES = 32;

const QUERY_DIGEST_DOMAIN = 'openclaw-query-receipt';
const FIELD_COMMITMENT_DOMAIN_PREFIX = 'receipt-field-';
const FIELD_NAME_TOKEN = /^[a-z0-9][a-z0-9_-]*$/;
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
  'digestMode',
  'callerCommitment',
  'callerSalt',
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
  'digestMode',
  'callerCommitment',
  'callerSalt',
  'createdAt',
  'imageId',
  'byteSha256',
  'stateRoot',
  'caller',
  'tool',
  'graphSha256',
  'outcome',
] as const;

export type KnoloReceiptDigestMode = typeof KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1;
export type KnoloReceiptRedactionMode =
  | 'none'
  | typeof KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1
  | typeof KNOLO_REDACTION_MODE_LEGACY;

export type RedactableField<T> = {
  commitment: Digest;
  disclosure?: { salt: string; value: T };
};

export type VerifyKnoloReceiptBundleOptionsV1 = {
  strict?: boolean;
};

export type KnoloReceiptBundleV1 = {
  version: typeof KNOLO_RECEIPT_BUNDLE_VERSION;
  type:
    | typeof OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION
    | typeof KNOLO_MCP_EVIDENCE_RECEIPT_VERSION;
  pack: {
    byteSha256: string;
    stateRoot: string;
    reference?: string;
  };
  principal: string;
  policy: KnowledgePolicyV1;
  redacted: {
    caller: true;
    mode?:
      | typeof KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1
      | typeof KNOLO_REDACTION_MODE_LEGACY;
  } | null;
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
  redactionMode: KnoloReceiptRedactionMode;
  recordDigestVerified: boolean;
  integrity: 'record-and-replay' | 'record-and-pins';
  decision?: KnowledgeAuthorizationResultV1['decision'];
  tool?: string;
  toolReplayed?: false;
};

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

function assertFieldName(name: string): void {
  if (typeof name !== 'string' || !FIELD_NAME_TOKEN.test(name)) {
    throw new Error('Redactable field name must be a lowercase ASCII token.');
  }
}

/**
 * Commit to a redactable field using a fresh 32-byte random salt so removing
 * the disclosure keeps the commitment and record digest verifiable without
 * publishing an unsalted hash of a guessable value.
 */
export function commitField(
  name: string,
  value: CborValue,
  salt: Uint8Array
): RedactableField<CborValue> {
  assertFieldName(name);
  if (!isUint8Array(salt)) {
    throw new Error(
      `Redactable field salt must be a ${REDACTABLE_FIELD_SALT_BYTES}-byte Uint8Array.`
    );
  }
  const copiedSalt = asBytes(salt);
  if (copiedSalt.byteLength !== REDACTABLE_FIELD_SALT_BYTES) {
    throw new Error(
      `Redactable field salt must be a ${REDACTABLE_FIELD_SALT_BYTES}-byte Uint8Array.`
    );
  }
  const saltHex = bytesToHex(copiedSalt);
  const snapValue = snapshotBundleValue(
    value,
    new Set(),
    `field.${name}`
  ) as CborValue;
  const commitment = digestDomain(
    `${FIELD_COMMITMENT_DOMAIN_PREFIX}${name}`,
    canonicalCbor({ salt: saltHex, value: snapValue })
  );
  return {
    commitment,
    disclosure: { salt: saltHex, value: snapValue },
  };
}

/**
 * Return a redacted copy of a committed field with `disclosure` removed.
 */
export function redactField<T>(field: RedactableField<T>): RedactableField<T> {
  const rec = record(field, 'Redactable field');
  rejectUnknown(rec, ['commitment', 'disclosure'], 'Redactable field');
  const commitment = stringField(rec, 'commitment', 'Redactable field');
  if (!STATE_ROOT.test(commitment)) {
    throw new Error('Redactable field commitment is invalid.');
  }
  return { commitment: commitment as Digest };
}

/**
 * Verify a `RedactableField<T>` structure and, when disclosed, recompute the
 * salted commitment and fail closed on any mismatch.
 */
export function verifyFieldCommitment<T extends CborValue>(
  name: string,
  field: RedactableField<T>
): void {
  assertFieldName(name);
  const rec = record(field, 'Redactable field');
  rejectUnknown(rec, ['commitment', 'disclosure'], 'Redactable field');
  const commitment = stringField(rec, 'commitment', 'Redactable field');
  if (!STATE_ROOT.test(commitment)) {
    throw new Error('Redactable field commitment is invalid.');
  }
  if (!own(rec, 'disclosure') || rec.disclosure === undefined) {
    return;
  }
  const disclosure = record(rec.disclosure, 'Redactable field disclosure');
  rejectUnknown(disclosure, ['salt', 'value'], 'Redactable field disclosure');
  const salt = stringField(disclosure, 'salt', 'Redactable field disclosure');
  if (!HEX_64.test(salt)) {
    throw new Error(
      'Redactable field salt must be 64 lowercase hex characters.'
    );
  }
  if (!own(disclosure, 'value') || disclosure.value === undefined) {
    throw new Error('Redactable field disclosure is missing value.');
  }
  const snapValue = snapshotBundleValue(
    disclosure.value,
    new Set(),
    `field.${name}`
  ) as CborValue;
  const expected = digestDomain(
    `${FIELD_COMMITMENT_DOMAIN_PREFIX}${name}`,
    canonicalCbor({ salt, value: snapValue })
  );
  if (expected !== commitment) {
    throw new Error(`Disclosed ${name} commitment mismatch.`);
  }
}

/**
 * Verify a portable receipt bundle against image bytes.
 * The image hash and stateRoot are the keys. A local receipt id is not.
 * Evidence checks the record digest and the pins. It does not replay the tool.
 */
export function verifyKnoloReceiptBundleV1(
  bundle: unknown,
  image: ArrayBufferLike | Uint8Array,
  options?: VerifyKnoloReceiptBundleOptionsV1
): KnoloReceiptBundleReportV1 {
  const strict = parseVerifyOptions(options);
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
  if (parsed.type === OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION) {
    return verifyQuery(parsed, mounted, strict);
  }
  return verifyEvidence(parsed, mounted, strict);
}

function parseVerifyOptions(
  options: VerifyKnoloReceiptBundleOptionsV1 | undefined
): boolean {
  if (options === undefined) return false;
  const rec = record(options, 'Receipt bundle verify options');
  rejectUnknown(rec, ['strict'], 'Receipt bundle verify options');
  if (own(rec, 'strict') && rec.strict !== undefined) {
    if (typeof rec.strict !== 'boolean') {
      throw new Error('Receipt bundle strict option must be a boolean.');
    }
    return rec.strict;
  }
  return false;
}

type DeclaredRedactionMode =
  | typeof KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1
  | typeof KNOLO_REDACTION_MODE_LEGACY
  | null;

type ParsedBundle = {
  type: KnoloReceiptBundleV1['type'];
  pack: KnoloReceiptBundleV1['pack'];
  principal: string;
  policy: KnowledgePolicyV1;
  redactedCaller: boolean;
  declaredRedactionMode: DeclaredRedactionMode;
  receipt: Record<string, unknown>;
  receiptByteSha256: string;
  receiptStateRoot: string;
};

function verifyCallerAndRecordIntegrity(
  bundle: ParsedBundle,
  allowedFields: readonly string[],
  label: 'Query receipt' | 'Evidence receipt',
  expectedDigestFormat: RegExp,
  computeDigest: (receipt: Record<string, unknown>) => string,
  strict: boolean
): { redactionMode: KnoloReceiptRedactionMode; recordDigestVerified: boolean } {
  const receipt = bundle.receipt;
  const redactedLabel = `Redacted ${label.toLowerCase()}`;
  const hasSaltedMetadata =
    own(receipt, 'digestMode') ||
    own(receipt, 'callerCommitment') ||
    own(receipt, 'callerSalt');

  rejectUnknown(
    receipt,
    allowedFields,
    bundle.redactedCaller ? redactedLabel : label
  );

  if (
    hasSaltedMetadata ||
    bundle.declaredRedactionMode === KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1
  ) {
    if (
      !own(receipt, 'digestMode') ||
      receipt.digestMode !== KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1
    ) {
      throw new Error('Receipt digestMode is missing or unsupported.');
    }
    if (bundle.declaredRedactionMode === KNOLO_REDACTION_MODE_LEGACY) {
      throw new Error(
        'Receipt bundle redaction mode conflicts with receipt digestMode.'
      );
    }
    requireFields(
      receipt,
      ['callerCommitment', 'recordDigest'],
      bundle.redactedCaller ? redactedLabel : label
    );
    const commitment = stringField(
      receipt,
      'callerCommitment',
      bundle.redactedCaller ? redactedLabel : label
    );
    if (!STATE_ROOT.test(commitment)) {
      throw new Error(`${label} callerCommitment is invalid.`);
    }
    if (bundle.redactedCaller) {
      rejectFields(receipt, ['caller', 'callerSalt'], redactedLabel);
    } else {
      requireFields(receipt, ['caller', 'callerSalt'], label);
      parseCaller(receipt.caller);
      const salt = stringField(receipt, 'callerSalt', label);
      if (!HEX_64.test(salt)) {
        throw new Error(
          `${label} callerSalt must be 64 lowercase hex characters.`
        );
      }
      verifyFieldCommitment('caller', {
        commitment: commitment as Digest,
        disclosure: { salt, value: receipt.caller as CborValue },
      });
    }
    const digest = stringField(receipt, 'recordDigest', label);
    if (
      !expectedDigestFormat.test(digest) ||
      digest !== computeDigest(receipt)
    ) {
      throw new Error('Receipt bundle record digest mismatch.');
    }
    return {
      redactionMode: bundle.redactedCaller
        ? KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1
        : 'none',
      recordDigestVerified: true,
    };
  }

  if (bundle.redactedCaller) {
    rejectFields(
      receipt,
      [
        'caller',
        'callerSalt',
        'callerCommitment',
        'digestMode',
        'recordDigest',
      ],
      redactedLabel
    );
    if (strict) {
      throw new Error(
        'Legacy redacted receipt bundle has no verifiable record digest (rejected in strict mode).'
      );
    }
    return {
      redactionMode: KNOLO_REDACTION_MODE_LEGACY,
      recordDigestVerified: false,
    };
  }

  requireFields(receipt, ['caller', 'recordDigest'], label);
  const digest = stringField(receipt, 'recordDigest', label);
  if (!expectedDigestFormat.test(digest) || digest !== computeDigest(receipt)) {
    throw new Error('Receipt bundle record digest mismatch.');
  }
  parseCaller(receipt.caller);
  return {
    redactionMode: 'none',
    recordDigestVerified: true,
  };
}

function verifyQuery(
  bundle: ParsedBundle,
  image: KnowledgeImageV5,
  strict: boolean
): KnoloReceiptBundleReportV1 {
  const receipt = bundle.receipt;
  requireFields(
    receipt,
    ['query', 'queryResult', 'authorization', 'returned'],
    'Query receipt'
  );
  const { redactionMode, recordDigestVerified } =
    verifyCallerAndRecordIntegrity(
      bundle,
      QUERY_FIELDS,
      'Query receipt',
      STATE_ROOT,
      queryRecordDigest,
      strict
    );
  const query = stringField(receipt, 'query', 'Query receipt');
  if (!query) throw new Error('Query receipt is missing the query text.');
  const queryResult = receipt.queryResult as KnowledgeQueryResultV1;
  try {
    verifyKnowledgeQueryResultV5(image, queryResult);
  } catch (error) {
    throw new Error(
      `Receipt bundle query result mismatch: ${messageOf(error)}`
    );
  }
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
    type: OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
    receiptId: stringField(receipt, 'receiptId', 'Query receipt'),
    byteSha256: bundle.pack.byteSha256,
    stateRoot: image.stateRoot,
    principal: bundle.principal,
    redactedCaller: bundle.redactedCaller,
    redactionMode,
    recordDigestVerified,
    integrity: 'record-and-replay',
    decision: expected.decision,
  };
}

function verifyEvidence(
  bundle: ParsedBundle,
  image: KnowledgeImageV5,
  strict: boolean
): KnoloReceiptBundleReportV1 {
  const receipt = bundle.receipt;
  requireFields(
    receipt,
    ['tool', 'graphSha256', 'outcome'],
    'Evidence receipt'
  );
  const { redactionMode, recordDigestVerified } =
    verifyCallerAndRecordIntegrity(
      bundle,
      EVIDENCE_FIELDS,
      'Evidence receipt',
      HEX_64,
      evidenceRecordDigest,
      strict
    );
  if (bundle.redactedCaller) {
    rejectUnknown(
      record(receipt.outcome, 'Evidence outcome'),
      ['status', 'ok', 'code', 'roots'],
      'Redacted evidence outcome'
    );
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
    redactionMode,
    recordDigestVerified,
    integrity: 'record-and-pins',
    tool,
    toolReplayed: false,
  };
}

function parseBundle(value: unknown): ParsedBundle {
  record(value, 'Receipt bundle');
  const bundle = snapshotBundleValue(value, new Set(), '') as Record<
    string,
    unknown
  >;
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
    (bundle.type !== OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION &&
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
    knowledgePolicyRootV5(policy);
  } catch (error) {
    throw new Error(`Receipt bundle policy is invalid: ${messageOf(error)}`);
  }
  const { redactedCaller, declaredRedactionMode } = parseRedacted(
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
  const idPattern =
    bundle.type === OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION
      ? QUERY_ID
      : EVIDENCE_ID;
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
    declaredRedactionMode,
    receipt,
    receiptByteSha256,
    receiptStateRoot,
  };
}

function parseRedacted(value: unknown): {
  redactedCaller: boolean;
  declaredRedactionMode: DeclaredRedactionMode;
} {
  if (value === null) {
    return { redactedCaller: false, declaredRedactionMode: null };
  }
  const redacted = record(value, 'Receipt bundle redaction');
  rejectUnknown(redacted, ['caller', 'mode'], 'Receipt bundle redaction');
  if (!own(redacted, 'caller') || redacted.caller !== true) {
    throw new Error('Receipt bundle redaction must name the caller.');
  }
  let declaredRedactionMode: DeclaredRedactionMode = null;
  if (own(redacted, 'mode') && redacted.mode !== undefined) {
    if (
      redacted.mode !== KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1 &&
      redacted.mode !== KNOLO_REDACTION_MODE_LEGACY
    ) {
      throw new Error('Unsupported receipt bundle redaction mode.');
    }
    declaredRedactionMode = redacted.mode;
  }
  return { redactedCaller: true, declaredRedactionMode };
}

function checkQueryExtras(
  receipt: Record<string, unknown>,
  image: KnowledgeImageV5,
  authorization: KnowledgeAuthorizationResultV1,
  queryResult: KnowledgeQueryResultV1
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
  for (let index = 0; index < receipt.returned.length; index += 1) {
    if (!own(receipt.returned, index)) {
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
 * Every term the plan searched for must come from the query text. Words the
 * search drops (stopwords, short words, `or`) may be absent from the plan, so
 * this does not prove the text has no extra words; it proves the text cannot
 * name a different search.
 */
function checkQueryText(
  receipt: Record<string, unknown>,
  queryResult: KnowledgeQueryResultV1
): void {
  const query = receipt.query;
  const terms = queryResult.plan.textQuery?.terms;
  if (typeof query !== 'string' || terms === undefined) return;
  const raw = foldQueryText(query);
  const unescaped = foldQueryText(query.replace(/\\(["\\])/g, '$1'));
  for (const term of terms) {
    if (!raw.includes(term.text) && !unescaped.includes(term.text)) {
      throw new Error('Receipt bundle query text does not match its plan.');
    }
  }
}

function foldQueryText(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, ' ');
}

/**
 * `match` summarizes the replayed result, so it cannot be chosen freely. For a
 * text query it is `none` when nothing was found or every word was dropped,
 * and otherwise the plan's own mode. Older receipts that searched with a
 * plain expression only have to keep `match` and `hitCount` consistent.
 */
function checkQueryMatch(
  receipt: Record<string, unknown>,
  queryResult: KnowledgeQueryResultV1,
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

export function computeKnoloQueryRecordDigestV1(
  receipt: Record<string, unknown>
): string {
  return queryRecordDigest(receipt);
}

export function computeKnoloEvidenceRecordDigestV1(
  receipt: Record<string, unknown>
): string {
  return evidenceRecordDigest(receipt);
}

function queryRecordDigest(receipt: Record<string, unknown>): string {
  const body = { ...receipt };
  delete body.recordDigest;
  if (body.digestMode === KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1) {
    delete body.caller;
    delete body.callerSalt;
  }
  return digestDomain(
    QUERY_DIGEST_DOMAIN,
    canonicalCbor(body as never as CborValue)
  );
}

function evidenceRecordDigest(receipt: Record<string, unknown>): string {
  const body = { ...receipt };
  delete body.recordDigest;
  if (body.digestMode === KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1) {
    delete body.caller;
    delete body.callerSalt;
  }
  // Same bytes as the evidence writer: SHA-256 of sorted-key JSON, raw hex.
  return sha256Hex(
    getTextEncoder().encode(JSON.stringify(canonicalizeJson(body)))
  );
}

const MAX_BUNDLE_NESTING_DEPTH = 128;

function canonicalizeJson(
  value: unknown,
  seen = new Set<object>(),
  depth = 0
): unknown {
  if (depth > MAX_BUNDLE_NESTING_DEPTH) {
    throw new Error('Receipt bundle exceeds maximum nesting depth.');
  }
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
        out[i] = canonicalizeJson(value[i], seen, depth + 1);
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
          value: canonicalizeJson(entry, seen, depth + 1),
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
  for (const field of fields) {
    if (own(value, field)) throw new Error(`${label} still contains ${field}.`);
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
const typedArrayProto = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  'byteLength'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const uint8ArraySet = Uint8Array.prototype.set;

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

function snapshotBundleValue(
  value: unknown,
  seen: Set<object>,
  path: string,
  depth = 0
): unknown {
  if (depth > MAX_BUNDLE_NESTING_DEPTH) {
    throw new Error('Receipt bundle exceeds maximum nesting depth.');
  }
  if (
    value === null ||
    value === undefined ||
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
    typeof value !== 'object'
  ) {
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
          if (path === 'receipt.returned') {
            throw new Error('Query receipt returned entries are invalid.');
          }
          throw new Error('Receipt bundle contains sparse array.');
        }
        const item = snapshotBundleValue(
          value[i],
          seen,
          `${path}[${i}]`,
          depth + 1
        );
        if (item === undefined) {
          throw new Error('Receipt bundle contains non-JSON value.');
        }
        out[i] = item;
      }
      return out;
    }
    if (
      isExoticObject(value) ||
      typeof (value as { toJSON?: unknown }).toJSON === 'function'
    ) {
      throw new Error('Receipt bundle contains non-plain object.');
    }
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
      const childPath = path ? `${path}.${key}` : key;
      const child = snapshotBundleValue(
        source[key],
        seen,
        childPath,
        depth + 1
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
  try {
    return typeof sharedArrayBufferByteLengthGetter.call(value) === 'number';
  } catch {
    return false;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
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
    if (
      !typedArrayBufferGetter ||
      !typedArrayByteOffsetGetter ||
      !typedArrayByteLengthGetter
    ) {
      throw new Error(
        'Receipt bundle image must be a non-detached Uint8Array or ArrayBuffer.'
      );
    }
    const buffer = typedArrayBufferGetter.call(input) as ArrayBufferLike;
    const byteOffset = typedArrayByteOffsetGetter.call(input) as number;
    const byteLength = typedArrayByteLengthGetter.call(input) as number;
    if (isArrayBuffer(buffer)) {
      assertAttachedBuffer(buffer);
    } else if (!isSharedArrayBuffer(buffer)) {
      throw new Error(
        'Receipt bundle image must be a non-detached Uint8Array or ArrayBuffer.'
      );
    }
    const copy = new Uint8Array(byteLength);
    uint8ArraySet.call(copy, new Uint8Array(buffer, byteOffset, byteLength));
    return copy;
  }
  if (isArrayBuffer(input)) {
    assertAttachedBuffer(input);
    const byteLength = arrayBufferByteLengthGetter!.call(input) as number;
    const copy = new Uint8Array(byteLength);
    uint8ArraySet.call(copy, new Uint8Array(input));
    return copy;
  }
  if (isSharedArrayBuffer(input)) {
    const byteLength = sharedArrayBufferByteLengthGetter!.call(input) as number;
    const copy = new Uint8Array(byteLength);
    uint8ArraySet.call(copy, new Uint8Array(input));
    return copy;
  }
  throw new Error(
    'Receipt bundle image must be a non-detached Uint8Array or ArrayBuffer.'
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
