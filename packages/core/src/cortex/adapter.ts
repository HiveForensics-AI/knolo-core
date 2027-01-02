import { CortexError } from './errors.js';
import { CORTEX_LIMITS, normalizeCortexQuestion } from './policy.js';
import type { RetrievedHit } from './retrieve.js';
import type { CortexSelectOutput, CortexSynthesizeOutput } from './session.js';
import type {
  CortexAnswerStatus,
  CortexCitationV1,
  CortexClaimV1,
  CortexEvidenceRefV1,
  CortexGapV1,
  CortexPolicyV1,
} from './types.js';

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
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
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_REGISTRY_PROBE: object = {};
const PROMISE_THEN = Promise.prototype.then;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const NOOP = (): void => {};

function hasErrorBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value)) return true;
  if (hasOwn(value, Symbol.toStringTag)) return true;
  try {
    const proto = Object.getPrototypeOf(value);
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    )
      return true;
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function hasInternalSlot(
  fn: (() => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (ArrayBuffer.isView(value)) return false;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return false;
    } catch {
      /* not a TypedArray */
    }
  }
  if (hasInternalSlot(DATA_VIEW_BYTE_LENGTH, value)) return false;
  if (hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) return false;
  if (hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) return false;
  if (hasInternalSlot(MAP_SIZE, value)) return false;
  if (hasInternalSlot(SET_SIZE, value)) return false;
  if (hasInternalSlot(DATE_VALUE_OF, value)) return false;
  if (hasInternalSlot(REGEXP_SOURCE, value)) return false;
  if (hasInternalSlot(NUMBER_VALUE_OF, value)) return false;
  if (hasInternalSlot(STRING_VALUE_OF, value)) return false;
  if (hasInternalSlot(BOOLEAN_VALUE_OF, value)) return false;
  if (hasInternalSlot(SYMBOL_VALUE_OF, value)) return false;
  if (hasInternalSlot(BIGINT_VALUE_OF, value)) return false;
  try {
    WEAK_MAP_HAS.call(value, value);
    return false;
  } catch {
    /* not a WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return false;
  } catch {
    /* not a WeakSet */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return false;
  } catch {
    /* not a Promise */
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return false;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_REGISTRY_PROBE);
      return false;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  if (hasErrorBrand(value)) return false;
  const tag = OBJECT_TO_STRING.call(value);
  if (tag === '[object Arguments]') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function readDenseArray(
  value: unknown,
  message: string,
  path: string,
  limit?: number
): unknown[] {
  if (!Array.isArray(value)) {
    throw new CortexError('CORTEX_MODEL_UNBOUND', message, path);
  }
  const len = value.length;
  const count = limit === undefined ? len : Math.min(len, Math.max(0, limit));
  const out: unknown[] = [];
  for (let i = 0; i < count; i += 1) {
    if (!hasOwn(value, i)) {
      throw new CortexError('CORTEX_MODEL_UNBOUND', message, path);
    }
    out.push(value[i]);
  }
  if (value.length !== len) {
    throw new CortexError('CORTEX_MODEL_UNBOUND', message, path);
  }
  return out;
}

export function validateSubquestions(
  value: unknown,
  policy: CortexPolicyV1
): string[] {
  if (!isPlainRecord(value)) {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'planQuestion must return subquestions.',
      'model.planQuestion'
    );
  }
  const rawSubquestions = ownField(value, 'subquestions');
  const subquestions = readDenseArray(
    rawSubquestions,
    'planQuestion must return subquestions.',
    'model.planQuestion',
    policy.maxRounds
  );
  return subquestions.map((item, index) => {
    if (typeof item !== 'string') {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'A subquestion must be a string.',
        `model.planQuestion.${index}`
      );
    }
    return normalizeCortexQuestion(item);
  });
}

