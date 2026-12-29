import { canonicalCbor, digestDomain, type CborValue } from './cbor.js';
import {
  mountKnowledgeImageV5,
  verifyKnowledgeImageV5,
  type KnowledgeObjectV1,
} from './knowledge_image_v5.js';
import { sha256Hex } from './utils/sha256.js';
import { getTextDecoder, getTextEncoder } from './utils/utf8.js';

export const KNOWLEDGE_FRESHNESS_RECEIPT_VERSION =
  'knolo-freshness-receipt-v1' as const;

const FRESHNESS_DIGEST_DOMAIN = 'knolo-freshness-receipt-v1';
const DEFAULT_EXPIRING_WITHIN_DAYS = 14;
const MAX_EXPIRING_WITHIN_DAYS = 36_500;
const MS_PER_DAY = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HEX_64 = /^[a-f0-9]{64}$/;
const STATE_ROOT = /^sha256-[a-f0-9]{64}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/u;

const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

export type KnowledgeFreshnessStatusV1 =
  'fresh' | 'expiring' | 'expired' | 'invalid-review-by' | 'missing-review-by';

export type KnowledgeFreshnessFindingCodeV1 =
  | 'expired'
  | 'expiring-soon'
  | 'invalid-review-by'
  | 'missing-review-by'
  | 'missing-owner'
  | 'missing-source';

export type KnowledgeFreshnessPolicyV1 = {
  expiringWithinDays: number;
  requireOwner: boolean;
  requireSource: boolean;
  requireReviewBy: boolean;
  failOnExpiring: boolean;
};

export type KnowledgeFreshnessCheckOptionsV1 = {
  asOf: string;
  expiringWithinDays?: number;
  requireOwner?: boolean;
  requireSource?: boolean;
  requireReviewBy?: boolean;
  failOnExpiring?: boolean;
};

export type ExtractedFreshnessMetadataV1 = {
  reviewBy?: string;
  owner?: string;
  source?: string;
  claimId?: string;
  invalidReviewByDetail?: string;
};

export type KnowledgeFreshnessEntryInputV1 = {
  id: string;
  path?: string;
  claimId?: string;
  kind?: string;
  text?: string;
  meta?: Record<string, unknown>;
  reviewBy?: unknown;
  owner?: unknown;
  source?: unknown;
};

export type KnowledgeFreshnessEntryReportV1 = {
  subjectId: string;
  kind: string;
  path: string | null;
  claimId: string | null;
  reviewBy: string | null;
  owner: string | null;
  source: string | null;
  daysRemaining: number | null;
  status: KnowledgeFreshnessStatusV1;
};

export type KnowledgeFreshnessFindingV1 = {
  code: KnowledgeFreshnessFindingCodeV1;
  severity: 'error' | 'warning';
  subjectId: string;
  path: string | null;
  claimId: string | null;
  reviewBy: string | null;
  daysRemaining: number | null;
  detail: string;
};

export type KnowledgeFreshnessSummaryV1 = {
  checked: number;
  fresh: number;
  expiring: number;
  expired: number;
  invalidReviewBy: number;
  missingReviewBy: number;
  missingOwner: number;
  missingSource: number;
  errors: number;
  warnings: number;
};

export type KnowledgeFreshnessPackPinV1 = {
  sha256: string;
  stateRoot: string;
  bytes: number;
};

export type KnowledgeFreshnessReceiptV1 = {
  version: typeof KNOWLEDGE_FRESHNESS_RECEIPT_VERSION;
  scope: 'pre-pack' | 'v5-image';
  ok: boolean;
  asOf: string;
  policy: KnowledgeFreshnessPolicyV1;
  pack?: KnowledgeFreshnessPackPinV1;
  summary: KnowledgeFreshnessSummaryV1;
  entries: KnowledgeFreshnessEntryReportV1[];
  findings: KnowledgeFreshnessFindingV1[];
  receiptDigest: string;
};

export type KnowledgeFreshnessVerificationV1 = {
  ok: true;
  version: typeof KNOWLEDGE_FRESHNESS_RECEIPT_VERSION;
  scope: 'pre-pack' | 'v5-image';
  asOf: string;
  receiptOk: boolean;
  receiptDigest: string;
  replayedImage: boolean;
  pack?: KnowledgeFreshnessPackPinV1;
};

/**
 * Extracts claim/file freshness metadata (`review_by`, `owner`, `source`, `claim_id`)
 * from Markdown YAML frontmatter or a Knolo citation header.
 */
export function extractFreshnessMetadataFromText(
  text: string
): ExtractedFreshnessMetadataV1 {
  if (typeof text !== 'string') {
    throw new Error('Freshness metadata input must be a string.');
  }
  const normalized = text
    .replace(/^\uFEFF/u, '')
    .replace(/\r\n/gu, '\n')
    .replace(/\r/gu, '\n');

  const frontmatter = parseFrontmatterBlock(normalized);
  const header = parseCitationHeaderFields(normalized);
  return mergeExtracted(frontmatter, header);
}

/**
 * Evaluates claim-level or source-file freshness before packing and emits a
 * deterministic `knolo-freshness-receipt-v1`. Does not read the clock or call a model.
 */
