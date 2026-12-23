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

const ALLOWED_LIMIT_KEYS = new Set<keyof EvidenceGateLimitsV1>([
  'maxClaims',
  'maxEvidencePerClaim',
  'maxClaimTextBytes',
]);

const SUPPORTED_MODALITIES = new Set<EvidenceGateClaimModalityV1>([
  'fact',
  'instruction',
  'condition',
  'calculation',
]);

const SUPPORTED_RELATIONS = new Set<EvidenceGateEvidenceRelationV1>([
  'supports',
  'contradicts',
  'qualifies',
]);

const ISO_DATE_OR_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(?:Z|([+-])(\d{2}):(\d{2})))?$/;

const NS_PER_SECOND = 1_000_000_000n;
const NS_PER_MINUTE = 60n * NS_PER_SECOND;
const NS_PER_HOUR = 60n * NS_PER_MINUTE;
const NS_PER_DAY = 24n * NS_PER_HOUR;

const TYPED_ARRAY_PROTOTYPE = Object.getPrototypeOf(Uint8Array.prototype);
const GET_TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTOTYPE,
  'buffer'
)?.get as ((this: ArrayBufferView) => ArrayBufferLike) | undefined;
const GET_TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTOTYPE,
  'byteOffset'
)?.get as ((this: ArrayBufferView) => number) | undefined;
const GET_TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTOTYPE,
  'byteLength'
)?.get as ((this: ArrayBufferView) => number) | undefined;
const GET_ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get as ((this: ArrayBuffer) => number) | undefined;
const GET_SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? (Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get as ((this: SharedArrayBuffer) => number) | undefined)
    : undefined;

const UTF8_ENCODER = new TextEncoder();

// Preserve in-band U+FEFF bytes while failing closed on split or invalid UTF-8 spans.
const UTF8_SPAN_DECODER = new TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});

type NormalizedPolicy = {
  knowledge: KnowledgePolicyV1;
  asOf?: string;
  asOfNs: bigint | null;
  minAuthority?: number;
  onConflict: EvidenceGateConflictPolicyV1;
  requireEvidenceFor: EvidenceGateClaimModalityV1[];
};

type EvaluationContext = {
  result: EvidenceGateResultV1;
  image: KnowledgeImageV5;
  objectById: Map<string, KnowledgeObjectV1>;
  claims: EvidenceGateClaimV1[];
};

export function evaluateEvidenceGateV1(
  request: EvidenceGateRequestV1
): EvidenceGateResultV1 {
  return evaluateWithContext(request).result;
}

export function verifyEvidenceGateV1(
  result: EvidenceGateResultV1,
  request: EvidenceGateRequestV1
): void {
  assertSupportedResultVersion(result);
  const { result: expected } = evaluateWithContext(request);
  verifyResultAgainstExpected(result, expected);
}

export function explainEvidenceGateV1(
  result: EvidenceGateResultV1,
  request: EvidenceGateRequestV1
): EvidenceGateExplanationV1 {
  assertSupportedResultVersion(result);
  const { result: expected, objectById, claims } = evaluateWithContext(request);
  verifyResultAgainstExpected(result, expected);
  return {
    overall: expected.overall,
    claims: claims.map((claim, index) => {
      const claimResult = expected.claims[index];
      const acceptedEvidence = new Set(claimResult.evidence);
      return {
        id: claim.id,
        decision: claimResult.decision,
        reasons: [...claimResult.reasons],
        evidence: claim.evidence
          .filter((reference) => acceptedEvidence.has(evidenceKey(reference)))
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
      };
    }),
  };
}