export function validateSelection(
  output: unknown,
  hits: readonly RetrievedHit[],
  policy: CortexPolicyV1
): {
  selected: RetrievedHit[];
  rejected: Array<{ id: string; reason: string }>;
  reason: string;
} {
  if (!isPlainRecord(output)) {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'selectEvidence must return selectedIds and a reason.',
      'model.selectEvidence'
    );
  }
  const rawSelectedIds = ownField(output, 'selectedIds');
  const rawReason = ownField(output, 'reason');
  const rawRejected = ownField(output, 'rejected');
  if (!Array.isArray(rawSelectedIds) || typeof rawReason !== 'string') {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'selectEvidence must return selectedIds and a reason.',
      'model.selectEvidence'
    );
  }
  const selectedIds = readDenseArray(
    rawSelectedIds,
    'selectEvidence must return selectedIds and a reason.',
    'model.selectEvidence'
  );
  const byId = new Map(hits.map((hit) => [hit.id, hit]));
  const selected: RetrievedHit[] = [];
  const seen = new Set<string>();
  for (const id of selectedIds) {
    if (typeof id !== 'string' || !byId.has(id)) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        `Model selected unknown evidence id ${String(id)}.`,
        'model.selectEvidence'
      );
    }
    if (seen.has(id)) continue;
    seen.add(id);
    const hit = byId.get(id);
    if (hit) selected.push(hit);
  }
  const capped = selected.slice(0, policy.maxEvidenceInAnswer);
  const chosen = new Set(capped.map((hit) => hit.id));
  const rejected: Array<{ id: string; reason: string }> = [];
  const rejectedIds = new Set<string>();
  const rejectedEntries =
    rawRejected === undefined
      ? []
      : readDenseArray(
          rawRejected,
          'Model rejected list must be an array.',
          'model.selectEvidence'
        );
  for (const item of rejectedEntries) {
    if (!isPlainRecord(item)) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'Model rejected an id that was not retrieved.',
        'model.selectEvidence'
      );
    }
    const itemId = ownField(item, 'id');
    const itemReason = ownField(item, 'reason');
    if (
      typeof itemId !== 'string' ||
      !byId.has(itemId) ||
      typeof itemReason !== 'string'
    ) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'Model rejected an id that was not retrieved.',
        'model.selectEvidence'
      );
    }
    if (chosen.has(itemId) || rejectedIds.has(itemId)) continue;
    rejectedIds.add(itemId);
    rejected.push({ id: itemId, reason: boundReason(itemReason) });
  }
  for (const hit of selected.slice(policy.maxEvidenceInAnswer)) {
    if (!rejectedIds.has(hit.id)) {
      rejectedIds.add(hit.id);
      rejected.push({ id: hit.id, reason: 'over-cap' });
    }
  }
  for (const hit of hits) {
    if (!chosen.has(hit.id) && !rejectedIds.has(hit.id)) {
      rejectedIds.add(hit.id);
      rejected.push({ id: hit.id, reason: 'not-selected' });
    }
  }
  return {
    selected: capped,
    rejected,
    reason: boundReason(rawReason),
  };
}

