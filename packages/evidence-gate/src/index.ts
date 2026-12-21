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

const VALID_MODALITIES = new Set<string>([
  'fact',
  'instruction',
  'condition',
  'calculation',
]);

const VALID_RELATIONS = new Set<string>([
  'supports',
  'contradicts',
  'qualifies',
]);

const MAX_SNAPSHOT_DEPTH = 32;
const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

const objectToString = Object.prototype.toString;
const hasOwnProperty = Object.prototype.hasOwnProperty;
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
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const dateGetTime = Date.prototype.getTime;
const regExpExec = RegExp.prototype.exec;
const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;

type SnapshottedRequest = {
  image: KnowledgeImageV5;
  objectById: Map<string, KnowledgeObjectV1>;
  principal: string;
  policy: EvidenceGatePolicyV1;
  limits: EvidenceGateLimitsV1;
  claims: EvidenceGateClaimV1[];
};

export function evaluateEvidenceGateV1(
  request: EvidenceGateRequestV1
): EvidenceGateResultV1 {
  const snapped = snapshotAndValidateRequest(request);
  return evaluateSnapshottedRequest(snapped);
}

export function verifyEvidenceGateV1(
  result: EvidenceGateResultV1,
  request: EvidenceGateRequestV1
): void {
  const snappedResult = snapshotResultObject(result);
  const snappedRequest = snapshotAndValidateRequest(request);
  verifySnapshottedResult(
    snappedResult,
    evaluateSnapshottedRequest(snappedRequest)
  );
}