export function evidenceSourceDigestV1(
  image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  objectId: string
): string {
  if (typeof objectId !== 'string' || !objectId)
    throw new Error('Evidence Gate objectId must be a non-empty string.');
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
  if (!object || typeof object !== 'object')
    throw new Error('Evidence Gate object must have Uint8Array bytes.');
  const record = object as unknown as Record<string, unknown>;
  let bytes: unknown;
  try {
    if (ARRAY_IS_ARRAY(object) || !hasOwn(record, 'bytes'))
      throw new Error('Evidence Gate object must have Uint8Array bytes.');
    bytes = record.bytes;
  } catch {
    throw new Error('Evidence Gate object must have Uint8Array bytes.');
  }
  validateSpan(bytes, start, end);
  const slice = copyUint8ArraySlice(bytes as Uint8Array, start, end);
  try {
    return UTF8_SPAN_DECODER.decode(slice);
  } catch {
    throw new Error('Evidence Gate span is not valid UTF-8.');
  }
}

function evaluateWithContext(
  request: EvidenceGateRequestV1
): EvaluationContext {
  if (!request || typeof request !== 'object')
    throw new Error('Evidence Gate request must be an object.');
  try {
    if (ARRAY_IS_ARRAY(request))
      throw new Error('Evidence Gate request must be an object.');
  } catch {
    throw new Error('Evidence Gate request must be an object.');
  }
  const requestRecord = request as unknown as Record<string, unknown>;
  const image = resolveImage(request.image);
  const rawLimits = hasOwn(requestRecord, 'limits')
    ? (requestRecord.limits as Partial<EvidenceGateLimitsV1> | undefined)
    : undefined;
  const limits = normalizeLimits(rawLimits);
  const objectById = new Map(
    image.objects.map((object) => [object.id, object])
  );
  const { principal, policy, claims } = normalizeAndValidateRequest(
    request,
    objectById,
    limits
  );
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
  return {
    result: { ...body, certificateRoot, replayHash },
    image,
    objectById,
    claims,
  };
}

function assertSupportedResultVersion(result: EvidenceGateResultV1): void {
  if (!result || typeof result !== 'object')
    throw new Error('Unsupported Evidence Gate result version.');
  let versionDesc: PropertyDescriptor | undefined;
  try {
    if (ARRAY_IS_ARRAY(result))
      throw new Error('Unsupported Evidence Gate result version.');
    versionDesc = Object.getOwnPropertyDescriptor(result, 'version');
  } catch {
    throw new Error('Unsupported Evidence Gate result version.');
  }
  if (!versionDesc)
    throw new Error('Unsupported Evidence Gate result version.');
  if ('value' in versionDesc && versionDesc.value !== 'evidence-gate-v1')
    throw new Error('Unsupported Evidence Gate result version.');
}

function verifyResultAgainstExpected(
  result: EvidenceGateResultV1,
  expected: EvidenceGateResultV1
): void {
  let matches = false;
  try {
    matches = matchesExpectedResult(result, expected);
  } catch {
    throw new Error('Evidence Gate certificate or replay hash mismatch.');
  }
  if (!matches)
    throw new Error('Evidence Gate certificate or replay hash mismatch.');
  let actualBytes: Uint8Array;
  try {
    actualBytes = canonicalCbor(result as unknown as CborValue);
  } catch {
    throw new Error('Evidence Gate certificate or replay hash mismatch.');
  }
  if (!bytesEqual(actualBytes, canonicalCbor(expected as unknown as CborValue)))
    throw new Error('Evidence Gate certificate or replay hash mismatch.');
}

function matchesExpectedResult(actual: unknown, expected: unknown): boolean {
  if (expected === null || typeof expected !== 'object')
    return Object.is(actual, expected);
  if (Array.isArray(expected)) {
    if (
      !Array.isArray(actual) ||
      Object.getPrototypeOf(actual) !== Array.prototype ||
      actual.length !== expected.length ||
      Reflect.ownKeys(actual).length !== expected.length + 1
    )
      return false;
    for (let i = 0; i < expected.length; i += 1) {
      const desc = Object.getOwnPropertyDescriptor(actual, String(i));
      if (!desc || desc.enumerable !== true || !('value' in desc)) return false;
      if (!matchesExpectedResult(desc.value, expected[i])) return false;
    }
    return true;
  }
  if (!isPlainObject(actual)) return false;
  const expectedRecord = expected as Record<string, unknown>;
  const expectedKeys = Object.keys(expectedRecord);
  if (Reflect.ownKeys(actual).length !== expectedKeys.length) return false;
  for (const key of expectedKeys) {
    const desc = Object.getOwnPropertyDescriptor(actual, key);
    if (!desc || desc.enumerable !== true || !('value' in desc)) return false;
    if (!matchesExpectedResult(desc.value, expectedRecord[key])) return false;
  }
  return true;
}

function resolveImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  const payload = isImage(input)
    ? (input as unknown as Record<string, unknown>).bytes
    : input;
  const snapshot = snapshotBinaryImagePayload(payload);
  if (snapshot === null)
    throw new Error(
      'Evidence Gate image must be a KnowledgeImageV5, Uint8Array, or ArrayBufferLike.'
    );
  return mountKnowledgeImageV5(snapshot);
}

function getUint8ArrayByteLength(value: unknown): number | null {
  if (!(value instanceof Uint8Array) || !GET_TYPED_ARRAY_BYTE_LENGTH)
    return null;
  try {
    return GET_TYPED_ARRAY_BYTE_LENGTH.call(value);
  } catch {
    return null;
  }
}

function copyUint8ArraySlice(
  bytes: Uint8Array,
  start: number,
  end: number
): Uint8Array {
  const length = end - start;
  if (length <= 0) return new Uint8Array(0);
  const buffer = GET_TYPED_ARRAY_BUFFER!.call(bytes);
  const byteOffset = GET_TYPED_ARRAY_BYTE_OFFSET!.call(bytes);
  const view = new Uint8Array(buffer, byteOffset + start, length);
  const copy = new Uint8Array(length);
  copy.set(view);
  return copy;
}

function snapshotBinaryImagePayload(value: unknown): Uint8Array | null {
  const u8Length = getUint8ArrayByteLength(value);
  if (u8Length !== null)
    return copyUint8ArraySlice(value as Uint8Array, 0, u8Length);
  if (value instanceof ArrayBuffer && GET_ARRAY_BUFFER_BYTE_LENGTH) {
    let byteLength: number;
    try {
      byteLength = GET_ARRAY_BUFFER_BYTE_LENGTH.call(value);
    } catch {
      return null;
    }
    if (byteLength === 0) return new Uint8Array(0);
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(value));
    return copy;
  }
  if (
    typeof SharedArrayBuffer === 'function' &&
    value instanceof SharedArrayBuffer &&
    GET_SHARED_ARRAY_BUFFER_BYTE_LENGTH
  ) {
    let byteLength: number;
    try {
      byteLength = GET_SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
    } catch {
      return null;
    }
    if (byteLength === 0) return new Uint8Array(0);
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(value));
    return copy;
  }
  return null;
}

function isImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): input is KnowledgeImageV5 {
  if (
    typeof input !== 'object' ||
    input === null ||
    Array.isArray(input) ||
    input instanceof Uint8Array ||
    ArrayBuffer.isView(input) ||
    input instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer === 'function' &&
      input instanceof SharedArrayBuffer)
  )
    return false;
  const record = input as unknown as Record<string, unknown>;
  return hasOwn(record, 'bytes') && hasOwn(record, 'objects');
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError(v: unknown): boolean }).isError
    : undefined;