export function validateSynthesis(
  output: unknown,
  evidence: readonly CortexEvidenceRefV1[],
  policy: CortexPolicyV1
): {
  text: string;
  claims: CortexClaimV1[];
  citations: CortexCitationV1[];
  gaps: CortexGapV1[];
} {
  if (!isPlainRecord(output)) {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'synthesizeAnswer must return text.',
      'model.synthesizeAnswer'
    );
  }
  const text = ownField(output, 'text');
  const rawClaims = ownField(output, 'claims');
  const rawCitations = ownField(output, 'citations');
  const rawGaps = ownField(output, 'gaps');
  if (typeof text !== 'string') {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'synthesizeAnswer must return text.',
      'model.synthesizeAnswer'
    );
  }
  if (text.length > CORTEX_LIMITS.maxAnswerChars) {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'Model answer exceeds 8000 characters.',
      'model.synthesizeAnswer'
    );
  }
  const byId = new Map(evidence.map((item) => [item.id, item]));
  const claims: CortexClaimV1[] = [];
  const claimEntries =
    rawClaims === undefined
      ? []
      : readDenseArray(
          rawClaims,
          'A model claim list must be an array.',
          'model.synthesizeAnswer'
        );
  for (const claim of claimEntries) {
    if (!isPlainRecord(claim)) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'A model claim is incomplete.',
        'model.synthesizeAnswer'
      );
    }
    const claimText = ownField(claim, 'text');
    const rawEvidenceIds = ownField(claim, 'evidenceIds');
    if (typeof claimText !== 'string' || !Array.isArray(rawEvidenceIds)) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'A model claim is incomplete.',
        'model.synthesizeAnswer'
      );
    }
    const evidenceIds = readDenseArray(
      rawEvidenceIds,
      'A model claim is incomplete.',
      'model.synthesizeAnswer'
    ).map((id) => {
      if (typeof id !== 'string' || !byId.has(id)) {
        throw new CortexError(
          'CORTEX_MODEL_UNBOUND',
          `Model claim cites unknown evidence id ${String(id)}.`,
          'model.synthesizeAnswer'
        );
      }
      return id;
    });
    claims.push({ text: claimText, evidenceIds });
  }
  const cited = new Set<string>();
  const citationEntries =
    rawCitations === undefined
      ? []
      : readDenseArray(
          rawCitations,
          'Model citations must be an array.',
          'model.synthesizeAnswer'
        );
  for (const citation of citationEntries) {
    if (!isPlainRecord(citation)) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'Model citation is not in the selected evidence.',
        'model.synthesizeAnswer'
      );
    }
    const evidenceId = ownField(citation, 'evidenceId');
    if (typeof evidenceId !== 'string' || !byId.has(evidenceId)) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'Model citation is not in the selected evidence.',
        'model.synthesizeAnswer'
      );
    }
    cited.add(evidenceId);
  }
  if (
    policy.requireCitations &&
    (text.length > 0 || claims.length > 0) &&
    cited.size === 0
  ) {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'Model answer has no citation in the selected evidence.',
      'model.synthesizeAnswer'
    );
  }
  const citations: CortexCitationV1[] = [...cited].map((id) => {
    const item = byId.get(id);
    return { evidenceId: id, excerpt: item?.excerpt ?? '' };
  });
  const gaps: CortexGapV1[] = [];
  const gapEntries =
    rawGaps === undefined
      ? []
      : readDenseArray(
          rawGaps,
          'Model gaps must be an array.',
          'model.synthesizeAnswer'
        );
  for (const gap of gapEntries) {
    if (!isPlainRecord(gap)) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'A model gap is incomplete.',
        'model.synthesizeAnswer'
      );
    }
    const subquestion = ownField(gap, 'subquestion');
    const reason = ownField(gap, 'reason');
    if (typeof subquestion !== 'string' || typeof reason !== 'string') {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'A model gap is incomplete.',
        'model.synthesizeAnswer'
      );
    }
    gaps.push({
      subquestion: normalizeCortexQuestion(subquestion),
      reason: boundReason(reason),
    });
  }
  return { text, claims, citations, gaps };
}

export function rankHits(hits: readonly RetrievedHit[]): RetrievedHit[] {
  return [...hits].sort(
    (left, right) =>
      right.score - left.score ||
      (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  );
}

export function automaticSelection(
  hits: readonly RetrievedHit[],
  policy: CortexPolicyV1
): {
  selected: RetrievedHit[];
  rejected: Array<{ id: string; reason: string }>;
  reason: string;
} {
  const ranked = rankHits(hits);
  const selected = ranked.slice(0, policy.maxEvidenceInAnswer);
  const chosen = new Set(selected.map((hit) => hit.id));
  return {
    selected,
    rejected: ranked
      .filter((hit) => !chosen.has(hit.id))
      .map((hit) => ({ id: hit.id, reason: 'over-cap' })),
    reason: 'lexical-rank',
  };
}

export function toEvidence(
  hits: readonly RetrievedHit[]
): CortexEvidenceRefV1[] {
  return hits.map((hit) => {
    const ref: CortexEvidenceRefV1 = {
      id: hit.id,
      score: hit.score,
      excerpt: hit.excerpt,
      sourceDigest: hit.sourceDigest,
    };
    if (hit.source !== undefined) ref.source = hit.source;
    return ref;
  });
}

export function citationsFor(
  evidence: readonly CortexEvidenceRefV1[]
): CortexCitationV1[] {
  return evidence.map((item) => ({
    evidenceId: item.id,
    excerpt: item.excerpt,
  }));
}

export function statusForHits(count: number): CortexAnswerStatus {
  return count > 0 ? 'ANSWERED' : 'INSUFFICIENT_EVIDENCE';
}

function boundReason(reason: string): string {
  const limit = CORTEX_LIMITS.maxReasonChars;
  if (reason.length <= limit) return reason;
  // Back up one unit when the cut would split a surrogate pair.
  const split =
    isHighSurrogate(reason.charCodeAt(limit - 1)) &&
    isLowSurrogate(reason.charCodeAt(limit));
  return reason.slice(0, split ? limit - 1 : limit);
}

function isHighSurrogate(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}