export function checkKnowledgeFreshnessEntriesV1(
  entries: readonly KnowledgeFreshnessEntryInputV1[],
  options: KnowledgeFreshnessCheckOptionsV1
): KnowledgeFreshnessReceiptV1 {
  if (!Array.isArray(entries)) {
    throw new Error('Freshness entries must be an array.');
  }
  const { asOf, asOfDay, policy } = parseCheckOptions(options);
  const normalizedEntries: KnowledgeFreshnessEntryReportV1[] = [];
  const findings: KnowledgeFreshnessFindingV1[] = [];

  const snapshots: NormalizedEntryInput[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    if (!hasOwn(entries, i)) {
      throw new Error('Freshness entries must not be a sparse array.');
    }
    snapshots.push(snapshotEntryInput(entries[i], i));
  }
  snapshots.sort(compareEntryInputs);

  for (const item of snapshots) {
    evaluateEntry(item, asOfDay, policy, normalizedEntries, findings);
  }

  return buildReceipt(
    'pre-pack',
    asOf,
    policy,
    undefined,
    normalizedEntries,
    findings
  );
}

/**
 * Verifies a V5 Knowledge Image and evaluates claim/chunk freshness metadata
 * (`review_by`, `owner`, `source`) deterministically against `options.asOf`.
 */
export function checkKnowledgeImageFreshnessV5(
  input: ArrayBufferLike | Uint8Array,
  options: KnowledgeFreshnessCheckOptionsV1
): KnowledgeFreshnessReceiptV1 {
  const { asOf, asOfDay, policy } = parseCheckOptions(options);
  const bytes = snapshotInputBytes(input);
  const verified = verifyKnowledgeImageV5(bytes);
  const image = mountKnowledgeImageV5(bytes);
  const pack: KnowledgeFreshnessPackPinV1 = {
    sha256: sha256Hex(bytes),
    stateRoot: verified.stateRoot,
    bytes: bytes.byteLength,
  };

  const candidates: NormalizedEntryInput[] = [];
  for (const object of image.objects) {
    if (
      object.kind !== 'chunk' &&
      object.kind !== 'source' &&
      object.kind !== 'claims'
    ) {
      continue;
    }
    candidates.push(...entriesFromV5Object(object));
  }
  candidates.sort(compareEntryInputs);

  const entries: KnowledgeFreshnessEntryReportV1[] = [];
  const findings: KnowledgeFreshnessFindingV1[] = [];
  for (const item of candidates) {
    evaluateEntry(item, asOfDay, policy, entries, findings);
  }

  return buildReceipt('v5-image', asOf, policy, pack, entries, findings);
}

/**
 * Verifies a `knolo-freshness-receipt-v1` digest and internal consistency.
 * When a V5 Knowledge Image is supplied, checks its SHA-256 and stateRoot pins
 * and replays freshness evaluation to confirm the receipt matches the image.
 */
export function verifyKnowledgeFreshnessReceiptV1(
  receipt: unknown,
  image?: ArrayBufferLike | Uint8Array
): KnowledgeFreshnessVerificationV1 {
  const parsed = validateReceiptShape(receipt);
  const body = stripReceiptDigest(parsed);
  const expectedDigest = digestDomain(
    FRESHNESS_DIGEST_DOMAIN,
    canonicalCbor(body as unknown as CborValue)
  );
  if (parsed.receiptDigest !== expectedDigest) {
    throw new Error('Freshness receipt digest mismatch.');
  }

  const expectedSummary = computeSummary(parsed.entries, parsed.findings);
  if (
    canonicalJsonString(expectedSummary) !== canonicalJsonString(parsed.summary)
  ) {
    throw new Error('Freshness receipt summary does not match its entries.');
  }
  if (parsed.ok !== (expectedSummary.errors === 0)) {
    throw new Error('Freshness receipt ok flag does not match its findings.');
  }

  let replayedImage = false;
  if (image !== undefined) {
    if (parsed.scope !== 'v5-image' || !parsed.pack) {
      throw new Error(
        'Freshness receipt is not bound to a V5 Knowledge Image.'
      );
    }
    const bytes = snapshotInputBytes(image);
    const actualSha256 = sha256Hex(bytes);
    if (
      actualSha256 !== parsed.pack.sha256 ||
      bytes.byteLength !== parsed.pack.bytes
    ) {
      throw new Error('Freshness receipt pack byte digest mismatch.');
    }
    const replayed = checkKnowledgeImageFreshnessV5(bytes, {
      asOf: parsed.asOf,
      ...parsed.policy,
    });
    if (replayed.pack?.stateRoot !== parsed.pack.stateRoot) {
      throw new Error('Freshness receipt pack state root mismatch.');
    }
    if (replayed.receiptDigest !== parsed.receiptDigest) {
      throw new Error(
        'Freshness receipt does not match replayed V5 image evaluation.'
      );
    }
    replayedImage = true;
  }

  return {
    ok: true,
    version: KNOWLEDGE_FRESHNESS_RECEIPT_VERSION,
    scope: parsed.scope,
    asOf: parsed.asOf,
    receiptOk: parsed.ok,
    receiptDigest: parsed.receiptDigest,
    replayedImage,
    ...(parsed.pack ? { pack: { ...parsed.pack } } : {}),
  };
}

type NormalizedEntryInput = {
  subjectId: string;
  kind: string;
  path: string | null;
  claimId: string | null;
  reviewBy: string | null;
  invalidReviewByDetail: string | null;
  owner: string | null;
  source: string | null;
};