const BRAND_PROBE_KEY = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_VALUE_OF, value, []);
    return true;
  } catch {
    // not a Date
  }
  try {
    REFLECT_APPLY(REGEXP_EXEC, value, ['']);
    return true;
  } catch {
    // not a RegExp
  }
  if (MAP_SIZE_GETTER) {
    try {
      REFLECT_APPLY(MAP_SIZE_GETTER, value, []);
      return true;
    } catch {
      // not a Map
    }
  }
  if (SET_SIZE_GETTER) {
    try {
      REFLECT_APPLY(SET_SIZE_GETTER, value, []);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [BRAND_PROBE_KEY]);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [BRAND_PROBE_KEY]);
    return true;
  } catch {
    // not a WeakSet
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(DATA_VIEW_BYTE_LENGTH, value, []);
      return true;
    } catch {
      // not a DataView
    }
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [BRAND_PROBE_KEY]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  try {
    REFLECT_APPLY(BOOLEAN_VALUE_OF, value, []);
    return true;
  } catch {
    // not a boxed Boolean
  }
  try {
    REFLECT_APPLY(NUMBER_VALUE_OF, value, []);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    REFLECT_APPLY(STRING_VALUE_OF, value, []);
    return true;
  } catch {
    // not a boxed String
  }
  try {
    REFLECT_APPLY(BIGINT_VALUE_OF, value, []);
    return true;
  } catch {
    // not a boxed BigInt
  }
  try {
    REFLECT_APPLY(SYMBOL_VALUE_OF, value, []);
    return true;
  } catch {
    // not a boxed Symbol
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (proto !== null && REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag]))
      return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]')
      return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return HAS_OWN.call(record, key);
}

function formatDiagnosticValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'symbol') return value.toString();
  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  )
    return String(value);
  try {
    return REFLECT_APPLY(OBJ_TO_STRING, value, []);
  } catch {
    return '[object RevokedProxy]';
  }
}

function normalizeLimits(
  input: Partial<EvidenceGateLimitsV1> | undefined
): EvidenceGateLimitsV1 {
  if (input === undefined) return { ...DEFAULT_EVIDENCE_GATE_LIMITS_V1 };
  if (!input || typeof input !== 'object')
    throw new Error('Evidence Gate limits must be an object.');
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(input);
  } catch {
    throw new Error('Evidence Gate limits must be a plain object.');
  }
  if (isArr) throw new Error('Evidence Gate limits must be an object.');
  let isPlain = false;
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(input);
    isPlain =
      !ArrayBuffer.isView(input) &&
      !REFLECT_APPLY(HAS_OWN, input, [Symbol.toStringTag]) &&
      (proto === null ||
        !REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) &&
      REFLECT_APPLY(OBJ_TO_STRING, input, []) === '[object Object]' &&
      !hasBuiltinBrand(input);
  } catch {
    isPlain = false;
  }
  if (!isPlain)
    throw new Error('Evidence Gate limits must be a plain object.');
  const limits: EvidenceGateLimitsV1 = { ...DEFAULT_EVIDENCE_GATE_LIMITS_V1 };
  for (const key of Reflect.ownKeys(input)) {
    if (
      typeof key !== 'string' ||
      !ALLOWED_LIMIT_KEYS.has(key as keyof EvidenceGateLimitsV1)
    )
      throw new Error(
        `Unknown Evidence Gate limit: ${formatDiagnosticValue(key)}.`
      );
    const value = (input as Record<string, unknown>)[key];
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0)
      throw new Error(
        `Evidence Gate limit ${key} must be a positive safe integer.`
      );
    limits[key as keyof EvidenceGateLimitsV1] = value;
  }
  return limits;
}

function normalizeKnowledgePolicy(input: unknown): KnowledgePolicyV1 {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Evidence Gate knowledge policy must be an object.');
  const record = input as Record<string, unknown>;
  const version = record.version;
  const defaultEffect = record.default;
  const rawRules = hasOwn(record, 'rules') ? record.rules : undefined;
  const normalizedRules: NonNullable<KnowledgePolicyV1['rules']> = [];
  if (rawRules !== undefined) {
    if (!Array.isArray(rawRules))
      throw new Error('Evidence Gate knowledge policy rules must be an array.');
    const rulesRecord = rawRules as unknown as Record<string, unknown>;
    for (let i = 0; i < rawRules.length; i += 1) {
      if (!hasOwn(rulesRecord, String(i)))
        throw new Error(
          'Evidence Gate knowledge policy rules must not contain sparse entries.'
        );
      const rule = rawRules[i];
      if (!rule || typeof rule !== 'object' || Array.isArray(rule))
        throw new Error(
          'Evidence Gate knowledge policy rule must be an object.'
        );
      const ruleRecord = rule as Record<string, unknown>;
      const effect = ruleRecord.effect;
      const action = ruleRecord.action;
      const principal = hasOwn(ruleRecord, 'principal')
        ? ruleRecord.principal
        : undefined;
      const kind = hasOwn(ruleRecord, 'kind') ? ruleRecord.kind : undefined;
      normalizedRules.push({
        effect: effect as 'allow' | 'deny',
        action: action as 'query' | 'read',
        principal: principal as string | undefined,
        kind: kind as string | undefined,
      });
    }
  }
  return {
    version: version as 1,
    default: defaultEffect as 'allow' | 'deny',
    rules: normalizedRules,
  };
}

