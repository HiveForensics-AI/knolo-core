import {
  canonicalCbor,
  digestDomain,
  knowledgePolicyRootV5,
  mountKnowledgeImageV5,
  type KnowledgeImageV5,
  type KnowledgeObjectV1,
  type KnowledgePolicyV1,
  type CborValue,
} from '@knolo/core';

export type EvidenceGateClaimModalityV1 =
  'fact' | 'instruction' | 'condition' | 'calculation';

export type EvidenceGateEvidenceRelationV1 =
  'supports' | 'contradicts' | 'qualifies';

export type EvidenceGateEvidenceReferenceV1 = {
  objectId: string;
  sourceDigest: string;
  start: number;
  end: number;
  relation: EvidenceGateEvidenceRelationV1;
};

export type EvidenceGateClaimV1 = {
  id: string;
  text: string;
  modality: EvidenceGateClaimModalityV1;
  evidence: EvidenceGateEvidenceReferenceV1[];
};

export type EvidenceGateConflictPolicyV1 = 'contested' | 'abstain';

export type EvidenceGatePolicyV1 = {
  knowledge: KnowledgePolicyV1;
  asOf?: string;
  minAuthority?: number;
  onConflict: EvidenceGateConflictPolicyV1;
  requireEvidenceFor: EvidenceGateClaimModalityV1[];
};

export type EvidenceGateLimitsV1 = {
  maxClaims: number;
  maxEvidencePerClaim: number;
  maxClaimTextBytes: number;
};

export type EvidenceGateRequestV1 = {
  image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array;
  claims: EvidenceGateClaimV1[];
  policy: EvidenceGatePolicyV1;
  principal: string;
  limits?: Partial<EvidenceGateLimitsV1>;
};

export type EvidenceGateDecisionV1 =
  'supported' | 'refuted' | 'contested' | 'conditional' | 'unknown';

export type EvidenceGateClaimResultV1 = {
  id: string;
  claimRoot: string;
  decision: EvidenceGateDecisionV1;
  reasons: string[];
  evidence: string[];
};

export type EvidenceGateResultV1 = {
  version: 'evidence-gate-v1';
  stateRoot: string;
  policyRoot: string;
  evaluationRoot: string;
  principal: string;
  asOf?: string;
  limits: EvidenceGateLimitsV1;
  claims: EvidenceGateClaimResultV1[];
  overall: EvidenceGateDecisionV1;
  certificateRoot: string;
  replayHash: string;
};

export type EvidenceGateExplanationV1 = {
  overall: EvidenceGateDecisionV1;
  claims: Array<{
    id: string;
    decision: EvidenceGateDecisionV1;
    reasons: string[];
    evidence: Array<{
      key: string;
      objectId: string;
      text: string;
      relation: EvidenceGateEvidenceRelationV1;
    }>;
  }>;
};

export const DEFAULT_EVIDENCE_GATE_LIMITS_V1: EvidenceGateLimitsV1 = {
  maxClaims: 1000,
  maxEvidencePerClaim: 100,
  maxClaimTextBytes: 10_000,
};

export function evaluateEvidenceGateV1(
  request: EvidenceGateRequestV1
): EvidenceGateResultV1 {
  if (!isPlainRecord(request))
    throw new Error('Evidence Gate request must be an object.');
  const policyRaw = ownProp(request, 'policy');
  if (!isPlainRecord(policyRaw))
    throw new Error('Evidence Gate policy must be an object.');
  const image = resolveImage(
    ownProp(request, 'image') as EvidenceGateRequestV1['image']
  );
  const limits = normalizeLimits(
    ownProp(request, 'limits') as Partial<EvidenceGateLimitsV1> | undefined
  );
  const normalized = validateAndSnapshotRequest(request, policyRaw, image, limits);
  const policyRoot = knowledgePolicyRootV5(normalized.policy.knowledge);
  if (policyRoot !== image.commit.policyRoot)
    throw new Error(
      `Evidence Gate policy root mismatch: expected ${image.commit.policyRoot}, got ${policyRoot}.`
    );

  const objectById = new Map(
    image.objects.map((object) => [object.id, object])
  );
  const claimResults = normalized.claims.map((claim) =>
    evaluateClaim(claim, objectById, normalized.policy, normalized.principal)
  );
  const overall = aggregateDecision(claimResults, normalized.policy.onConflict);
  const evaluationRoot = digestDomain(
    'evidence-policy',
    canonicalCbor({
      knowledgeRoot: policyRoot,
      onConflict: normalized.policy.onConflict,
      requireEvidenceFor: [...normalized.policy.requireEvidenceFor].sort(),
      ...(normalized.policy.asOf === undefined
        ? {}
        : { asOf: normalized.policy.asOf }),
      ...(normalized.policy.minAuthority === undefined
        ? {}
        : { minAuthority: normalized.policy.minAuthority }),
    } as unknown as CborValue)
  );
  const body = {
    version: 'evidence-gate-v1' as const,
    stateRoot: image.stateRoot,
    policyRoot,
    evaluationRoot,
    principal: normalized.principal,
    limits,
    claims: claimResults,
    overall,
    ...(normalized.policy.asOf === undefined
      ? {}
      : { asOf: normalized.policy.asOf }),
  };
  const certificateRoot = digestDomain(
    'evidence-certificate',
    canonicalCbor(body as unknown as CborValue)
  );
  const replayHash = digestDomain(
    'evidence-replay',
    canonicalCbor({
      ...body,
      certificateRoot,
    } as unknown as CborValue)
  );
  return { ...body, certificateRoot, replayHash };
}