function parseCheckOptions(options: unknown): {
  asOf: string;
  asOfDay: number;
  policy: KnowledgeFreshnessPolicyV1;
} {
  if (!isPlainObject(options)) {
    throw new Error('Freshness check options must be a plain object.');
  }
  const allowed = [
    'asOf',
    'expiringWithinDays',
    'requireOwner',
    'requireSource',
    'requireReviewBy',
    'failOnExpiring',
  ];
  for (const key of Object.keys(options)) {
    if (!allowed.includes(key)) {
      throw new Error(`Unknown freshness check option: ${key}.`);
    }
  }
  const rawAsOf = ownField(options, 'asOf');
  if (typeof rawAsOf !== 'string') {
    throw new Error('Freshness check requires asOf as YYYY-MM-DD.');
  }
  const asOfDay = parseIsoCalendarDate(rawAsOf);
  if (asOfDay === null) {
    throw new Error(
      `Freshness check asOf must be a valid YYYY-MM-DD calendar date: ${rawAsOf}.`
    );
  }
  const rawDays = ownField(options, 'expiringWithinDays');
  let expiringWithinDays = DEFAULT_EXPIRING_WITHIN_DAYS;
  if (rawDays !== undefined) {
    if (
      typeof rawDays !== 'number' ||
      !Number.isSafeInteger(rawDays) ||
      rawDays < 0 ||
      rawDays > MAX_EXPIRING_WITHIN_DAYS ||
      Object.is(rawDays, -0)
    ) {
      throw new Error(
        `expiringWithinDays must be an integer between 0 and ${MAX_EXPIRING_WITHIN_DAYS}.`
      );
    }
    expiringWithinDays = rawDays;
  }
  const requireOwner = readBooleanOption(options, 'requireOwner', true);
  const requireSource = readBooleanOption(options, 'requireSource', true);
  const requireReviewBy = readBooleanOption(options, 'requireReviewBy', false);
  const failOnExpiring = readBooleanOption(options, 'failOnExpiring', false);

  return {
    asOf: rawAsOf,
    asOfDay,
    policy: {
      expiringWithinDays,
      requireOwner,
      requireSource,
      requireReviewBy,
      failOnExpiring,
    },
  };
}

function readBooleanOption(
  options: Record<string, unknown>,
  key: string,
  fallback: boolean
): boolean {
  const value = ownField(options, key);
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') {
    throw new Error(`Freshness check option ${key} must be a boolean.`);
  }
  return value;
}

function snapshotEntryInput(raw: unknown, index: number): NormalizedEntryInput {
  if (!isPlainObject(raw)) {
    throw new Error(`Freshness entry[${index}] must be a plain object.`);
  }
  const id = readRequiredString(raw, 'id', `Freshness entry[${index}]`);
  const pathVal = readOptionalCleanString(
    raw,
    'path',
    `Freshness entry[${index}]`
  );
  const explicitClaimId = readOptionalCleanString(
    raw,
    'claimId',
    `Freshness entry[${index}]`
  );
  const kind =
    readOptionalCleanString(raw, 'kind', `Freshness entry[${index}]`) ??
    'source';
  const rawText = ownField(raw, 'text');
  if (rawText !== undefined && typeof rawText !== 'string') {
    throw new Error(`Freshness entry[${index}].text must be a string.`);
  }
  const rawMeta = ownField(raw, 'meta');
  if (rawMeta !== undefined && !isPlainObject(rawMeta)) {
    throw new Error(`Freshness entry[${index}].meta must be a plain object.`);
  }

  const fromText =
    rawText !== undefined ? extractFreshnessMetadataFromText(rawText) : {};
  const fromMeta = rawMeta ? extractFromRecord(rawMeta) : {};
  const fromDirect = extractFromRecord({
    ...(hasOwn(raw, 'reviewBy') ? { reviewBy: raw.reviewBy } : {}),
    ...(hasOwn(raw, 'owner') ? { owner: raw.owner } : {}),
    ...(hasOwn(raw, 'source') ? { source: raw.source } : {}),
  });

  const merged = mergeExtracted(fromDirect, mergeExtracted(fromMeta, fromText));

  return {
    subjectId: id,
    kind,
    path: pathVal ?? null,
    claimId: explicitClaimId ?? merged.claimId ?? null,
    reviewBy: merged.reviewBy ?? null,
    invalidReviewByDetail: merged.invalidReviewByDetail ?? null,
    owner: merged.owner ?? null,
    source: merged.source ?? null,
  };
}

function entriesFromV5Object(
  object: KnowledgeObjectV1
): NormalizedEntryInput[] {
  const fromMeta = isPlainObject(object.meta)
    ? extractFromRecord(object.meta)
    : {};
  const pathMeta = isPlainObject(object.meta)
    ? nonEmptyString(ownField(object.meta, 'path'))
    : undefined;
  const text = decodeUtf8BestEffort(object.bytes);

  if (text !== undefined) {
    const trimmed = text.trimStart();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        const claims = extractClaimArrayFromJson(parsed);
        if (claims !== null) {
          const parentMeta = isPlainObject(parsed)
            ? mergeExtracted(fromMeta, extractFromRecord(parsed))
            : fromMeta;
          return claims.map((claim, idx) => {
            const claimMeta = mergeExtracted(
              extractFromRecord(claim),
              parentMeta
            );
            const claimId =
              claimMeta.claimId ??
              nonEmptyString(ownField(claim, 'id')) ??
              `claim-${idx + 1}`;
            return {
              subjectId: `${object.id}#${claimId}`,
              kind: object.kind,
              path: pathMeta ?? null,
              claimId,
              reviewBy: claimMeta.reviewBy ?? null,
              invalidReviewByDetail: claimMeta.invalidReviewByDetail ?? null,
              owner: claimMeta.owner ?? null,
              source: claimMeta.source ?? null,
            };
          });
        }
        if (isPlainObject(parsed)) {
          const merged = mergeExtracted(fromMeta, extractFromRecord(parsed));
          return [
            {
              subjectId: object.id,
              kind: object.kind,
              path: pathMeta ?? null,
              claimId: merged.claimId ?? null,
              reviewBy: merged.reviewBy ?? null,
              invalidReviewByDetail: merged.invalidReviewByDetail ?? null,
              owner: merged.owner ?? null,
              source: merged.source ?? null,
            },
          ];
        }
      } catch {
        // Fall through to plain-text / frontmatter / citation-header parsing.
      }
    }
  }

  const fromPayload =
    text !== undefined ? extractFreshnessMetadataFromText(text) : {};
  const merged = mergeExtracted(fromMeta, fromPayload);
  return [
    {
      subjectId: object.id,
      kind: object.kind,
      path: pathMeta ?? null,
      claimId: merged.claimId ?? null,
      reviewBy: merged.reviewBy ?? null,
      invalidReviewByDetail: merged.invalidReviewByDetail ?? null,
      owner: merged.owner ?? null,
      source: merged.source ?? null,
    },
  ];
}