function normalizeAndValidateRequest(
  request: EvidenceGateRequestV1,
  objectById: Map<string, KnowledgeObjectV1>,
  limits: EvidenceGateLimitsV1
): {
  principal: string;
  policy: NormalizedPolicy;
  claims: EvidenceGateClaimV1[];
} {
  const principal = request.principal;
  if (typeof principal !== 'string' || !principal.trim())
    throw new Error('Evidence Gate principal must be non-empty.');
  const rawPolicy = request.policy;
  if (!rawPolicy || typeof rawPolicy !== 'object' || Array.isArray(rawPolicy))
    throw new Error('Evidence Gate policy must be an object.');
  const policyRecord = rawPolicy as unknown as Record<string, unknown>;
  const knowledge = normalizeKnowledgePolicy(rawPolicy.knowledge);
  const rawClaims = request.claims;
  if (
    !Array.isArray(rawClaims) ||
    rawClaims.length === 0 ||
    rawClaims.length > limits.maxClaims
  )
    throw new Error(
      `Evidence Gate claims must contain between 1 and ${limits.maxClaims} entries.`
    );
  const onConflict = rawPolicy.onConflict;
  if (onConflict !== 'contested' && onConflict !== 'abstain')
    throw new Error('Evidence Gate onConflict must be contested or abstain.');
  const rawRequireEvidenceFor = rawPolicy.requireEvidenceFor;
  if (!Array.isArray(rawRequireEvidenceFor))
    throw new Error(
      'Evidence Gate requireEvidenceFor contains an unsupported modality.'
    );
  const requireEvidenceFor: EvidenceGateClaimModalityV1[] = [];
  const seenModalities = new Set<EvidenceGateClaimModalityV1>();
  const requireRecord = rawRequireEvidenceFor as unknown as Record<
    string,
    unknown
  >;
  for (let i = 0; i < rawRequireEvidenceFor.length; i += 1) {
    if (!hasOwn(requireRecord, String(i)))
      throw new Error(
        'Evidence Gate requireEvidenceFor contains an unsupported or duplicate modality.'
      );
    const modality = rawRequireEvidenceFor[i];
    if (
      typeof modality !== 'string' ||
      !SUPPORTED_MODALITIES.has(modality as EvidenceGateClaimModalityV1) ||
      seenModalities.has(modality as EvidenceGateClaimModalityV1)
    )
      throw new Error(
        'Evidence Gate requireEvidenceFor contains an unsupported or duplicate modality.'
      );
    seenModalities.add(modality as EvidenceGateClaimModalityV1);
    requireEvidenceFor.push(modality as EvidenceGateClaimModalityV1);
  }
  const rawAsOf = hasOwn(policyRecord, 'asOf') ? policyRecord.asOf : undefined;
  let asOf: string | undefined;
  let asOfNs: bigint | null = null;
  if (rawAsOf !== undefined) {
    const parsedAsOf = parseStrictIsoTimestamp(rawAsOf);
    if (parsedAsOf === null)
      throw new Error('Evidence Gate asOf must be an ISO date or date-time.');
    asOf = rawAsOf as string;
    asOfNs = parsedAsOf;
  }
  const rawMinAuthority = hasOwn(policyRecord, 'minAuthority')
    ? policyRecord.minAuthority
    : undefined;
  let minAuthority: number | undefined;
  if (rawMinAuthority !== undefined) {
    if (
      typeof rawMinAuthority !== 'number' ||
      !Number.isSafeInteger(rawMinAuthority) ||
      rawMinAuthority < 0 ||
      Object.is(rawMinAuthority, -0)
    )
      throw new Error(
        'Evidence Gate minAuthority must be a non-negative safe integer.'
      );
    minAuthority = rawMinAuthority;
  }

  const ids = new Set<string>();
  const claims: EvidenceGateClaimV1[] = [];
  const claimsRecord = rawClaims as unknown as Record<string, unknown>;
  for (let i = 0; i < rawClaims.length; i += 1) {
    if (!hasOwn(claimsRecord, String(i)))
      throw new Error('Evidence Gate claim must be an object.');
    const claim = rawClaims[i];
    if (!claim || typeof claim !== 'object' || Array.isArray(claim))
      throw new Error('Evidence Gate claim must be an object.');
    const claimRecord = claim as unknown as Record<string, unknown>;
    const claimId = claimRecord.id;
    const claimText = claimRecord.text;
    const claimModality = claimRecord.modality;
    const rawEvidence = claimRecord.evidence;
    if (typeof claimId !== 'string' || !claimId || ids.has(claimId))
      throw new Error(
        `Evidence Gate claim id must be unique and non-empty: ${formatDiagnosticValue(claimId)}.`
      );
    ids.add(claimId);
    if (typeof claimText !== 'string' || !claimText)
      throw new Error(`Evidence Gate claim ${claimId} text must be non-empty.`);
    if (UTF8_ENCODER.encode(claimText).length > limits.maxClaimTextBytes)
      throw new Error(`Evidence Gate claim ${claimId} exceeds the text limit.`);
    if (
      typeof claimModality !== 'string' ||
      !SUPPORTED_MODALITIES.has(claimModality as EvidenceGateClaimModalityV1)
    )
      throw new Error(
        `Evidence Gate claim ${claimId} has an unsupported modality.`
      );
    if (
      !Array.isArray(rawEvidence) ||
      rawEvidence.length > limits.maxEvidencePerClaim
    )
      throw new Error(
        `Evidence Gate claim ${claimId} exceeds the evidence limit.`
      );
    const evidence: EvidenceGateEvidenceReferenceV1[] = [];
    const evidenceRecord = rawEvidence as unknown as Record<string, unknown>;
    for (let j = 0; j < rawEvidence.length; j += 1) {
      if (!hasOwn(evidenceRecord, String(j)))
        throw new Error('Evidence Gate evidence reference must be an object.');
      evidence.push(validateReference(rawEvidence[j], objectById));
    }
    claims.push({
      id: claimId,
      text: claimText,
      modality: claimModality as EvidenceGateClaimModalityV1,
      evidence,
    });
  }

  return {
    principal,
    policy: {
      knowledge,
      asOf,
      asOfNs,
      minAuthority,
      onConflict,
      requireEvidenceFor,
    },
    claims,
  };
}