export function verifyEvidenceGateV1(
  result: EvidenceGateResultV1,
  request: EvidenceGateRequestV1
): void {
  if (
    !isPlainRecord(result) ||
    !hasOwn(result, 'version') ||
    result.version !== 'evidence-gate-v1'
  )
    throw new Error('Unsupported Evidence Gate result version.');
  const expected = evaluateEvidenceGateV1(request);
  if (
    !bytesEqual(
      canonicalCbor(result as unknown as CborValue),
      canonicalCbor(expected as unknown as CborValue)
    )
  )
    throw new Error('Evidence Gate certificate or replay hash mismatch.');
}

export function explainEvidenceGateV1(
  result: EvidenceGateResultV1,
  request: EvidenceGateRequestV1
): EvidenceGateExplanationV1 {
  verifyEvidenceGateV1(result, request);
  const image = resolveImage(request.image);
  const objectById = new Map(
    image.objects.map((object) => [object.id, object])
  );
  return {
    overall: result.overall,
    claims: request.claims.map((claim, index) => ({
      id: claim.id,
      decision: result.claims[index].decision,
      reasons: result.claims[index].reasons,
      evidence: claim.evidence
        .filter((reference) =>
          result.claims[index].evidence.includes(evidenceKey(reference))
        )
        .map((reference) => {
          const object = objectById.get(reference.objectId);
          return {
            key: evidenceKey(reference),
            objectId: reference.objectId,
            text: object
              ? evidenceSpanTextV1(object, reference.start, reference.end)
              : '',
            relation: reference.relation,
          };
        }),
    })),
  };
}

export function evidenceSourceDigestV1(
  image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  objectId: string
): string {
  const mounted = resolveImage(image);
  const object = mounted.objects.find((candidate) => candidate.id === objectId);
  if (!object) throw new Error(`Unknown Knowledge Image object: ${objectId}.`);
  return sourceDigest(object);
}

export function evidenceSpanTextV1(
  object: Pick<KnowledgeObjectV1, 'bytes'>,
  start: number,
  end: number
): string {
  validateSpan(object.bytes, start, end);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(
      object.bytes.slice(start, end)
    );
  } catch {
    throw new Error('Evidence Gate span bytes must be valid UTF-8.');
  }
}

function resolveImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  if (isImage(input)) return mountKnowledgeImageV5(input.bytes);
  return mountKnowledgeImageV5(input);
}

function isImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): input is KnowledgeImageV5 {
  return (
    isPlainRecord(input) &&
    hasOwn(input, 'bytes') &&
    hasOwn(input, 'objects')
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownProp(value: object, key: string): unknown {
  return hasOwn(value, key)
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

function isDenseArray(value: unknown): value is unknown[] {
  if (!Array.isArray(value)) return false;
  for (let index = 0; index < value.length; index += 1) {
    if (!hasOwn(value, String(index))) return false;
  }
  return true;
}

function isNegativeZero(value: number): boolean {
  return Object.is(value, -0);
}

function normalizeLimits(
  input: Partial<EvidenceGateLimitsV1> | undefined
): EvidenceGateLimitsV1 {
  if (input === undefined) return { ...DEFAULT_EVIDENCE_GATE_LIMITS_V1 };
  if (!isPlainRecord(input))
    throw new Error('Evidence Gate limits must be an object.');
  const allowed = new Set<keyof EvidenceGateLimitsV1>([
    'maxClaims',
    'maxEvidencePerClaim',
    'maxClaimTextBytes',
  ]);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key as keyof EvidenceGateLimitsV1))
      throw new Error(`Unknown Evidence Gate limit: ${key}.`);
  }
  const limits: EvidenceGateLimitsV1 = { ...DEFAULT_EVIDENCE_GATE_LIMITS_V1 };
  for (const key of allowed) {
    if (!hasOwn(input, key) || input[key] === undefined) continue;
    const value = input[key];
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0)
      throw new Error(
        `Evidence Gate limit ${key} must be a positive safe integer.`
      );
    limits[key] = value;
  }
  return limits;
}

