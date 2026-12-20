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

const MAX_ADAPTER_ITEMS = 10_000;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function readOwnEnumerable(
  record: Record<string, unknown>,
  key: string,
  code: 'CORTEX_MODEL_UNBOUND' | 'CORTEX_POLICY_INVALID',
  message: string,
  path: string
): unknown {
  try {
    const desc = Object.getOwnPropertyDescriptor(record, key);
    if (!desc || !desc.enumerable) return undefined;
    return desc.get ? desc.get.call(record) : desc.value;
  } catch {
    throw new CortexError(code, message, path);
  }
}

function snapshotArray(
  value: unknown,
  code: 'CORTEX_MODEL_UNBOUND' | 'CORTEX_POLICY_INVALID',
  message: string,
  path: string,
  maxItems = MAX_ADAPTER_ITEMS
): unknown[] {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new CortexError(code, message, path);
  }
  if (!isArr) {
    throw new CortexError(code, message, path);
  }
  const arr = value as unknown[];
  let len: number;
  try {
    len = arr.length;
  } catch {
    throw new CortexError(code, message, path);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > maxItems
  ) {
    throw new CortexError(code, message, path);
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let currentLen: number;
    let desc: PropertyDescriptor | undefined;
    try {
      currentLen = arr.length;
      desc = Object.getOwnPropertyDescriptor(arr, i);
    } catch {
      throw new CortexError(code, message, path);
    }
    if (currentLen !== len || !desc || !desc.enumerable) {
      throw new CortexError(code, message, path);
    }
    let item: unknown;
    try {
      item = desc.get ? desc.get.call(arr) : desc.value;
    } catch {
      throw new CortexError(code, message, path);
    }
    out.push(item);
  }
  return out;
}

function readPolicyPositiveInt(
  policy: unknown,
  key: 'maxRounds' | 'maxEvidenceInAnswer',
  maxAllowed: number
): number {
  if (!isPlainRecord(policy)) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }
  const raw = readOwnEnumerable(
    policy,
    key,
    'CORTEX_POLICY_INVALID',
    `${key} must be an integer from 1 to ${maxAllowed}.`,
    key
  );
  if (
    typeof raw !== 'number' ||
    !Number.isInteger(raw) ||
    raw <= 0 ||
    raw > maxAllowed
  ) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `${key} must be an integer from 1 to ${maxAllowed}.`,
      key
    );
  }
  return raw;
}

function readPolicyBoolean(policy: unknown, key: 'requireCitations'): boolean {
  if (!isPlainRecord(policy)) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }
  const raw = readOwnEnumerable(
    policy,
    key,
    'CORTEX_POLICY_INVALID',
    `${key} must be a boolean.`,
    key
  );
  if (typeof raw !== 'boolean') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `${key} must be a boolean.`,
      key
    );
  }
  return raw;
}

function safeDescribe(value: unknown): string {
  if (typeof value === 'symbol') return 'symbol';
  if (typeof value === 'bigint') return 'bigint';
  try {
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

type HitSnapshot = {
  hit: RetrievedHit;
  id: string;
  score: number;
  excerpt: string;
  sourceDigest: string;
  source: string | undefined;
};

function snapshotHits(hits: unknown, path: string): HitSnapshot[] {
  const items = snapshotArray(
    hits,
    'CORTEX_MODEL_UNBOUND',
    'Retrieved hits must be an array.',
    path
  );
  const out: HitSnapshot[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!isPlainRecord(item)) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'Retrieved hit must be a plain object.',
        path
      );
    }
    const id = readOwnEnumerable(
      item,
      'id',
      'CORTEX_MODEL_UNBOUND',
      'Retrieved hit id is invalid.',
      path
    );
    const score = readOwnEnumerable(
      item,
      'score',
      'CORTEX_MODEL_UNBOUND',
      'Retrieved hit score is invalid.',
      path
    );
    const excerpt = readOwnEnumerable(
      item,
      'excerpt',
      'CORTEX_MODEL_UNBOUND',
      'Retrieved hit excerpt is invalid.',
      path
    );
    const sourceDigest = readOwnEnumerable(
      item,
      'sourceDigest',
      'CORTEX_MODEL_UNBOUND',
      'Retrieved hit sourceDigest is invalid.',
      path
    );
    const source = readOwnEnumerable(
      item,
      'source',
      'CORTEX_MODEL_UNBOUND',
      'Retrieved hit source is invalid.',
      path
    );
    if (
      typeof id !== 'string' ||
      typeof score !== 'number' ||
      !Number.isFinite(score) ||
      typeof excerpt !== 'string' ||
      typeof sourceDigest !== 'string' ||
      (source !== undefined && typeof source !== 'string')
    ) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'Retrieved hit is malformed.',
        path
      );
    }
    out.push({
      hit: item as RetrievedHit,
      id,
      score,
      excerpt,
      sourceDigest,
      source,
    });
  }
  return out;
}