function validateReference(
  reference: unknown,
  objectById: Map<string, KnowledgeObjectV1>
): EvidenceGateEvidenceReferenceV1 {
  if (!reference || typeof reference !== 'object' || Array.isArray(reference))
    throw new Error('Evidence Gate evidence reference must be an object.');
  const record = reference as Record<string, unknown>;
  const objectId = record.objectId;
  const refSourceDigest = record.sourceDigest;
  const start = record.start;
  const end = record.end;
  const relation = record.relation;
  if (typeof objectId !== 'string' || !objectId)
    throw new Error('Evidence Gate evidence objectId must be non-empty.');
  if (
    typeof relation !== 'string' ||
    !SUPPORTED_RELATIONS.has(relation as EvidenceGateEvidenceRelationV1)
  )
    throw new Error(
      `Unsupported Evidence Gate evidence relation: ${formatDiagnosticValue(relation)}.`
    );
  const object = objectById.get(objectId);
  if (!object)
    throw new Error(
      `Evidence Gate evidence references unknown object ${objectId}.`
    );
  if (refSourceDigest !== sourceDigest(object))
    throw new Error(
      `Evidence Gate source digest mismatch for object ${objectId}.`
    );
  validateSpan(object.bytes, start as number, end as number);
  return {
    objectId,
    sourceDigest: refSourceDigest as string,
    start: (start as number) === 0 ? 0 : (start as number),
    end: end as number,
    relation: relation as EvidenceGateEvidenceRelationV1,
  };
}