function validateAndSnapshotRequest(
  request: Record<string, unknown>,
  policyRaw: Record<string, unknown>,
  image: KnowledgeImageV5,
  limits: EvidenceGateLimitsV1
): {
  principal: string;
  policy: EvidenceGatePolicyV1;
  claims: EvidenceGateClaimV1[];
} {
  const principal = ownProp(request, 'principal');
  if (typeof principal !== 'string' || !principal.trim())
    throw new Error('Evidence Gate principal must be non-empty.');
  const rawClaims = ownProp(request, 'claims');
  if (
    !isDenseArray(rawClaims) ||
    rawClaims.length === 0 ||
    rawClaims.length > limits.maxClaims
  )
    throw new Error(
      `Evidence Gate claims must contain between 1 and ${limits.maxClaims} entries.`
    );
  const onConflict = ownProp(policyRaw, 'onConflict');
  if (onConflict !== 'contested' && onConflict !== 'abstain')
    throw new Error('Evidence Gate onConflict must be contested or abstain.');
  const rawRequire = ownProp(policyRaw, 'requireEvidenceFor');
  if (
    !isDenseArray(rawRequire) ||
    new Set(rawRequire).size !== rawRequire.length ||
    rawRequire.some(
      (modality) =>
        typeof modality !== 'string' ||
        !['fact', 'instruction', 'condition', 'calculation'].includes(modality)
    )
  )
    throw new Error(
      'Evidence Gate requireEvidenceFor contains an unsupported or duplicate modality.'
    );
  const asOf = ownProp(policyRaw, 'asOf');
  if (asOf !== undefined && !isValidIsoDateOrDateTime(asOf))
    throw new Error('Evidence Gate asOf must be an ISO date or date-time.');
  const minAuthority = ownProp(policyRaw, 'minAuthority');
  if (
    minAuthority !== undefined &&
    (typeof minAuthority !== 'number' ||
      !Number.isFinite(minAuthority) ||
      minAuthority < 0 ||
      isNegativeZero(minAuthority))
  )
    throw new Error(
      'Evidence Gate minAuthority must be a non-negative number.'
    );
  const knowledge = ownProp(policyRaw, 'knowledge') as KnowledgePolicyV1;
  const objectById = new Map(
    image.objects.map((object) => [object.id, object])
  );
  const ids = new Set<string>();
  const claims: EvidenceGateClaimV1[] = [];
  for (const claim of rawClaims) {
    if (!isPlainRecord(claim))
      throw new Error('Evidence Gate claim must be an object.');
    const id = ownProp(claim, 'id');
    if (!id || typeof id !== 'string' || ids.has(id))
      throw new Error(
        `Evidence Gate claim id must be unique and non-empty: ${String(id)}.`
      );
    ids.add(id);
    const text = ownProp(claim, 'text');
    if (!text || typeof text !== 'string')
      throw new Error(
        `Evidence Gate claim ${id} text must be non-empty.`
      );
    if (new TextEncoder().encode(text).length > limits.maxClaimTextBytes)
      throw new Error(
        `Evidence Gate claim ${id} exceeds the text limit.`
      );
    const modality = ownProp(claim, 'modality');
    if (
      typeof modality !== 'string' ||
      !['fact', 'instruction', 'condition', 'calculation'].includes(modality)
    )
      throw new Error(
        `Evidence Gate claim ${id} has an unsupported modality.`
      );
    const rawEvidence = ownProp(claim, 'evidence');
    if (
      !isDenseArray(rawEvidence) ||
      rawEvidence.length > limits.maxEvidencePerClaim
    )
      throw new Error(
        `Evidence Gate claim ${id} exceeds the evidence limit.`
      );
    const evidence = rawEvidence.map((reference) =>
      validateReference(reference, objectById)
    );
    claims.push({
      id,
      text,
      modality: modality as EvidenceGateClaimModalityV1,
      evidence,
    });
  }
  return {
    principal,
    policy: {
      knowledge,
      onConflict,
      requireEvidenceFor: rawRequire as EvidenceGateClaimModalityV1[],
      ...(asOf === undefined ? {} : { asOf }),
      ...(minAuthority === undefined ? {} : { minAuthority }),
    },
    claims,
  };
}