type EvidenceSnapshot = {
  id: string;
  excerpt: string;
};

function snapshotEvidence(evidence: unknown, path: string): EvidenceSnapshot[] {
  const items = snapshotArray(
    evidence,
    'CORTEX_MODEL_UNBOUND',
    'Evidence must be an array.',
    path
  );
  const out: EvidenceSnapshot[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!isPlainRecord(item)) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'Evidence item must be a plain object.',
        path
      );
    }
    const id = readOwnEnumerable(
      item,
      'id',
      'CORTEX_MODEL_UNBOUND',
      'Evidence id is invalid.',
      path
    );
    const excerpt = readOwnEnumerable(
      item,
      'excerpt',
      'CORTEX_MODEL_UNBOUND',
      'Evidence excerpt is invalid.',
      path
    );
    if (typeof id !== 'string' || typeof excerpt !== 'string') {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'Evidence item is malformed.',
        path
      );
    }
    out.push({ id, excerpt });
  }
  return out;
}

export function validateSubquestions(
  value: unknown,
  policy: CortexPolicyV1
): string[] {
  const maxRounds = readPolicyPositiveInt(
    policy,
    'maxRounds',
    CORTEX_LIMITS.maxRounds
  );
  if (!isPlainRecord(value)) {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'planQuestion must return subquestions.',
      'model.planQuestion'
    );
  }
  const rawList = readOwnEnumerable(
    value,
    'subquestions',
    'CORTEX_MODEL_UNBOUND',
    'planQuestion must return subquestions.',
    'model.planQuestion'
  );
  const list = snapshotArray(
    rawList,
    'CORTEX_MODEL_UNBOUND',
    'planQuestion must return subquestions.',
    'model.planQuestion'
  );
  const limit = list.length < maxRounds ? list.length : maxRounds;
  const out: string[] = [];
  for (let index = 0; index < limit; index += 1) {
    const item = list[index];
    if (typeof item !== 'string') {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'A subquestion must be a string.',
        `model.planQuestion.${index}`
      );
    }
    out.push(normalizeCortexQuestion(item));
  }
  return out;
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
  const maxEvidenceInAnswer = readPolicyPositiveInt(
    policy,
    'maxEvidenceInAnswer',
    CORTEX_LIMITS.maxEvidenceInAnswer
  );
  const snappedHits = snapshotHits(hits, 'model.selectEvidence');
  if (!isPlainRecord(output)) {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'selectEvidence must return selectedIds and a reason.',
      'model.selectEvidence'
    );
  }
  const value = output as Record<string, unknown> & CortexSelectOutput;
  const rawSelectedIds = readOwnEnumerable(
    value,
    'selectedIds',
    'CORTEX_MODEL_UNBOUND',
    'selectEvidence must return selectedIds and a reason.',
    'model.selectEvidence'
  );
  const reason = readOwnEnumerable(
    value,
    'reason',
    'CORTEX_MODEL_UNBOUND',
    'selectEvidence must return selectedIds and a reason.',
    'model.selectEvidence'
  );
  const rawRejected = readOwnEnumerable(
    value,
    'rejected',
    'CORTEX_MODEL_UNBOUND',
    'selectEvidence rejected must be an array.',
    'model.selectEvidence'
  );
  if (typeof reason !== 'string') {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'selectEvidence must return selectedIds and a reason.',
      'model.selectEvidence'
    );
  }
  const selectedIds = snapshotArray(
    rawSelectedIds,
    'CORTEX_MODEL_UNBOUND',
    'selectEvidence must return selectedIds and a reason.',
    'model.selectEvidence'
  );
  const byId = new Map<string, RetrievedHit>();
  for (const entry of snappedHits) {
    byId.set(entry.id, entry.hit);
  }
  const selected: RetrievedHit[] = [];
  const seen = new Set<string>();
  for (const id of selectedIds) {
    if (typeof id !== 'string' || !byId.has(id)) {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        `Model selected unknown evidence id ${safeDescribe(id)}.`,
        'model.selectEvidence'
      );
    }
    if (seen.has(id)) continue;
    seen.add(id);
    const hit = byId.get(id);
    if (hit) selected.push(hit);
  }
  const rejected: Array<{ id: string; reason: string }> = [];
  const rejectedIds = new Set<string>();
  if (rawRejected !== undefined) {
    const rejectedList = snapshotArray(
      rawRejected,
      'CORTEX_MODEL_UNBOUND',
      'selectEvidence rejected must be an array.',
      'model.selectEvidence'
    );
    for (const item of rejectedList) {
      if (!isPlainRecord(item)) {
        throw new CortexError(
          'CORTEX_MODEL_UNBOUND',
          'Model rejected an id that was not retrieved.',
          'model.selectEvidence'
        );
      }
      const itemId = readOwnEnumerable(
        item,
        'id',
        'CORTEX_MODEL_UNBOUND',
        'Model rejected an id that was not retrieved.',
        'model.selectEvidence'
      );
      const itemReason = readOwnEnumerable(
        item,
        'reason',
        'CORTEX_MODEL_UNBOUND',
        'Model rejected an id that was not retrieved.',
        'model.selectEvidence'
      );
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
      rejected.push({ id: itemId, reason: boundReason(itemReason) });
      rejectedIds.add(itemId);
    }
  }
  for (const entry of snappedHits) {
    if (!seen.has(entry.id) && !rejectedIds.has(entry.id)) {
      rejected.push({ id: entry.id, reason: 'not-selected' });
      rejectedIds.add(entry.id);
    }
  }
  return {
    selected: selected.slice(0, maxEvidenceInAnswer),
    rejected,
    reason: boundReason(reason),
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
  const requireCitations = readPolicyBoolean(policy, 'requireCitations');
  const snappedEvidence = snapshotEvidence(evidence, 'model.synthesizeAnswer');
  if (!isPlainRecord(output)) {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'synthesizeAnswer must return text.',
      'model.synthesizeAnswer'
    );
  }
  const value = output as Record<string, unknown> & CortexSynthesizeOutput;
  const text = readOwnEnumerable(
    value,
    'text',
    'CORTEX_MODEL_UNBOUND',
    'synthesizeAnswer must return text.',
    'model.synthesizeAnswer'
  );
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
  const rawClaims = readOwnEnumerable(
    value,
    'claims',
    'CORTEX_MODEL_UNBOUND',
    'Model claims must be an array.',
    'model.synthesizeAnswer'
  );
  const rawCitations = readOwnEnumerable(
    value,
    'citations',
    'CORTEX_MODEL_UNBOUND',
    'Model citations must be an array.',
    'model.synthesizeAnswer'
  );
  const rawGaps = readOwnEnumerable(
    value,
    'gaps',
    'CORTEX_MODEL_UNBOUND',
    'Model gaps must be an array.',
    'model.synthesizeAnswer'
  );
  const byId = new Map<string, EvidenceSnapshot>();
  for (const item of snappedEvidence) {
    byId.set(item.id, item);
  }
  const claims: CortexClaimV1[] = [];
  if (rawClaims !== undefined) {
    const claimList = snapshotArray(
      rawClaims,
      'CORTEX_MODEL_UNBOUND',
      'Model claims must be an array.',
      'model.synthesizeAnswer'
    );
    for (const claim of claimList) {
      if (!isPlainRecord(claim)) {
        throw new CortexError(
          'CORTEX_MODEL_UNBOUND',
          'A model claim is incomplete.',
          'model.synthesizeAnswer'
        );
      }
      const claimText = readOwnEnumerable(
        claim,
        'text',
        'CORTEX_MODEL_UNBOUND',
        'A model claim is incomplete.',
        'model.synthesizeAnswer'
      );
      const rawEvidenceIds = readOwnEnumerable(
        claim,
        'evidenceIds',
        'CORTEX_MODEL_UNBOUND',
        'A model claim is incomplete.',
        'model.synthesizeAnswer'
      );
      if (typeof claimText !== 'string') {
        throw new CortexError(
          'CORTEX_MODEL_UNBOUND',
          'A model claim is incomplete.',
          'model.synthesizeAnswer'
        );
      }
      const evIdsList = snapshotArray(
        rawEvidenceIds,
        'CORTEX_MODEL_UNBOUND',
        'A model claim is incomplete.',
        'model.synthesizeAnswer'
      );
      const evidenceIds: string[] = [];
      for (const id of evIdsList) {
        if (typeof id !== 'string' || !byId.has(id)) {
          throw new CortexError(
            'CORTEX_MODEL_UNBOUND',
            `Model claim cites unknown evidence id ${safeDescribe(id)}.`,
            'model.synthesizeAnswer'
          );
        }
        evidenceIds.push(id);
      }
      claims.push({ text: claimText, evidenceIds });
    }
  }
  const cited = new Set<string>();
  if (rawCitations !== undefined) {
    const citationList = snapshotArray(
      rawCitations,
      'CORTEX_MODEL_UNBOUND',
      'Model citations must be an array.',
      'model.synthesizeAnswer'
    );
    for (const citation of citationList) {
      if (!isPlainRecord(citation)) {
        throw new CortexError(
          'CORTEX_MODEL_UNBOUND',
          'Model citation is not in the selected evidence.',
          'model.synthesizeAnswer'
        );
      }
      const evidenceId = readOwnEnumerable(
        citation,
        'evidenceId',
        'CORTEX_MODEL_UNBOUND',
        'Model citation is not in the selected evidence.',
        'model.synthesizeAnswer'
      );
      if (typeof evidenceId !== 'string' || !byId.has(evidenceId)) {
        throw new CortexError(
          'CORTEX_MODEL_UNBOUND',
          'Model citation is not in the selected evidence.',
          'model.synthesizeAnswer'
        );
      }
      cited.add(evidenceId);
    }
  }
  if (
    requireCitations &&
    (text.length > 0 || claims.length > 0) &&
    cited.size === 0
  ) {
    throw new CortexError(
      'CORTEX_MODEL_UNBOUND',
      'Model answer has no citation in the selected evidence.',
      'model.synthesizeAnswer'
    );
  }
  const citations: CortexCitationV1[] = [];
  for (const id of cited) {
    const item = byId.get(id);
    citations.push({ evidenceId: id, excerpt: item ? item.excerpt : '' });
  }
  const gaps: CortexGapV1[] = [];
  if (rawGaps !== undefined) {
    const gapList = snapshotArray(
      rawGaps,
      'CORTEX_MODEL_UNBOUND',
      'Model gaps must be an array.',
      'model.synthesizeAnswer'
    );
    for (const gap of gapList) {
      if (!isPlainRecord(gap)) {
        throw new CortexError(
          'CORTEX_MODEL_UNBOUND',
          'A model gap is incomplete.',
          'model.synthesizeAnswer'
        );
      }
      const subquestion = readOwnEnumerable(
        gap,
        'subquestion',
        'CORTEX_MODEL_UNBOUND',
        'A model gap is incomplete.',
        'model.synthesizeAnswer'
      );
      const gapReason = readOwnEnumerable(
        gap,
        'reason',
        'CORTEX_MODEL_UNBOUND',
        'A model gap is incomplete.',
        'model.synthesizeAnswer'
      );
      if (typeof subquestion !== 'string' || typeof gapReason !== 'string') {
        throw new CortexError(
          'CORTEX_MODEL_UNBOUND',
          'A model gap is incomplete.',
          'model.synthesizeAnswer'
        );
      }
      gaps.push({
        subquestion: normalizeCortexQuestion(subquestion),
        reason: boundReason(gapReason),
      });
    }
  }
  return { text, claims, citations, gaps };
}