export function explainEvidenceGateV1(
  result: EvidenceGateResultV1,
  request: EvidenceGateRequestV1
): EvidenceGateExplanationV1 {
  const snappedResult = snapshotResultObject(result);
  const snappedRequest = snapshotAndValidateRequest(request);
  const expected = evaluateSnapshottedRequest(snappedRequest);
  verifySnapshottedResult(snappedResult, expected);

  return {
    overall: expected.overall,
    claims: snappedRequest.claims.map((claim, index) => ({
      id: claim.id,
      decision: expected.claims[index].decision,
      reasons: [...expected.claims[index].reasons],
      evidence: claim.evidence
        .filter((reference) =>
          expected.claims[index].evidence.includes(evidenceKey(reference))
        )
        .map((reference) => {
          const object = snappedRequest.objectById.get(reference.objectId);
          return {
            key: evidenceKey(reference),
            objectId: reference.objectId,
            text: object
              ? decodeSpanBytes(object.bytes, reference.start, reference.end)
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
  if (typeof objectId !== 'string' || !objectId)
    throw new Error(`Unknown Knowledge Image object: ${String(objectId)}.`);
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
  if (!isPlainRecord(object) || !hasOwn(object, 'bytes'))
    throw new Error('Evidence Gate object must provide bytes.');
  const bytes = copyUint8Bytes(object.bytes, 'Evidence Gate object bytes');
  return decodeSpanBytes(bytes, start, end);
}

function evaluateSnapshottedRequest(
  snapped: SnapshottedRequest
): EvidenceGateResultV1 {
  const { image, objectById, principal, policy, limits, claims } = snapped;
  const policyRoot = knowledgePolicyRootV5(policy.knowledge);
  if (policyRoot !== image.commit.policyRoot)
    throw new Error(
      `Evidence Gate policy root mismatch: expected ${image.commit.policyRoot}, got ${policyRoot}.`
    );

  const claimResults = claims.map((claim) =>
    evaluateClaim(claim, objectById, policy, principal)
  );
  const overall = aggregateDecision(claimResults, policy.onConflict);
  const evaluationRoot = digestDomain(
    'evidence-policy',
    canonicalCbor({
      knowledgeRoot: policyRoot,
      onConflict: policy.onConflict,
      requireEvidenceFor: [...policy.requireEvidenceFor].sort(),
      ...(policy.asOf === undefined ? {} : { asOf: policy.asOf }),
      ...(policy.minAuthority === undefined
        ? {}
        : { minAuthority: policy.minAuthority }),
    } as unknown as CborValue)
  );
  const body = {
    version: 'evidence-gate-v1' as const,
    stateRoot: image.stateRoot,
    policyRoot,
    evaluationRoot,
    principal,
    limits,
    claims: claimResults,
    overall,
    ...(policy.asOf === undefined ? {} : { asOf: policy.asOf }),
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

function verifySnapshottedResult(
  snappedResult: Record<string, unknown>,
  expected: EvidenceGateResultV1
): void {
  if (
    !bytesEqual(
      canonicalCbor(snappedResult as unknown as CborValue),
      canonicalCbor(expected as unknown as CborValue)
    )
  )
    throw new Error('Evidence Gate certificate or replay hash mismatch.');
}

function snapshotAndValidateRequest(
  request: EvidenceGateRequestV1
): SnapshottedRequest {
  if (!isPlainRecord(request))
    throw new Error('Evidence Gate request must be an object.');

  const rawPolicy = ownProperty(request, 'policy');
  if (!isPlainRecord(rawPolicy))
    throw new Error('Evidence Gate policy must be an object.');

  const rawImage = ownProperty(request, 'image');
  const rawLimits = ownProperty(request, 'limits');
  const rawPrincipal = ownProperty(request, 'principal');
  const rawClaims = ownProperty(request, 'claims');

  const image = resolveImage(
    rawImage as KnowledgeImageV5 | ArrayBufferLike | Uint8Array
  );
  const limits = normalizeLimits(
    rawLimits as Partial<EvidenceGateLimitsV1> | undefined
  );

  if (typeof rawPrincipal !== 'string' || !rawPrincipal.trim())
    throw new Error('Evidence Gate principal must be non-empty.');

  const policy = snapshotPolicy(rawPolicy);
  const objectById = new Map(
    image.objects.map((object) => [object.id, object])
  );
  const claims = snapshotClaims(rawClaims, objectById, limits);

  return {
    image,
    objectById,
    principal: rawPrincipal,
    policy,
    limits,
    claims,
  };
}

function snapshotPolicy(
  rawPolicy: Record<string, unknown>
): EvidenceGatePolicyV1 {
  const onConflict = ownProperty(rawPolicy, 'onConflict');
  if (onConflict !== 'contested' && onConflict !== 'abstain')
    throw new Error('Evidence Gate onConflict must be contested or abstain.');

  const rawRequire = ownProperty(rawPolicy, 'requireEvidenceFor');
  if (!Array.isArray(rawRequire))
    throw new Error(
      'Evidence Gate requireEvidenceFor contains an unsupported or duplicate modality.'
    );
  const requireEvidenceFor: EvidenceGateClaimModalityV1[] = [];
  const seenModalities = new Set<string>();
  for (let index = 0; index < rawRequire.length; index += 1) {
    if (!hasOwn(rawRequire, index))
      throw new Error(
        'Evidence Gate requireEvidenceFor contains an unsupported or duplicate modality.'
      );
    const modality = rawRequire[index];
    if (
      typeof modality !== 'string' ||
      !VALID_MODALITIES.has(modality) ||
      seenModalities.has(modality)
    )
      throw new Error(
        'Evidence Gate requireEvidenceFor contains an unsupported or duplicate modality.'
      );
    seenModalities.add(modality);
    requireEvidenceFor.push(modality as EvidenceGateClaimModalityV1);
  }

  const asOf = ownProperty(rawPolicy, 'asOf');
  if (asOf !== undefined && !isValidIsoDateOrDateTime(asOf))
    throw new Error('Evidence Gate asOf must be an ISO date or date-time.');

  const minAuthority = ownProperty(rawPolicy, 'minAuthority');
  if (
    minAuthority !== undefined &&
    (typeof minAuthority !== 'number' ||
      !Number.isFinite(minAuthority) ||
      minAuthority < 0 ||
      Object.is(minAuthority, -0))
  )
    throw new Error(
      'Evidence Gate minAuthority must be a non-negative number.'
    );

  const rawKnowledge = ownProperty(rawPolicy, 'knowledge');
  const knowledge = snapshotKnowledgePolicy(rawKnowledge);

  return {
    knowledge,
    onConflict,
    requireEvidenceFor,
    ...(asOf === undefined ? {} : { asOf }),
    ...(minAuthority === undefined ? {} : { minAuthority }),
  };
}

function snapshotKnowledgePolicy(raw: unknown): KnowledgePolicyV1 {
  if (!isPlainRecord(raw))
    throw new Error('Evidence Gate knowledge policy must be an object.');
  return snapshotPlainJsonValue(raw, new Set(), 0) as KnowledgePolicyV1;
}

function snapshotClaims(
  rawClaims: unknown,
  objectById: Map<string, KnowledgeObjectV1>,
  limits: EvidenceGateLimitsV1
): EvidenceGateClaimV1[] {
  if (
    !Array.isArray(rawClaims) ||
    rawClaims.length === 0 ||
    rawClaims.length > limits.maxClaims
  )
    throw new Error(
      `Evidence Gate claims must contain between 1 and ${limits.maxClaims} entries.`
    );

  const ids = new Set<string>();
  const claims: EvidenceGateClaimV1[] = [];
  for (let index = 0; index < rawClaims.length; index += 1) {
    if (!hasOwn(rawClaims, index))
      throw new Error('Evidence Gate claim must be an object.');
    const rawClaim = rawClaims[index];
    if (!isPlainRecord(rawClaim))
      throw new Error('Evidence Gate claim must be an object.');

    const id = ownProperty(rawClaim, 'id');
    if (typeof id !== 'string' || !id || ids.has(id))
      throw new Error(
        `Evidence Gate claim id must be unique and non-empty: ${String(id)}.`
      );
    ids.add(id);

    const text = ownProperty(rawClaim, 'text');
    if (typeof text !== 'string' || !text)
      throw new Error(`Evidence Gate claim ${id} text must be non-empty.`);
    if (utf8Encoder.encode(text).length > limits.maxClaimTextBytes)
      throw new Error(`Evidence Gate claim ${id} exceeds the text limit.`);

    const modality = ownProperty(rawClaim, 'modality');
    if (typeof modality !== 'string' || !VALID_MODALITIES.has(modality))
      throw new Error(`Evidence Gate claim ${id} has an unsupported modality.`);

    const rawEvidence = ownProperty(rawClaim, 'evidence');
    if (
      !Array.isArray(rawEvidence) ||
      rawEvidence.length > limits.maxEvidencePerClaim
    )
      throw new Error(`Evidence Gate claim ${id} exceeds the evidence limit.`);

    const evidence: EvidenceGateEvidenceReferenceV1[] = [];
    for (let refIndex = 0; refIndex < rawEvidence.length; refIndex += 1) {
      if (!hasOwn(rawEvidence, refIndex))
        throw new Error('Evidence Gate evidence reference must be an object.');
      evidence.push(snapshotReference(rawEvidence[refIndex], objectById));
    }

    claims.push({
      id,
      text,
      modality: modality as EvidenceGateClaimModalityV1,
      evidence,
    });
  }

  return claims;
}

function snapshotReference(
  rawReference: unknown,
  objectById: Map<string, KnowledgeObjectV1>
): EvidenceGateEvidenceReferenceV1 {
  if (!isPlainRecord(rawReference))
    throw new Error('Evidence Gate evidence objectId must be non-empty.');

  const objectId = ownProperty(rawReference, 'objectId');
  if (typeof objectId !== 'string' || !objectId)
    throw new Error('Evidence Gate evidence objectId must be non-empty.');

  const relation = ownProperty(rawReference, 'relation');
  if (typeof relation !== 'string' || !VALID_RELATIONS.has(relation))
    throw new Error(
      `Unsupported Evidence Gate evidence relation: ${String(relation)}.`
    );

  const object = objectById.get(objectId);
  if (!object)
    throw new Error(
      `Evidence Gate evidence references unknown object ${objectId}.`
    );

  const digest = ownProperty(rawReference, 'sourceDigest');
  if (typeof digest !== 'string' || digest !== sourceDigest(object))
    throw new Error(
      `Evidence Gate source digest mismatch for object ${objectId}.`
    );

  const start = ownProperty(rawReference, 'start');
  const end = ownProperty(rawReference, 'end');
  validateSpan(object.bytes, start, end);

  return {
    objectId,
    sourceDigest: digest,
    start: start as number,
    end: end as number,
    relation: relation as EvidenceGateEvidenceRelationV1,
  };
}

function snapshotResultObject(result: unknown): Record<string, unknown> {
  if (!isPlainRecord(result) || !hasOwn(result, 'version'))
    throw new Error('Unsupported Evidence Gate result version.');
  const version = result.version;
  if (version !== 'evidence-gate-v1')
    throw new Error('Unsupported Evidence Gate result version.');
  const snapped = snapshotPlainJsonValue(result, new Set(), 0) as Record<
    string,
    unknown
  >;
  snapped.version = version;
  return snapped;
}

function snapshotPlainJsonValue(
  value: unknown,
  seen: Set<object>,
  depth: number
): unknown {
  if (depth > MAX_SNAPSHOT_DEPTH)
    throw new Error('Evidence Gate input exceeds maximum nesting depth.');
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  )
    return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0))
      throw new Error('Evidence Gate input contains an invalid number.');
    return value;
  }
  if (typeof value !== 'object')
    throw new Error('Evidence Gate input contains an unsupported value.');
  if (seen.has(value))
    throw new Error('Evidence Gate input contains a circular reference.');

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: unknown[] = new Array(value.length);
      for (let index = 0; index < value.length; index += 1) {
        if (!hasOwn(value, index))
          throw new Error('Evidence Gate input contains a sparse array.');
        out[index] = snapshotPlainJsonValue(value[index], seen, depth + 1);
      }
      return out;
    }
    if (!isPlainRecord(value))
      throw new Error('Evidence Gate input contains a non-plain object.');
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const child = snapshotPlainJsonValue(value[key], seen, depth + 1);
      if (child !== undefined) {
        Object.defineProperty(out, key, {
          value: child,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function resolveImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  if (
    isPlainRecord(input) &&
    hasOwn(input, 'bytes') &&
    hasOwn(input, 'objects')
  ) {
    const rawBytes = input.bytes;
    const copied = copyBytesLike(rawBytes, 'Evidence Gate image');
    return mountKnowledgeImageV5(copied);
  }
  const copied = copyBytesLike(input, 'Evidence Gate image');
  return mountKnowledgeImageV5(copied);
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
  if (!sharedArrayBufferByteLengthGetter || !value || typeof value !== 'object')
    return false;
  if (
    typeof SharedArrayBuffer !== 'undefined' &&
    value instanceof SharedArrayBuffer
  )
    return true;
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

function assertAttachedArrayBuffer(buf: ArrayBuffer, label: string): void {
  try {
    arrayBufferSlice.call(buf, 0, 0);
  } catch {
    throw new Error(`${label} buffer is detached.`);
  }
}

function copyUint8Bytes(input: unknown, label: string): Uint8Array {
  if (!isUint8Array(input)) throw new Error(`${label} must be a Uint8Array.`);
  const buffer = typedArrayBufferGetter?.call(input);
  const byteOffset = typedArrayByteOffsetGetter?.call(input);
  const byteLength = typedArrayByteLengthGetter?.call(input);
  if (
    typeof byteOffset !== 'number' ||
    typeof byteLength !== 'number' ||
    (!isArrayBuffer(buffer) && !isSharedArrayBuffer(buffer))
  )
    throw new Error(`${label} must be a Uint8Array.`);
  if (isArrayBuffer(buffer)) assertAttachedArrayBuffer(buffer, label);
  return Uint8Array.from(new Uint8Array(buffer, byteOffset, byteLength));
}

function copyBytesLike(input: unknown, label: string): Uint8Array {
  if (isUint8Array(input)) return copyUint8Bytes(input, label);
  if (isArrayBuffer(input)) {
    assertAttachedArrayBuffer(input, label);
    return Uint8Array.from(new Uint8Array(input));
  }
  if (isSharedArrayBuffer(input)) {
    return Uint8Array.from(new Uint8Array(input));
  }
  throw new Error(
    `${label} must be a KnowledgeImageV5, Uint8Array, or ArrayBuffer.`
  );
}

function isExoticBuiltIn(value: object): boolean {
  if (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof Error ||
    value instanceof Promise ||
    value instanceof WeakMap ||
    value instanceof WeakSet ||
    ArrayBuffer.isView(value) ||
    isArrayBuffer(value) ||
    isSharedArrayBuffer(value)
  )
    return true;

  // Reject cross-realm or prototype-stripped built-ins and `arguments` objects.
  try {
    dateGetTime.call(value);
    return true;
  } catch {
    // not a Date
  }
  try {
    regExpExec.call(value, '');
    return true;
  } catch {
    // not a RegExp
  }
  try {
    if (mapSizeGetter && typeof mapSizeGetter.call(value) === 'number')
      return true;
  } catch {
    // not a Map
  }
  try {
    if (setSizeGetter && typeof setSizeGetter.call(value) === 'number')
      return true;
  } catch {
    // not a Set
  }
  try {
    numberValueOf.call(value);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    stringValueOf.call(value);
    return true;
  } catch {
    // not a boxed String
  }
  try {
    booleanValueOf.call(value);
    return true;
  } catch {
    // not a boxed Boolean
  }
  if (hasOwn(value, Symbol.toStringTag)) return true;
  const tag = objectToString.call(value);
  return tag !== '[object Object]';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  return !isExoticBuiltIn(value);
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return hasOwnProperty.call(value, key);
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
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
    if (!hasOwn(input, key)) continue;
    const value = input[key];
    if (value === undefined) continue;
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value <= 0 ||
      Object.is(value, -0)
    )
      throw new Error(
        `Evidence Gate limit ${key} must be a positive safe integer.`
      );
    limits[key] = value;
  }
  return limits;
}

function decodeSpanBytes(
  bytes: Uint8Array,
  start: number,
  end: number
): string {
  validateSpan(bytes, start, end);
  try {
    return utf8Decoder.decode(bytes.subarray(start, end));
  } catch {
    throw new Error('Evidence Gate span bytes must be valid UTF-8.');
  }
}

function validateSpan(bytes: Uint8Array, start: unknown, end: unknown): void {
  if (
    typeof start !== 'number' ||
    typeof end !== 'number' ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    Object.is(start, -0) ||
    Object.is(end, -0) ||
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
  const rules = Array.isArray(policy.rules) ? policy.rules : [];
  const matching = rules.filter((rule) => {
    if (!isPlainRecord(rule)) return false;
    const action = ownProperty(rule, 'action');
    const rulePrincipal = ownProperty(rule, 'principal');
    const ruleKind = ownProperty(rule, 'kind');
    return (
      action === 'read' &&
      (rulePrincipal === undefined || rulePrincipal === principal) &&
      (ruleKind === undefined ||
        (typeof ruleKind === 'string' &&
          ruleKind.toLowerCase() === object.kind))
    );
  });
  if (matching.some((rule) => ownProperty(rule, 'effect') === 'deny'))
    return false;
  if (matching.some((rule) => ownProperty(rule, 'effect') === 'allow'))
    return true;
  return (
    ownProperty(policy as unknown as Record<string, unknown>, 'default') ===
    'allow'
  );
}

function applicable(
  object: KnowledgeObjectV1,
  policy: EvidenceGatePolicyV1
): boolean {
  const meta = isPlainRecord(object.meta) ? object.meta : {};
  if (policy.asOf) {
    const asOf = Date.parse(policy.asOf);
    if (!Number.isFinite(asOf)) return false;
    if (hasOwn(meta, 'validFrom')) {
      const validFromRaw = meta.validFrom;
      if (validFromRaw !== undefined) {
        if (!isValidIsoDateOrDateTime(validFromRaw)) return false;
        const validFrom = Date.parse(validFromRaw);
        if (!Number.isFinite(validFrom) || validFrom > asOf) return false;
      }
    }
    if (hasOwn(meta, 'validUntil')) {
      const validUntilRaw = meta.validUntil;
      if (validUntilRaw !== undefined) {
        if (!isValidIsoDateOrDateTime(validUntilRaw)) return false;
        const validUntil = Date.parse(validUntilRaw);
        if (!Number.isFinite(validUntil) || validUntil < asOf) return false;
      }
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
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](\d{2}):(\d{2})))?$/u.exec(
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
    if (match[7] !== undefined) {
      const tzHour = Number(match[7]);
      const tzMin = Number(match[8]);
      if (tzHour > 23 || tzMin > 59) return false;
    }
  }
  return Number.isFinite(Date.parse(value));
}