function validateSpan(bytes: unknown, start: number, end: number): void {
  const byteLength = getUint8ArrayByteLength(bytes);
  if (byteLength === null)
    throw new Error('Evidence Gate object must have Uint8Array bytes.');
  if (
    typeof start !== 'number' ||
    typeof end !== 'number' ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end <= start ||
    end > byteLength
  )
    throw new Error(
      `Evidence Gate span must be non-empty and within 0..${byteLength}.`
    );
}

function evaluateClaim(
  claim: EvidenceGateClaimV1,
  objectById: Map<string, KnowledgeObjectV1>,
  policy: NormalizedPolicy,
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
  const matching = (policy.rules ?? []).filter(
    (rule) =>
      rule.action === 'read' &&
      (rule.principal === undefined || rule.principal === principal) &&
      (rule.kind === undefined || rule.kind.toLowerCase() === object.kind)
  );
  if (matching.some((rule) => rule.effect === 'deny')) return false;
  if (matching.some((rule) => rule.effect === 'allow')) return true;
  return policy.default === 'allow';
}

function applicable(
  object: KnowledgeObjectV1,
  policy: NormalizedPolicy
): boolean {
  const meta =
    object.meta &&
    typeof object.meta === 'object' &&
    !Array.isArray(object.meta)
      ? (object.meta as Record<string, unknown>)
      : {};
  if (policy.asOfNs !== null) {
    if (hasOwn(meta, 'validFrom') && meta.validFrom !== undefined) {
      const validFrom = parseStrictIsoTimestamp(meta.validFrom);
      if (validFrom === null || validFrom > policy.asOfNs) return false;
    }
    if (hasOwn(meta, 'validUntil') && meta.validUntil !== undefined) {
      const validUntil = parseStrictIsoTimestamp(meta.validUntil);
      if (validUntil === null || validUntil < policy.asOfNs) return false;
    }
  }
  if (policy.minAuthority !== undefined) {
    if (!hasOwn(meta, 'authority')) return false;
    const authority = meta.authority;
    if (typeof authority === 'bigint') {
      if (authority < BigInt(policy.minAuthority)) return false;
    } else if (typeof authority === 'number') {
      if (!Number.isFinite(authority) || authority < policy.minAuthority)
        return false;
    } else {
      return false;
    }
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

function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy =
    Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function parseStrictIsoTimestamp(value: unknown): bigint | null {
  if (typeof value !== 'string') return null;
  const match = ISO_DATE_OR_DATETIME_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month))
    return null;
  let epochNs = BigInt(daysFromCivil(year, month, day)) * NS_PER_DAY;
  if (match[4] !== undefined) {
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = Number(match[6]);
    if (hour > 23 || minute > 59 || second > 59) return null;
    const fractionalNs = match[7] ? BigInt(match[7].padEnd(9, '0')) : 0n;
    epochNs +=
      BigInt(hour) * NS_PER_HOUR +
      BigInt(minute) * NS_PER_MINUTE +
      BigInt(second) * NS_PER_SECOND +
      fractionalNs;
    if (match[8] !== undefined) {
      const offsetHour = Number(match[9]);
      const offsetMinute = Number(match[10]);
      if (offsetHour > 23 || offsetMinute > 59) return null;
      const offsetNs =
        BigInt(offsetHour) * NS_PER_HOUR + BigInt(offsetMinute) * NS_PER_MINUTE;
      epochNs += match[8] === '+' ? -offsetNs : offsetNs;
    }
  }
  return epochNs;
}