function rankHitSnapshots(hits: readonly RetrievedHit[]): HitSnapshot[] {
  const snapped = snapshotHits(hits, 'hits');
  snapped.sort((left, right) => {
    if (left.score > right.score) return -1;
    if (left.score < right.score) return 1;
    if (left.id < right.id) return -1;
    if (left.id > right.id) return 1;
    return 0;
  });
  return snapped;
}

export function rankHits(hits: readonly RetrievedHit[]): RetrievedHit[] {
  const snapped = rankHitSnapshots(hits);
  const out: RetrievedHit[] = [];
  for (const entry of snapped) {
    out.push(entry.hit);
  }
  return out;
}

export function automaticSelection(
  hits: readonly RetrievedHit[],
  policy: CortexPolicyV1
): {
  selected: RetrievedHit[];
  rejected: Array<{ id: string; reason: string }>;
  reason: string;
} {
  const maxEvidenceInAnswer = readPolicyPositiveInt(
    policy,
    'maxEvidenceInAnswer',
    CORTEX_LIMITS.maxEvidenceInAnswer
  );
  const ranked = rankHitSnapshots(hits);
  const selectedEntries = ranked.slice(0, maxEvidenceInAnswer);
  const selected: RetrievedHit[] = [];
  const chosen = new Set<string>();
  for (const entry of selectedEntries) {
    selected.push(entry.hit);
    chosen.add(entry.id);
  }
  const rejected: Array<{ id: string; reason: string }> = [];
  for (const entry of ranked) {
    if (!chosen.has(entry.id)) {
      rejected.push({ id: entry.id, reason: 'over-cap' });
    }
  }
  return {
    selected,
    rejected,
    reason: 'lexical-rank',
  };
}

export function toEvidence(
  hits: readonly RetrievedHit[]
): CortexEvidenceRefV1[] {
  const snapped = snapshotHits(hits, 'hits');
  const out: CortexEvidenceRefV1[] = [];
  for (const entry of snapped) {
    const ref: CortexEvidenceRefV1 = {
      id: entry.id,
      score: entry.score,
      excerpt: entry.excerpt,
      sourceDigest: entry.sourceDigest,
    };
    if (entry.source !== undefined) ref.source = entry.source;
    out.push(ref);
  }
  return out;
}

export function citationsFor(
  evidence: readonly CortexEvidenceRefV1[]
): CortexCitationV1[] {
  const snapped = snapshotEvidence(evidence, 'evidence');
  const out: CortexCitationV1[] = [];
  for (const item of snapped) {
    out.push({ evidenceId: item.id, excerpt: item.excerpt });
  }
  return out;
}

export function statusForHits(count: number): CortexAnswerStatus {
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 || Object.is(count, -0)) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Hit count must be a non-negative safe integer.',
      'count'
    );
  }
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