function extractClaimArrayFromJson(
  parsed: unknown
): Record<string, unknown>[] | null {
  if (Array.isArray(parsed)) {
    const rows = parsed.filter((item): item is Record<string, unknown> =>
      isPlainObject(item)
    );
    return rows.length > 0 ? rows : null;
  }
  if (isPlainObject(parsed)) {
    const list = ownField(parsed, 'claims');
    if (Array.isArray(list)) {
      const rows = list.filter((item): item is Record<string, unknown> =>
        isPlainObject(item)
      );
      return rows.length > 0 ? rows : null;
    }
  }
  return null;
}

function evaluateEntry(
  item: NormalizedEntryInput,
  asOfDay: number,
  policy: KnowledgeFreshnessPolicyV1,
  entries: KnowledgeFreshnessEntryReportV1[],
  findings: KnowledgeFreshnessFindingV1[]
): void {
  let status: KnowledgeFreshnessStatusV1;
  let daysRemaining: number | null = null;

  if (item.invalidReviewByDetail !== null) {
    status = 'invalid-review-by';
    findings.push({
      code: 'invalid-review-by',
      severity: 'error',
      subjectId: item.subjectId,
      path: item.path,
      claimId: item.claimId,
      reviewBy: item.reviewBy,
      daysRemaining: null,
      detail: item.invalidReviewByDetail,
    });
  } else if (item.reviewBy === null) {
    status = 'missing-review-by';
    findings.push({
      code: 'missing-review-by',
      severity: policy.requireReviewBy ? 'error' : 'warning',
      subjectId: item.subjectId,
      path: item.path,
      claimId: item.claimId,
      reviewBy: null,
      daysRemaining: null,
      detail: 'review_by date is missing',
    });
  } else {
    const targetDay = parseIsoCalendarDate(item.reviewBy);
    if (targetDay === null) {
      status = 'invalid-review-by';
      findings.push({
        code: 'invalid-review-by',
        severity: 'error',
        subjectId: item.subjectId,
        path: item.path,
        claimId: item.claimId,
        reviewBy: item.reviewBy,
        daysRemaining: null,
        detail: `review_by "${item.reviewBy}" is not a valid YYYY-MM-DD date`,
      });
    } else {
      daysRemaining = targetDay - asOfDay;
      if (daysRemaining < 0) {
        status = 'expired';
        findings.push({
          code: 'expired',
          severity: 'error',
          subjectId: item.subjectId,
          path: item.path,
          claimId: item.claimId,
          reviewBy: item.reviewBy,
          daysRemaining,
          detail: `review_by ${item.reviewBy} expired ${Math.abs(daysRemaining)} day(s) before as-of date`,
        });
      } else if (daysRemaining <= policy.expiringWithinDays) {
        status = 'expiring';
        findings.push({
          code: 'expiring-soon',
          severity: policy.failOnExpiring ? 'error' : 'warning',
          subjectId: item.subjectId,
          path: item.path,
          claimId: item.claimId,
          reviewBy: item.reviewBy,
          daysRemaining,
          detail: `review_by ${item.reviewBy} expires in ${daysRemaining} day(s) (threshold ${policy.expiringWithinDays})`,
        });
      } else {
        status = 'fresh';
      }
    }
  }

  if (item.owner === null) {
    findings.push({
      code: 'missing-owner',
      severity: policy.requireOwner ? 'error' : 'warning',
      subjectId: item.subjectId,
      path: item.path,
      claimId: item.claimId,
      reviewBy: item.reviewBy,
      daysRemaining,
      detail: 'owner is missing',
    });
  }

  if (item.source === null) {
    findings.push({
      code: 'missing-source',
      severity: policy.requireSource ? 'error' : 'warning',
      subjectId: item.subjectId,
      path: item.path,
      claimId: item.claimId,
      reviewBy: item.reviewBy,
      daysRemaining,
      detail: 'source is missing',
    });
  }

  entries.push({
    subjectId: item.subjectId,
    kind: item.kind,
    path: item.path,
    claimId: item.claimId,
    reviewBy: item.reviewBy,
    owner: item.owner,
    source: item.source,
    daysRemaining,
    status,
  });
}

function buildReceipt(
  scope: 'pre-pack' | 'v5-image',
  asOf: string,
  policy: KnowledgeFreshnessPolicyV1,
  pack: KnowledgeFreshnessPackPinV1 | undefined,
  entries: KnowledgeFreshnessEntryReportV1[],
  findings: KnowledgeFreshnessFindingV1[]
): KnowledgeFreshnessReceiptV1 {
  const summary = computeSummary(entries, findings);
  const body = {
    version: KNOWLEDGE_FRESHNESS_RECEIPT_VERSION,
    scope,
    ok: summary.errors === 0,
    asOf,
    policy,
    ...(pack ? { pack } : {}),
    summary,
    entries,
    findings,
  };
  const receiptDigest = digestDomain(
    FRESHNESS_DIGEST_DOMAIN,
    canonicalCbor(body as unknown as CborValue)
  );
  return { ...body, receiptDigest } as KnowledgeFreshnessReceiptV1;
}