function validateReference(
  reference: unknown,
  objectById: Map<string, KnowledgeObjectV1>
): EvidenceGateEvidenceReferenceV1 {
  if (!isPlainRecord(reference))
    throw new Error('Evidence Gate evidence reference must be an object.');
  const objectId = ownProp(reference, 'objectId');
  if (typeof objectId !== 'string' || !objectId)
    throw new Error('Evidence Gate evidence objectId must be non-empty.');
  const relation = ownProp(reference, 'relation');
  if (
    typeof relation !== 'string' ||
    !['supports', 'contradicts', 'qualifies'].includes(relation)
  )
    throw new Error(
      `Unsupported Evidence Gate evidence relation: ${String(relation)}.`
    );
  const object = objectById.get(objectId);
  if (!object)
    throw new Error(
      `Evidence Gate evidence references unknown object ${objectId}.`
    );
  const digest = ownProp(reference, 'sourceDigest');
  if (digest !== sourceDigest(object))
    throw new Error(
      `Evidence Gate source digest mismatch for object ${objectId}.`
    );
  const start = ownProp(reference, 'start');
  const end = ownProp(reference, 'end');
  if (typeof start !== 'number' || typeof end !== 'number')
    throw new Error(
      `Evidence Gate span must be non-empty and within 0..${object.bytes.length}.`
    );
  validateSpan(object.bytes, start, end);
  return {
    objectId,
    sourceDigest: digest,
    start,
    end,
    relation: relation as EvidenceGateEvidenceRelationV1,
  };
}

function validateSpan(bytes: Uint8Array, start: number, end: number): void {
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    isNegativeZero(start) ||
    isNegativeZero(end) ||
    start < 0 ||
    end <= start ||
    end > bytes.length
  )
    throw new Error(
      `Evidence Gate span must be non-empty and within 0..${bytes.length}.`
    );
}

function evaluateClaim(
  claim: EvidenceGateClaimV1,
  objectById: Map<string, KnowledgeObjectV1>,
  policy: EvidenceGatePolicyV1,
  principal: string
): EvidenceGateClaimResultV1 {
  const reasons: string[] = [];
  const evidence: string[] = [];
  let supports = 0;
  let contradicts = 0;
  let qualifies = 0;
  for (const reference of claim.evidence) {
    const object = objectById.get(reference.objectId);
    if (!object || !authorized(object, policy.knowledge, principal)) {
      reasons.push(`evidence-not-authorized:${reference.objectId}`);
      continue;
    }
    if (!applicable(object, policy)) {
      reasons.push(`evidence-not-applicable:${reference.objectId}`);
      continue;
    }
    evidence.push(evidenceKey(reference));
    if (reference.relation === 'supports') supports += 1;
    else if (reference.relation === 'contradicts') contradicts += 1;
    else qualifies += 1;
  }
  const requiresEvidence = policy.requireEvidenceFor.includes(claim.modality);
  let decision: EvidenceGateDecisionV1;
  if (contradicts > 0 && supports > 0) {
    decision = 'contested';
    reasons.push('support-and-contradiction');
  } else if (contradicts > 0) {
    decision = 'refuted';
    reasons.push('contradicting-evidence');
  } else if (supports > 0 && qualifies > 0) {
    decision = 'conditional';
    reasons.push('qualifying-evidence');
  } else if (supports > 0) {
    decision = 'supported';
  } else if (qualifies > 0) {
    decision = 'conditional';
    reasons.push('qualification-without-direct-support');
  } else {
    decision = requiresEvidence ? 'unknown' : 'conditional';
    reasons.push(
      requiresEvidence ? 'no-applicable-evidence' : 'evidence-not-required'
    );
  }
  return {
    id: claim.id,
    claimRoot: claimRoot(claim),
    decision,
    reasons: [...new Set(reasons)].sort(compareText),
    evidence: evidence.sort(compareText),
  };
}