function computeSummary(
  entries: readonly KnowledgeFreshnessEntryReportV1[],
  findings: readonly KnowledgeFreshnessFindingV1[]
): KnowledgeFreshnessSummaryV1 {
  let fresh = 0;
  let expiring = 0;
  let expired = 0;
  let invalidReviewBy = 0;
  let missingReviewBy = 0;
  let missingOwner = 0;
  let missingSource = 0;
  for (const entry of entries) {
    if (entry.status === 'fresh') fresh += 1;
    else if (entry.status === 'expiring') expiring += 1;
    else if (entry.status === 'expired') expired += 1;
    else if (entry.status === 'invalid-review-by') invalidReviewBy += 1;
    else if (entry.status === 'missing-review-by') missingReviewBy += 1;
    if (entry.owner === null) missingOwner += 1;
    if (entry.source === null) missingSource += 1;
  }
  let errors = 0;
  let warnings = 0;
  for (const finding of findings) {
    if (finding.severity === 'error') errors += 1;
    else warnings += 1;
  }
  return {
    checked: entries.length,
    fresh,
    expiring,
    expired,
    invalidReviewBy,
    missingReviewBy,
    missingOwner,
    missingSource,
    errors,
    warnings,
  };
}

function extractFromRecord(
  record: Record<string, unknown>
): ExtractedFreshnessMetadataV1 {
  const snakeReview = ownField(record, 'review_by');
  const camelReview = ownField(record, 'reviewBy');
  let reviewBy: string | undefined;
  let invalidReviewByDetail: string | undefined;

  const parsedSnake = parseReviewByValue(snakeReview, 'review_by');
  const parsedCamel = parseReviewByValue(camelReview, 'reviewBy');
  if (parsedSnake.error) {
    invalidReviewByDetail = parsedSnake.error;
  } else if (parsedCamel.error) {
    invalidReviewByDetail = parsedCamel.error;
  } else if (
    parsedSnake.value !== undefined &&
    parsedCamel.value !== undefined &&
    parsedSnake.value !== parsedCamel.value
  ) {
    invalidReviewByDetail = `conflicting review_by ("${parsedSnake.value}") and reviewBy ("${parsedCamel.value}")`;
  } else {
    reviewBy = parsedSnake.value ?? parsedCamel.value;
  }

  const owner = nonEmptyString(ownField(record, 'owner'));
  const source = nonEmptyString(ownField(record, 'source'));
  const claimId =
    nonEmptyString(ownField(record, 'claim_id')) ??
    nonEmptyString(ownField(record, 'claimId'));

  return {
    ...(reviewBy !== undefined ? { reviewBy } : {}),
    ...(invalidReviewByDetail !== undefined ? { invalidReviewByDetail } : {}),
    ...(owner !== undefined ? { owner } : {}),
    ...(source !== undefined ? { source } : {}),
    ...(claimId !== undefined ? { claimId } : {}),
  };
}

function parseReviewByValue(
  value: unknown,
  field: string
): { value?: string; error?: string } {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'string') {
    return { error: `${field} must be a YYYY-MM-DD string` };
  }
  const trimmed = value.trim();
  if (!trimmed) return {};
  if (CONTROL_CHARS.test(trimmed)) {
    return { error: `${field} contains control characters` };
  }
  return { value: trimmed };
}

function mergeExtracted(
  primary: ExtractedFreshnessMetadataV1,
  fallback: ExtractedFreshnessMetadataV1
): ExtractedFreshnessMetadataV1 {
  const invalidReviewByDetail =
    primary.invalidReviewByDetail ??
    (primary.reviewBy === undefined
      ? fallback.invalidReviewByDetail
      : undefined);
  const reviewBy =
    primary.invalidReviewByDetail !== undefined
      ? undefined
      : (primary.reviewBy ?? fallback.reviewBy);
  const owner = primary.owner ?? fallback.owner;
  const source = primary.source ?? fallback.source;
  const claimId = primary.claimId ?? fallback.claimId;
  return {
    ...(reviewBy !== undefined ? { reviewBy } : {}),
    ...(invalidReviewByDetail !== undefined ? { invalidReviewByDetail } : {}),
    ...(owner !== undefined ? { owner } : {}),
    ...(source !== undefined ? { source } : {}),
    ...(claimId !== undefined ? { claimId } : {}),
  };
}

function parseFrontmatterBlock(text: string): ExtractedFreshnessMetadataV1 {
  if (!text.startsWith('---\n')) return {};
  const end = text.indexOf('\n---', 4);
  if (end < 0) return {};
  const after = text.slice(end + 4);
  if (after.length > 0 && !after.startsWith('\n')) return {};
  const block = text.slice(4, end);
  const raw: Record<string, unknown> = Object.create(null);

  for (const line of block.split('\n')) {
    if (!line || line.startsWith(' ') || line.startsWith('\t')) continue;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) continue;
    const key = trimmed.slice(0, colon).trim();
    if (
      key !== 'review_by' &&
      key !== 'reviewBy' &&
      key !== 'owner' &&
      key !== 'source' &&
      key !== 'claim_id' &&
      key !== 'claimId'
    ) {
      continue;
    }
    const rhs = stripYamlScalar(trimmed.slice(colon + 1).trim());
    if (rhs !== undefined) raw[key] = rhs;
  }
  return extractFromRecord(raw);
}

function parseCitationHeaderFields(text: string): ExtractedFreshnessMetadataV1 {
  const splitAt = text.indexOf('\n\n');
  if (splitAt <= 0) return {};
  const header = text.slice(0, splitAt);
  const lines = header.split('\n');
  if (
    lines.length === 0 ||
    lines.some(
      (line) =>
        !/^(?:source|locator|when|agent|owner|review_by|reviewBy|claim_id|claimId): \S/u.test(
          line
        )
    )
  ) {
    return {};
  }
  const raw: Record<string, unknown> = Object.create(null);
  for (const line of lines) {
    const colon = line.indexOf(': ');
    const key = line.slice(0, colon);
    const val = line.slice(colon + 2).trim();
    if (
      key === 'review_by' ||
      key === 'reviewBy' ||
      key === 'owner' ||
      key === 'source' ||
      key === 'claim_id' ||
      key === 'claimId'
    ) {
      raw[key] = val;
    }
  }
  return extractFromRecord(raw);
}

function stripYamlScalar(raw: string): string | undefined {
  if (!raw || raw === 'null' || raw === '~') return undefined;
  if (
    (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) ||
    (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2)
  ) {
    return raw.slice(1, -1).trim() || undefined;
  }
  const commentIdx = raw.indexOf(' #');
  const unquoted = (commentIdx >= 0 ? raw.slice(0, commentIdx) : raw).trim();
  if (!unquoted || unquoted === 'null' || unquoted === '~') return undefined;
  return unquoted;
}

export function parseIsoCalendarDate(value: string): number | null {
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.trunc(utcMs / MS_PER_DAY);
}

function validateReceiptShape(value: unknown): KnowledgeFreshnessReceiptV1 {
  const obj = snapshotPlainJson(value, new Set()) as Record<string, unknown>;
  if (!isPlainObject(obj)) {
    throw new Error('Freshness receipt must be a plain JSON object.');
  }
  const allowedTop = [
    'version',
    'scope',
    'ok',
    'asOf',
    'policy',
    'pack',
    'summary',
    'entries',
    'findings',
    'receiptDigest',
  ];
  for (const key of Object.keys(obj)) {
    if (!allowedTop.includes(key)) {
      throw new Error(`Freshness receipt has unknown field: ${key}.`);
    }
  }
  if (obj.version !== KNOWLEDGE_FRESHNESS_RECEIPT_VERSION) {
    throw new Error('Unsupported freshness receipt version.');
  }
  if (obj.scope !== 'pre-pack' && obj.scope !== 'v5-image') {
    throw new Error('Freshness receipt scope must be pre-pack or v5-image.');
  }
  if (typeof obj.ok !== 'boolean') {
    throw new Error('Freshness receipt ok must be a boolean.');
  }
  if (typeof obj.asOf !== 'string' || parseIsoCalendarDate(obj.asOf) === null) {
    throw new Error('Freshness receipt asOf must be a valid YYYY-MM-DD date.');
  }
  if (
    typeof obj.receiptDigest !== 'string' ||
    !STATE_ROOT.test(obj.receiptDigest)
  ) {
    throw new Error('Freshness receipt digest is invalid.');
  }
  validatePolicyShape(obj.policy);
  if (obj.scope === 'v5-image') {
    if (!isPlainObject(obj.pack)) {
      throw new Error('v5-image freshness receipt must include pack pin.');
    }
    const packKeys = Object.keys(obj.pack);
    const requiredPackKeys = ['sha256', 'stateRoot', 'bytes'];
    for (const key of packKeys) {
      if (!requiredPackKeys.includes(key)) {
        throw new Error(
          `Freshness receipt pack pin shape is invalid. pack has unexpected field "${shownKey(key)}".`
        );
      }
    }
    for (const key of requiredPackKeys) {
      if (!packKeys.includes(key)) {
        throw new Error(
          `Freshness receipt pack pin shape is invalid. pack is missing "${key}".`
        );
      }
    }
    if (typeof obj.pack.sha256 !== 'string' || !HEX_64.test(obj.pack.sha256)) {
      throw new Error(
        'Freshness receipt pack pin values are invalid. pack.sha256 must be a 64-character lowercase hex string.'
      );
    }
    if (
      typeof obj.pack.stateRoot !== 'string' ||
      !STATE_ROOT.test(obj.pack.stateRoot)
    ) {
      throw new Error(
        'Freshness receipt pack pin values are invalid. pack.stateRoot must be a sha256 digest.'
      );
    }
    if (!isNonNegativeSafeInt(obj.pack.bytes)) {
      throw new Error(
        'Freshness receipt pack pin values are invalid. pack.bytes must be a non-negative safe integer.'
      );
    }
  } else if (hasOwn(obj, 'pack')) {
    throw new Error('pre-pack freshness receipt must not include pack pin.');
  }
  if (!isPlainObject(obj.summary)) {
    throw new Error('Freshness receipt summary must be an object.');
  }
  if (!safeIsArray(obj.entries)) {
    throw new Error(
      'Freshness receipt entries and findings must be arrays. entries must be an array.'
    );
  }
  if (!safeIsArray(obj.findings)) {
    throw new Error(
      'Freshness receipt entries and findings must be arrays. findings must be an array.'
    );
  }
  for (let i = 0; i < obj.entries.length; i += 1) {
    validateEntryReport(obj.entries[i], i);
  }
  for (let i = 0; i < obj.findings.length; i += 1) {
    validateFindingReport(obj.findings[i], i);
  }
  return obj as unknown as KnowledgeFreshnessReceiptV1;
}

const VALID_POLICY_KEYS = [
  'expiringWithinDays',
  'requireOwner',
  'requireSource',
  'requireReviewBy',
  'failOnExpiring',
] as const;