function aggregateDecision(
  claims: EvidenceGateClaimResultV1[],
  conflictPolicy: EvidenceGateConflictPolicyV1
): EvidenceGateDecisionV1 {
  if (claims.some((claim) => claim.decision === 'refuted')) return 'refuted';
  if (claims.some((claim) => claim.decision === 'contested'))
    return conflictPolicy === 'abstain' ? 'unknown' : 'contested';
  if (claims.some((claim) => claim.decision === 'unknown')) return 'unknown';
  if (claims.some((claim) => claim.decision === 'conditional'))
    return 'conditional';
  return 'supported';
}

function authorized(
  object: KnowledgeObjectV1,
  policy: KnowledgePolicyV1,
  principal: string
): boolean {
  const rawRules = isPlainRecord(policy) ? ownProp(policy, 'rules') : undefined;
  const rules = isDenseArray(rawRules) ? rawRules : [];
  const matching = rules.filter((rule) => {
    if (!isPlainRecord(rule)) return false;
    const action = ownProp(rule, 'action');
    const rulePrincipal = ownProp(rule, 'principal');
    const ruleKind = ownProp(rule, 'kind');
    return (
      action === 'read' &&
      (rulePrincipal === undefined || rulePrincipal === principal) &&
      (ruleKind === undefined ||
        (typeof ruleKind === 'string' &&
          ruleKind.toLowerCase() === object.kind))
    );
  });
  if (matching.some((rule) => ownProp(rule as object, 'effect') === 'deny'))
    return false;
  if (matching.some((rule) => ownProp(rule as object, 'effect') === 'allow'))
    return true;
  return isPlainRecord(policy) && ownProp(policy, 'default') === 'allow';
}

function applicable(
  object: KnowledgeObjectV1,
  policy: EvidenceGatePolicyV1
): boolean {
  const meta = isPlainRecord(object.meta) ? object.meta : {};
  if (policy.asOf) {
    const asOf = Date.parse(policy.asOf);
    if (!Number.isFinite(asOf)) return false;
    if (hasOwn(meta, 'validFrom') && meta.validFrom !== undefined) {
      if (!isValidIsoDateOrDateTime(meta.validFrom)) return false;
      const validFrom = Date.parse(meta.validFrom);
      if (!Number.isFinite(validFrom) || validFrom > asOf) return false;
    }
    if (hasOwn(meta, 'validUntil') && meta.validUntil !== undefined) {
      if (!isValidIsoDateOrDateTime(meta.validUntil)) return false;
      const validUntil = Date.parse(meta.validUntil);
      if (!Number.isFinite(validUntil) || validUntil < asOf) return false;
    }
  }
  if (policy.minAuthority !== undefined) {
    const authority = hasOwn(meta, 'authority') ? meta.authority : undefined;
    if (
      typeof authority !== 'number' ||
      !Number.isFinite(authority) ||
      authority < policy.minAuthority
    )
      return false;
  }
  return true;
}

function sourceDigest(object: Pick<KnowledgeObjectV1, 'id' | 'bytes'>): string {
  return digestDomain(
    'evidence-source',
    canonicalCbor({ objectId: object.id, bytes: object.bytes })
  );
}

function claimRoot(claim: EvidenceGateClaimV1): string {
  return digestDomain(
    'evidence-claim',
    canonicalCbor({
      id: claim.id,
      text: claim.text,
      modality: claim.modality,
      evidence: [...claim.evidence]
        .sort((left, right) =>
          compareText(evidenceKey(left), evidenceKey(right))
        )
        .map((reference) => ({
          objectId: reference.objectId,
          sourceDigest: reference.sourceDigest,
          start: reference.start,
          end: reference.end,
          relation: reference.relation,
        })),
    } as unknown as CborValue)
  );
}

function evidenceKey(reference: EvidenceGateEvidenceReferenceV1): string {
  return `${reference.objectId}:${reference.start}:${reference.end}:${reference.relation}`;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function isValidIsoDateOrDateTime(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-](\d{2}):(\d{2})))?$/u.exec(
      value
    );
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (
    calendar.getUTCFullYear() !== year ||
    calendar.getUTCMonth() + 1 !== month ||
    calendar.getUTCDate() !== day
  )
    return false;
  if (match[4] !== undefined) {
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = Number(match[6]);
    if (hour > 23 || minute > 59 || second > 59) return false;
    if (match[8] !== undefined) {
      const offsetHour = Number(match[8]);
      const offsetMinute = Number(match[9]);
      if (offsetHour > 23 || offsetMinute > 59) return false;
    }
  }
  return Number.isFinite(Date.parse(value));
}