function validatePolicyShape(value: unknown): void {
  if (!isPlainObject(value)) {
    throw new Error('Freshness receipt policy must be a plain object.');
  }
  const keys = Object.keys(value);
  for (const key of keys) {
    if (!(VALID_POLICY_KEYS as readonly string[]).includes(key)) {
      throw new Error(`Freshness receipt policy has unknown field: ${key}.`);
    }
  }
  for (const key of VALID_POLICY_KEYS) {
    if (!hasOwn(value, key)) {
      throw new Error(`Freshness receipt policy is missing field: ${key}.`);
    }
  }
  const days = value.expiringWithinDays;
  if (!isNonNegativeSafeInt(days) || days > MAX_EXPIRING_WITHIN_DAYS) {
    throw new Error(
      `Freshness receipt policy expiringWithinDays must be an integer between 0 and ${MAX_EXPIRING_WITHIN_DAYS}.`
    );
  }
  for (const flag of [
    'requireOwner',
    'requireSource',
    'requireReviewBy',
    'failOnExpiring',
  ] as const) {
    if (typeof value[flag] !== 'boolean') {
      throw new Error(`Freshness receipt policy ${flag} must be a boolean.`);
    }
  }
}

const VALID_STATUSES = new Set<string>([
  'fresh',
  'expiring',
  'expired',
  'invalid-review-by',
  'missing-review-by',
]);
const VALID_FINDING_CODES = new Set<string>([
  'expired',
  'expiring-soon',
  'invalid-review-by',
  'missing-review-by',
  'missing-owner',
  'missing-source',
]);

function validateEntryReport(value: unknown, index: number): void {
  if (!isPlainObject(value)) {
    throw new Error(`Freshness receipt entries[${index}] must be an object.`);
  }
  const allowed = [
    'subjectId',
    'kind',
    'path',
    'claimId',
    'reviewBy',
    'owner',
    'source',
    'daysRemaining',
    'status',
  ];
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new Error(
        `Freshness receipt entries[${index}] has unknown field: ${key}.`
      );
    }
  }
  const prefix = `Freshness receipt entries[${index}] is malformed.`;
  if (typeof value.subjectId !== 'string' || !value.subjectId) {
    throw new Error(
      `${prefix} entries[${index}].subjectId must be a non-empty string.`
    );
  }
  if (typeof value.kind !== 'string' || !value.kind) {
    throw new Error(
      `${prefix} entries[${index}].kind must be a non-empty string.`
    );
  }
  for (const field of [
    'path',
    'claimId',
    'reviewBy',
    'owner',
    'source',
  ] as const) {
    if (value[field] !== null && typeof value[field] !== 'string') {
      throw new Error(
        `${prefix} entries[${index}].${field} must be a string or null.`
      );
    }
  }
  if (
    value.daysRemaining !== null &&
    (typeof value.daysRemaining !== 'number' ||
      !Number.isSafeInteger(value.daysRemaining))
  ) {
    throw new Error(
      `${prefix} entries[${index}].daysRemaining must be a safe integer or null.`
    );
  }
  if (typeof value.status !== 'string' || !VALID_STATUSES.has(value.status)) {
    throw new Error(
      `${prefix} entries[${index}].status must be "fresh", "expiring", "expired", "invalid-review-by", or "missing-review-by".`
    );
  }
}

function validateFindingReport(value: unknown, index: number): void {
  if (!isPlainObject(value)) {
    throw new Error(`Freshness receipt findings[${index}] must be an object.`);
  }
  const allowed = [
    'code',
    'severity',
    'subjectId',
    'path',
    'claimId',
    'reviewBy',
    'daysRemaining',
    'detail',
  ];
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new Error(
        `Freshness receipt findings[${index}] has unknown field: ${key}.`
      );
    }
  }
  const prefix = `Freshness receipt findings[${index}] is malformed.`;
  if (typeof value.code !== 'string' || !VALID_FINDING_CODES.has(value.code)) {
    throw new Error(
      `${prefix} findings[${index}].code must be "expired", "expiring-soon", "invalid-review-by", "missing-review-by", "missing-owner", or "missing-source".`
    );
  }
  if (value.severity !== 'error' && value.severity !== 'warning') {
    throw new Error(
      `${prefix} findings[${index}].severity must be "error" or "warning".`
    );
  }
  if (typeof value.subjectId !== 'string' || !value.subjectId) {
    throw new Error(
      `${prefix} findings[${index}].subjectId must be a non-empty string.`
    );
  }
  for (const field of ['path', 'claimId', 'reviewBy'] as const) {
    if (value[field] !== null && typeof value[field] !== 'string') {
      throw new Error(
        `${prefix} findings[${index}].${field} must be a string or null.`
      );
    }
  }
  if (
    value.daysRemaining !== null &&
    (typeof value.daysRemaining !== 'number' ||
      !Number.isSafeInteger(value.daysRemaining))
  ) {
    throw new Error(
      `${prefix} findings[${index}].daysRemaining must be a safe integer or null.`
    );
  }
  if (typeof value.detail !== 'string' || !value.detail) {
    throw new Error(
      `${prefix} findings[${index}].detail must be a non-empty string.`
    );
  }
}

function stripReceiptDigest(
  receipt: KnowledgeFreshnessReceiptV1
): Omit<KnowledgeFreshnessReceiptV1, 'receiptDigest'> {
  const { receiptDigest: _ignored, ...rest } = receipt;
  return rest;
}

function compareEntryInputs(
  a: NormalizedEntryInput,
  b: NormalizedEntryInput
): number {
  return (
    cmpStr(a.subjectId, b.subjectId) ||
    cmpStr(a.claimId ?? '', b.claimId ?? '') ||
    cmpStr(a.path ?? '', b.path ?? '')
  );
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField<T extends object, K extends keyof T>(
  value: T,
  key: K
): T[K] | undefined {
  return hasOwn(value, key) ? value[key] : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || CONTROL_CHARS.test(trimmed)) return undefined;
  return trimmed;
}

function readRequiredString(
  obj: Record<string, unknown>,
  key: string,
  label: string
): string {
  const value = ownField(obj, key);
  if (typeof value !== 'string' || !value.trim() || CONTROL_CHARS.test(value)) {
    throw new Error(`${label}.${key} must be a non-empty string.`);
  }
  return value.trim();
}

function readOptionalCleanString(
  obj: Record<string, unknown>,
  key: string,
  label: string
): string | undefined {
  const value = ownField(obj, key);
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim() || CONTROL_CHARS.test(value)) {
    throw new Error(`${label}.${key} must be a non-empty string.`);
  }
  return value.trim();
}

function decodeUtf8BestEffort(bytes: Uint8Array): string | undefined {
  if (typeof TextDecoder === 'function') {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return undefined;
    }
  }
  const text = getTextDecoder().decode(bytes);
  const encoded = getTextEncoder().encode(text);
  if (
    encoded.length === bytes.length &&
    encoded.every((b, idx) => b === bytes[idx])
  ) {
    return text;
  }
  return undefined;
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH) {
    return false;
  }
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (!value || typeof value !== 'object' || !SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    return false;
  }
  try {
    SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if ((buffer as ArrayBuffer & { detached?: boolean }).detached === true) {
    return true;
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function snapshotInputBytes(input: unknown): Uint8Array {
  if (
    ArrayBuffer.isView(input) &&
    TYPED_ARRAY_TAG?.call(input) === 'Uint8Array'
  ) {
    const view = input as Uint8Array;
    const buffer = view.buffer;
    if (isArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) {
        throw new Error('Freshness input buffer must not be detached.');
      }
    } else if (!isSharedArrayBuffer(buffer)) {
      throw new Error('Freshness input must be a Uint8Array or ArrayBuffer.');
    }
    const copy = new Uint8Array(view.byteLength);
    copy.set(new Uint8Array(buffer, view.byteOffset, view.byteLength));
    return copy;
  }
  if (isArrayBuffer(input)) {
    if (isDetachedArrayBuffer(input)) {
      throw new Error('Freshness input buffer must not be detached.');
    }
    const view = new Uint8Array(input);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  if (isSharedArrayBuffer(input)) {
    const view = new Uint8Array(input);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  throw new Error('Freshness input must be a Uint8Array or ArrayBuffer.');
}

function shownKey(key: string): string {
  return /^[\w@.:/+-]{1,100}$/.test(key) ? key : '(unprintable)';
}

function childPath(base: string, key: string): string {
  return /^[A-Za-z_$][\w$]{0,63}$/.test(key)
    ? `${base}.${key}`
    : `${base}[${JSON.stringify(key.slice(0, 64))}]`;
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function snapshotPlainJson(
  value: unknown,
  seen = new Set<object>(),
  path = 'receipt'
): unknown {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new Error(
        `Freshness receipt contains invalid number. ${path} must be a finite number (not -0).`
      );
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new Error(
      `Freshness receipt contains non-JSON value. ${path} cannot be ${typeof value}.`
    );
  }
  if (seen.has(value)) {
    throw new Error(
      `Freshness receipt contains circular reference. ${path} is circular.`
    );
  }
  seen.add(value);
  try {
    let isArr: boolean;
    try {
      isArr = Array.isArray(value);
    } catch {
      throw new Error(
        `Freshness receipt contains unreadable object. ${path} could not be read.`
      );
    }
    if (isArr) {
      let len: number;
      try {
        len = (value as unknown[]).length;
      } catch {
        throw new Error(
          `Freshness receipt contains unreadable object. ${path} could not be read.`
        );
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        throw new Error(
          `Freshness receipt contains unreadable object. ${path} could not be read.`
        );
      }
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        let present: boolean;
        let elem: unknown;
        try {
          present = hasOwn(value, i);
          elem = present ? (value as unknown[])[i] : undefined;
        } catch {
          throw new Error(
            `Freshness receipt contains unreadable object. ${path}[${i}] could not be read.`
          );
        }
        if (!present) {
          throw new Error(
            `Freshness receipt contains sparse array. ${path}[${i}] must not be a sparse hole.`
          );
        }
        out.push(snapshotPlainJson(elem, seen, `${path}[${i}]`));
      }
      return out;
    }
    let plain: boolean;
    let hasToJson: boolean;
    try {
      plain = isPlainObject(value);
      hasToJson =
        plain && typeof (value as { toJSON?: unknown }).toJSON === 'function';
    } catch {
      throw new Error(
        `Freshness receipt contains unreadable object. ${path} could not be read.`
      );
    }
    if (!plain || hasToJson) {
      throw new Error(
        `Freshness receipt contains non-plain object. ${path} must be a plain object.`
      );
    }
    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      throw new Error(
        `Freshness receipt contains unreadable object. ${path} could not be read.`
      );
    }
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (key === '__proto__') {
        throw new Error(
          `Freshness receipt contains forbidden __proto__ key. ${path} must not define "__proto__".`
        );
      }
      const nextPath = childPath(path, key);
      let rawChild: unknown;
      try {
        rawChild = (value as Record<string, unknown>)[key];
      } catch {
        throw new Error(
          `Freshness receipt contains unreadable object. ${nextPath} could not be read.`
        );
      }
      const child = snapshotPlainJson(rawChild, seen, nextPath);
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

function canonicalJsonString(value: Record<string, unknown>): string {
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort(cmpStr)) {
    sorted[key] = value[key];
  }
  return JSON.stringify(sorted);
}
