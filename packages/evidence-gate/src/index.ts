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

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const FN_TO_STRING = Function.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;
const BRAND_PROBE_KEY: object = {};
const NOOP = (): void => {};

const TYPED_ARRAY_PROTOTYPE = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const GET_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTOTYPE,
  Symbol.toStringTag
)?.get as ((this: ArrayBufferView) => string | undefined) | undefined;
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
const TYPED_ARRAY_COPY_WITHIN = (
  TYPED_ARRAY_PROTOTYPE as {
    copyWithin?: (target: number, start: number, end?: number) => unknown;
  }
).copyWithin;
const GET_ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get as ((this: ArrayBuffer) => number) | undefined;
const GET_ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get as ((this: ArrayBuffer) => boolean) | undefined;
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

type UtilTypes = {
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isNativeError?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
};

const HOST_UTIL_TYPES: UtilTypes | undefined = (() => {
  try {
    const host = globalThis as {
      process?: { getBuiltinModule?: (id: string) => unknown };
    };
    const mod = host.process?.getBuiltinModule?.('node:util/types') as
      UtilTypes | undefined;
    return mod && typeof mod.isDate === 'function' ? mod : undefined;
  } catch {
    return undefined;
  }
})();

type BrandProbe = [Function | undefined, unknown[]];

const FALLBACK_JS_PROBES: BrandProbe[] = [
  [Date.prototype.valueOf, []],
  [Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get, []],
  [Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get, []],
  [Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get, []],
  [WeakMap.prototype.has, [BRAND_PROBE_KEY]],
  [WeakSet.prototype.has, [BRAND_PROBE_KEY]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [GET_ARRAY_BUFFER_BYTE_LENGTH, []],
  [GET_SHARED_ARRAY_BUFFER_BYTE_LENGTH, []],
  [Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get, []],
  [Boolean.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [String.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF((function* () {})()).return, []],
];

const WELL_KNOWN_SYMBOLS: ReadonlySet<symbol> = (() => {
  const set = new Set<symbol>();
  try {
    for (const key of Object.getOwnPropertyNames(Symbol)) {
      const sym = (Symbol as unknown as Record<string, unknown>)[key];
      if (typeof sym === 'symbol') set.add(sym);
    }
  } catch {
    // ignore
  }
  return set;
})();

const DOM_EXCEPTION_GETTER: (() => unknown) | undefined = (() => {
  try {
    if (typeof DOMException !== 'function' || !DOMException.prototype) {
      return undefined;
    }
    const nullSample = Object.setPrototypeOf(new DOMException(''), null);
    const objSample = Object.setPrototypeOf(
      new DOMException(''),
      Object.prototype
    );
    for (const prop of ['name', 'message', 'code'] as const) {
      const getter = Object.getOwnPropertyDescriptor(
        DOMException.prototype,
        prop
      )?.get;
      if (typeof getter !== 'function') continue;
      let throwsOnPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        throwsOnPlain = true;
      }
      if (!throwsOnPlain) continue;
      try {
        REFLECT_APPLY(getter, nullSample, []);
        REFLECT_APPLY(getter, objSample, []);
        return getter;
      } catch {
        // getter cannot detect prototype-stripped DOMException
      }
    }
  } catch {
    // DOMException unavailable
  }
  return undefined;
})();

function collectVerifiedProtoSymbolGetters(
  ctorName: string,
  makeSample: () => unknown
): BrandProbe[] {
  const out: BrandProbe[] = [];
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return out;
    const proto = (ctor as { prototype?: object }).prototype;
    if (!proto) return out;
    const nullInst = makeSample();
    const objInst = makeSample();
    if (
      !nullInst ||
      typeof nullInst !== 'object' ||
      !objInst ||
      typeof objInst !== 'object'
    ) {
      return out;
    }
    Object.setPrototypeOf(nullInst, null);
    Object.setPrototypeOf(objInst, Object.prototype);
    for (const sym of Object.getOwnPropertySymbols(proto)) {
      if (WELL_KNOWN_SYMBOLS.has(sym)) continue;
      const getter = Object.getOwnPropertyDescriptor(proto, sym)?.get;
      if (typeof getter !== 'function') continue;
      let throwsOnPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        throwsOnPlain = true;
      }
      if (!throwsOnPlain) continue;
      try {
        REFLECT_APPLY(getter, nullInst, []);
        REFLECT_APPLY(getter, objInst, []);
        out.push([getter, []]);
      } catch {
        // getter cannot detect prototype-stripped instance
      }
    }
  } catch {
    // constructor unavailable
  }
  return out;
}

const HOST_INSTANCE_BRAND_SYMBOLS: readonly symbol[] = (() => {
  const syms = new Set<symbol>();
  const factories: Array<() => unknown> = [
    () => (typeof DOMException === 'function' ? new DOMException('') : null),
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () => (typeof Response === 'function' ? new Response() : null),
    () =>
      typeof Request === 'function' ? new Request('http://localhost') : null,
    () => {
      if (typeof MessageChannel !== 'function') return null;
      const ch = new MessageChannel();
      const port = ch.port1;
      ch.port1.close();
      ch.port2.close();
      return port;
    },
  ];
  for (const make of factories) {
    try {
      const sample = make();
      if (sample && typeof sample === 'object') {
        for (const sym of Object.getOwnPropertySymbols(sample)) {
          if (!WELL_KNOWN_SYMBOLS.has(sym)) syms.add(sym);
        }
      }
    } catch {
      // global unavailable in this runtime
    }
  }
  return [...syms];
})();

const EXTRA_HOST_PROBES: BrandProbe[] = [
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [BRAND_PROBE_KEY],
  ],
  [DOM_EXCEPTION_GETTER, []],
  [
    typeof URL === 'function'
      ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
      : undefined,
    [],
  ],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortSignal === 'function'
      ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function'
      ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)).next, []],
  [
    typeof Event === 'function'
      ? Object.getOwnPropertyDescriptor(Event.prototype, 'type')?.get
      : undefined,
    [],
  ],
  [
    typeof ReadableStream === 'function'
      ? Object.getOwnPropertyDescriptor(ReadableStream.prototype, 'locked')?.get
      : undefined,
    [],
  ],
  [
    typeof WritableStream === 'function'
      ? Object.getOwnPropertyDescriptor(WritableStream.prototype, 'locked')?.get
      : undefined,
    [],
  ],
  [
    typeof TransformStream === 'function'
      ? Object.getOwnPropertyDescriptor(TransformStream.prototype, 'readable')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.DateTimeFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.NumberFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.Collator?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.PluralRules?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.RelativeTimeFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.ListFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? (
          Intl as unknown as {
            Segmenter?: { prototype?: { resolvedOptions?: Function } };
          }
        ).Segmenter?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? (
          Intl as unknown as {
            DisplayNames?: { prototype?: { resolvedOptions?: Function } };
          }
        ).DisplayNames?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.Locale === 'function'
      ? Object.getOwnPropertyDescriptor(Intl.Locale.prototype, 'baseName')?.get
      : undefined,
    [],
  ],
  [
    typeof EventTarget === 'function'
      ? EventTarget.prototype.removeEventListener
      : undefined,
    ['__knolo_probe__', NOOP],
  ],
  [typeof Headers === 'function' ? Headers.prototype.has : undefined, ['x']],
  ...collectVerifiedProtoSymbolGetters('Headers', () =>
    typeof Headers === 'function' ? new Headers() : null
  ),
  [typeof FormData === 'function' ? FormData.prototype.has : undefined, ['x']],
  [
    typeof Response === 'function'
      ? Object.getOwnPropertyDescriptor(Response.prototype, 'status')?.get
      : undefined,
    [],
  ],
  [
    typeof Request === 'function'
      ? Object.getOwnPropertyDescriptor(Request.prototype, 'url')?.get
      : undefined,
    [],
  ],
];

const CLEARED_EXTRA_BRANDS = new WeakSet<object>();

type NormalizedPolicy = {
  knowledge: KnowledgePolicyV1;
  asOf?: string;
  asOfNs: bigint | null;
  minAuthority?: number;
  onConflict: EvidenceGateConflictPolicyV1;
  requireEvidenceFor: EvidenceGateClaimModalityV1[];
  requireEvidenceSet: Set<EvidenceGateClaimModalityV1>;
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
  const view = sliceUint8ArrayForDecode(bytes as Uint8Array, start, end);
  try {
    return UTF8_SPAN_DECODER.decode(view);
  } catch {
    throw new Error('Evidence Gate span bytes must be valid UTF-8.');
  }
}

function evaluateWithContext(
  request: EvidenceGateRequestV1
): EvaluationContext {
  if (!request || typeof request !== 'object')
    throw new Error('Evidence Gate request must be an object.');
  if (safeIsArray(request))
    throw new Error('Evidence Gate request must be an object.');
  const requestRecord = request as unknown as Record<string, unknown>;
  const rawImage = readProp(
    requestRecord,
    'image',
    'Evidence Gate image must be a KnowledgeImageV5, Uint8Array, or ArrayBufferLike.'
  );
  const image = resolveImage(
    rawImage as KnowledgeImageV5 | ArrayBufferLike | Uint8Array
  );
  const rawLimits = readOwnOptionalProp(
    requestRecord,
    'limits',
    'Evidence Gate limits must be a plain object.'
  ) as Partial<EvidenceGateLimitsV1> | undefined;
  const limits = normalizeLimits(rawLimits);
  const objectById = new Map(
    image.objects.map((object) => [object.id, object])
  );
  const { principal, policy, claims } = normalizeAndValidateRequest(
    requestRecord,
    objectById,
    limits
  );
  const policyRoot = knowledgePolicyRootV5(policy.knowledge);
  if (policyRoot !== image.commit.policyRoot)
    throw new Error(
      `Evidence Gate policy root mismatch: expected ${image.commit.policyRoot}, got ${policyRoot}.`
    );

  const authorizedCache = new Map<string, boolean>();
  const applicableCache = new Map<string, boolean>();
  const claimResults = claims.map((claim) =>
    evaluateClaim(
      claim,
      objectById,
      policy,
      principal,
      authorizedCache,
      applicableCache
    )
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
  if (ARRAY_IS_ARRAY(expected)) {
    if (
      !ARRAY_IS_ARRAY(actual) ||
      OBJ_GET_PROTOTYPE_OF(actual) !== Array.prototype ||
      !Object.is(actual.length, expected.length) ||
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
  if (!isStrictPlainObject(actual)) return false;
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
  let payload: unknown = input;
  if (isImage(input)) {
    try {
      payload = (input as unknown as Record<string, unknown>).bytes;
    } catch {
      throw new Error(
        'Evidence Gate image must be a KnowledgeImageV5, Uint8Array, or ArrayBufferLike.'
      );
    }
  }
  const snapshot = snapshotBinaryImagePayload(payload);
  if (snapshot === null)
    throw new Error(
      'Evidence Gate image must be a KnowledgeImageV5, Uint8Array, or ArrayBufferLike.'
    );
  return mountKnowledgeImageV5(snapshot);
}

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (GET_ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(GET_ARRAY_BUFFER_DETACHED.call(buffer as ArrayBuffer));
    } catch {
      return false;
    }
  }
  if (!GET_ARRAY_BUFFER_BYTE_LENGTH) return false;
  try {
    GET_ARRAY_BUFFER_BYTE_LENGTH.call(buffer as ArrayBuffer);
  } catch {
    return false;
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function getUint8ArrayByteLength(value: unknown): number | null {
  if (
    !value ||
    typeof value !== 'object' ||
    !GET_TYPED_ARRAY_TAG ||
    !GET_TYPED_ARRAY_BYTE_LENGTH ||
    !GET_TYPED_ARRAY_BUFFER
  )
    return null;
  try {
    if (GET_TYPED_ARRAY_TAG.call(value as ArrayBufferView) !== 'Uint8Array')
      return null;
    if (TYPED_ARRAY_COPY_WITHIN) {
      TYPED_ARRAY_COPY_WITHIN.call(value, 0, 0, 0);
    }
    const buffer = GET_TYPED_ARRAY_BUFFER.call(value as ArrayBufferView);
    if (isDetachedArrayBuffer(buffer)) return null;
    return GET_TYPED_ARRAY_BYTE_LENGTH.call(value as ArrayBufferView);
  } catch {
    return null;
  }
}

function copyUint8ArraySlice(
  bytes: Uint8Array,
  start: number,
  end: number
): Uint8Array | null {
  const length = end - start;
  if (length <= 0) return new Uint8Array(0);
  try {
    const buffer = GET_TYPED_ARRAY_BUFFER!.call(bytes);
    if (isDetachedArrayBuffer(buffer)) return null;
    const byteOffset = GET_TYPED_ARRAY_BYTE_OFFSET!.call(bytes);
    const view = new Uint8Array(buffer, byteOffset + start, length);
    const copy = new Uint8Array(length);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function sliceUint8ArrayForDecode(
  bytes: Uint8Array,
  start: number,
  end: number
): Uint8Array {
  const length = end - start;
  if (length <= 0) return new Uint8Array(0);
  try {
    const buffer = GET_TYPED_ARRAY_BUFFER!.call(bytes);
    if (isDetachedArrayBuffer(buffer))
      throw new Error('Evidence Gate object must have Uint8Array bytes.');
    const byteOffset = GET_TYPED_ARRAY_BYTE_OFFSET!.call(bytes);
    const view = new Uint8Array(buffer, byteOffset + start, length);
    if (buffer instanceof ArrayBuffer) return view;
    const copy = new Uint8Array(length);
    copy.set(view);
    return copy;
  } catch (err) {
    if (
      err instanceof Error &&
      err.message === 'Evidence Gate object must have Uint8Array bytes.'
    )
      throw err;
    throw new Error('Evidence Gate object must have Uint8Array bytes.');
  }
}

function snapshotBinaryImagePayload(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  const u8Length = getUint8ArrayByteLength(value);
  if (u8Length !== null)
    return copyUint8ArraySlice(value as Uint8Array, 0, u8Length);
  if (GET_ARRAY_BUFFER_BYTE_LENGTH) {
    let byteLength: number | null = null;
    try {
      byteLength = GET_ARRAY_BUFFER_BYTE_LENGTH.call(value as ArrayBuffer);
    } catch {
      byteLength = null;
    }
    if (byteLength !== null) {
      if (isDetachedArrayBuffer(value)) return null;
      if (byteLength === 0) return new Uint8Array(0);
      try {
        const copy = new Uint8Array(byteLength);
        copy.set(new Uint8Array(value as ArrayBuffer));
        return copy;
      } catch {
        return null;
      }
    }
  }
  if (GET_SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    let byteLength: number | null = null;
    try {
      byteLength = GET_SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(
        value as SharedArrayBuffer
      );
    } catch {
      byteLength = null;
    }
    if (byteLength !== null) {
      if (byteLength === 0) return new Uint8Array(0);
      try {
        const copy = new Uint8Array(byteLength);
        copy.set(new Uint8Array(value as SharedArrayBuffer));
        return copy;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isAnyArrayBufferLike(value: object): boolean {
  if (GET_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      GET_ARRAY_BUFFER_BYTE_LENGTH.call(value as ArrayBuffer);
      return true;
    } catch {
      // not ArrayBuffer
    }
  }
  if (GET_SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      GET_SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value as SharedArrayBuffer);
      return true;
    } catch {
      // not SharedArrayBuffer
    }
  }
  return false;
}

function isImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): input is KnowledgeImageV5 {
  if (typeof input !== 'object' || input === null) return false;
  try {
    if (
      ARRAY_IS_ARRAY(input) ||
      ArrayBuffer.isView(input) ||
      isAnyArrayBufferLike(input)
    )
      return false;
    const record = input as unknown as Record<string, unknown>;
    return hasOwn(record, 'bytes') && hasOwn(record, 'objects');
  } catch {
    return false;
  }
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function runProbes(value: object, probes: BrandProbe[]): boolean {
  for (let i = 0; i < probes.length; i += 1) {
    const [method, args] = probes[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this built-in
    }
  }
  return false;
}

function runProbesWithoutStack(value: object, probes: BrandProbe[]): boolean {
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  if (
    !limit ||
    HAS_OWN(limit, 'get') ||
    HAS_OWN(limit, 'set') ||
    limit.writable !== true
  ) {
    return runProbes(value, probes);
  }
  const target = Error as { stackTraceLimit?: unknown };
  target.stackTraceLimit = 0;
  try {
    return runProbes(value, probes);
  } finally {
    target.stackTraceLimit = limit.value;
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (value === RegExp.prototype) return true;
    if (value instanceof Error) return true;
    for (let i = 0; i < HOST_INSTANCE_BRAND_SYMBOLS.length; i += 1) {
      if (HAS_OWN(value, HOST_INSTANCE_BRAND_SYMBOLS[i])) return true;
    }
    if (HAS_OWN(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]')
      return true;
  } catch {
    return true;
  }
  if (HOST_UTIL_TYPES) {
    try {
      if (HOST_UTIL_TYPES.isPromise?.(value)) {
        try {
          REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
        } catch {
          // ignore
        }
        return true;
      }
      if (
        HOST_UTIL_TYPES.isNativeError?.(value) ||
        HOST_UTIL_TYPES.isDate?.(value) ||
        HOST_UTIL_TYPES.isRegExp?.(value) ||
        HOST_UTIL_TYPES.isMap?.(value) ||
        HOST_UTIL_TYPES.isSet?.(value) ||
        HOST_UTIL_TYPES.isWeakMap?.(value) ||
        HOST_UTIL_TYPES.isWeakSet?.(value) ||
        HOST_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        HOST_UTIL_TYPES.isArrayBufferView?.(value) ||
        HOST_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        HOST_UTIL_TYPES.isArgumentsObject?.(value) ||
        HOST_UTIL_TYPES.isGeneratorObject?.(value) ||
        HOST_UTIL_TYPES.isMapIterator?.(value) ||
        HOST_UTIL_TYPES.isSetIterator?.(value) ||
        HOST_UTIL_TYPES.isExternal?.(value) ||
        HOST_UTIL_TYPES.isModuleNamespaceObject?.(value)
      )
        return true;
      if (
        Object.getOwnPropertySymbols(value).length > 0 &&
        (HOST_UTIL_TYPES.isKeyObject?.(value) ||
          HOST_UTIL_TYPES.isCryptoKey?.(value))
      )
        return true;
    } catch {
      return true;
    }
    const isProxy = HOST_UTIL_TYPES.isProxy?.(value) === true;
    if (!isProxy && WEAK_SET_HAS.call(CLEARED_EXTRA_BRANDS, value))
      return false;
    if (runProbesWithoutStack(value, EXTRA_HOST_PROBES)) return true;
    if (!isProxy) WEAK_SET_ADD.call(CLEARED_EXTRA_BRANDS, value);
    return false;
  }
  if (
    runProbesWithoutStack(value, FALLBACK_JS_PROBES) ||
    runProbesWithoutStack(value, EXTRA_HOST_PROBES)
  )
    return true;
  return false;
}

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (OBJ_GET_PROTOTYPE_OF(proto) !== null) return false;
    if (HAS_OWN(proto, Symbol.toStringTag)) return false;
    if (Object.keys(proto).length !== 0) return false;
    const ctorDesc = Object.getOwnPropertyDescriptor(proto, 'constructor');
    if (!ctorDesc || typeof ctorDesc.value !== 'function') return false;
    const ctor = ctorDesc.value as Function;
    if (ctor.name !== 'Object') return false;
    if (
      !/^function Object\(\) \{ \[native code\] \}$/.test(
        REFLECT_APPLY(FN_TO_STRING, ctor, [])
      )
    )
      return false;
    const protoDesc = Object.getOwnPropertyDescriptor(ctor, 'prototype');
    if (!protoDesc || protoDesc.configurable || protoDesc.value !== proto)
      return false;
    return true;
  } catch {
    return false;
  }
}

function isStrictPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  if (hasBuiltinBrand(value)) return false;
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function isPlainLimitsRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  if (hasBuiltinBrand(value)) return false;
  try {
    let proto: unknown = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (typeof proto !== 'object') return false;
      if (HAS_OWN(proto, Symbol.toStringTag)) return false;
      if (HAS_OWN(proto, 'constructor')) {
        if (!isCrossRealmObjectPrototype(proto)) return false;
        break;
      }
      if (hasBuiltinBrand(proto)) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
  } catch {
    return false;
  }
  return true;
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return HAS_OWN(record, key);
}

function readProp(
  record: Record<string, unknown>,
  key: string,
  errMsg: string
): unknown {
  try {
    return record[key];
  } catch {
    throw new Error(errMsg);
  }
}

function readOwnOptionalProp(
  record: Record<string, unknown>,
  key: string,
  errMsg: string
): unknown {
  try {
    return HAS_OWN(record, key) ? record[key] : undefined;
  } catch {
    throw new Error(errMsg);
  }
}

function readSafeArrayLength(arr: unknown[], errMsg: string): number {
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new Error(errMsg);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  )
    throw new Error(errMsg);
  return len;
}

function assertDenseArrayEndpoints(
  arr: unknown[],
  len: number,
  errMsg: string
): void {
  if (len <= 0) return;
  let hasEndpoints = false;
  try {
    hasEndpoints =
      HAS_OWN(arr, 0) &&
      HAS_OWN(arr, len - 1) &&
      (len <= 2 || HAS_OWN(arr, len >>> 1));
  } catch {
    throw new Error(errMsg);
  }
  if (!hasEndpoints) throw new Error(errMsg);
}

function readDenseElement(
  arr: unknown[],
  index: number,
  errMsg: string
): unknown {
  try {
    if (HAS_OWN(arr, index)) return arr[index];
  } catch {
    throw new Error(errMsg);
  }
  throw new Error(errMsg);
}

function assertUnchangedArrayLength(
  arr: unknown[],
  expectedLen: number,
  errMsg: string
): void {
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new Error(errMsg);
  }
  if (!Object.is(endLen, expectedLen)) throw new Error(errMsg);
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
  if (!isPlainLimitsRecord(input))
    throw new Error('Evidence Gate limits must be a plain object.');
  const limits: EvidenceGateLimitsV1 = { ...DEFAULT_EVIDENCE_GATE_LIMITS_V1 };
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(input);
  } catch {
    throw new Error('Evidence Gate limits must be a plain object.');
  }
  for (const key of keys) {
    if (
      typeof key !== 'string' ||
      !ALLOWED_LIMIT_KEYS.has(key as keyof EvidenceGateLimitsV1)
    )
      throw new Error(
        `Unknown Evidence Gate limit: ${formatDiagnosticValue(key)}.`
      );
    let value: unknown;
    try {
      value = (input as Record<string, unknown>)[key];
    } catch {
      throw new Error(
        `Evidence Gate limit ${key} must be a positive safe integer.`
      );
    }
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
  if (!input || typeof input !== 'object' || safeIsArray(input))
    throw new Error('Evidence Gate knowledge policy must be an object.');
  const record = input as Record<string, unknown>;
  const version = readProp(
    record,
    'version',
    'Evidence Gate knowledge policy must be an object.'
  );
  const defaultEffect = readProp(
    record,
    'default',
    'Evidence Gate knowledge policy must be an object.'
  );
  const rawRules = readOwnOptionalProp(
    record,
    'rules',
    'Evidence Gate knowledge policy rules must be an array.'
  );
  const normalizedRules: NonNullable<KnowledgePolicyV1['rules']> = [];
  if (rawRules !== undefined) {
    if (!safeIsArray(rawRules))
      throw new Error('Evidence Gate knowledge policy rules must be an array.');
    const sparseErr =
      'Evidence Gate knowledge policy rules must not contain sparse entries.';
    const rulesLen = readSafeArrayLength(rawRules, sparseErr);
    assertDenseArrayEndpoints(rawRules, rulesLen, sparseErr);
    for (let i = 0; i < rulesLen; i += 1) {
      const rule = readDenseElement(rawRules, i, sparseErr);
      if (!rule || typeof rule !== 'object' || safeIsArray(rule))
        throw new Error(
          'Evidence Gate knowledge policy rule must be an object.'
        );
      const ruleRecord = rule as Record<string, unknown>;
      const ruleErr = 'Evidence Gate knowledge policy rule must be an object.';
      const effect = readProp(ruleRecord, 'effect', ruleErr);
      const action = readProp(ruleRecord, 'action', ruleErr);
      const principal = readOwnOptionalProp(ruleRecord, 'principal', ruleErr);
      const kind = readOwnOptionalProp(ruleRecord, 'kind', ruleErr);
      normalizedRules.push({
        effect: effect as 'allow' | 'deny',
        action: action as 'query' | 'read',
        principal: principal as string | undefined,
        kind: kind as string | undefined,
      });
    }
    assertUnchangedArrayLength(rawRules, rulesLen, sparseErr);
  }
  return {
    version: version as 1,
    default: defaultEffect as 'allow' | 'deny',
    rules: normalizedRules,
  };
}

function normalizeAndValidateRequest(
  requestRecord: Record<string, unknown>,
  objectById: Map<string, KnowledgeObjectV1>,
  limits: EvidenceGateLimitsV1
): {
  principal: string;
  policy: NormalizedPolicy;
  claims: EvidenceGateClaimV1[];
} {
  const principal = readProp(
    requestRecord,
    'principal',
    'Evidence Gate principal must be non-empty.'
  );
  if (typeof principal !== 'string' || !principal.trim())
    throw new Error('Evidence Gate principal must be non-empty.');
  const rawPolicy = readProp(
    requestRecord,
    'policy',
    'Evidence Gate policy must be an object.'
  );
  if (!rawPolicy || typeof rawPolicy !== 'object' || safeIsArray(rawPolicy))
    throw new Error('Evidence Gate policy must be an object.');
  const policyRecord = rawPolicy as Record<string, unknown>;
  const rawKnowledge = readProp(
    policyRecord,
    'knowledge',
    'Evidence Gate knowledge policy must be an object.'
  );
  const knowledge = normalizeKnowledgePolicy(rawKnowledge);
  const claimsCountErr = `Evidence Gate claims must contain between 1 and ${limits.maxClaims} entries.`;
  const rawClaims = readProp(requestRecord, 'claims', claimsCountErr);
  if (!safeIsArray(rawClaims)) throw new Error(claimsCountErr);
  const claimsLen = readSafeArrayLength(rawClaims, claimsCountErr);
  if (claimsLen === 0 || claimsLen > limits.maxClaims)
    throw new Error(claimsCountErr);
  assertDenseArrayEndpoints(
    rawClaims,
    claimsLen,
    'Evidence Gate claim must be an object.'
  );

  const onConflict = readProp(
    policyRecord,
    'onConflict',
    'Evidence Gate onConflict must be contested or abstain.'
  );
  if (onConflict !== 'contested' && onConflict !== 'abstain')
    throw new Error('Evidence Gate onConflict must be contested or abstain.');
  const modalityErr =
    'Evidence Gate requireEvidenceFor contains an unsupported or duplicate modality.';
  const rawRequireEvidenceFor = readProp(
    policyRecord,
    'requireEvidenceFor',
    modalityErr
  );
  if (!safeIsArray(rawRequireEvidenceFor))
    throw new Error(
      'Evidence Gate requireEvidenceFor contains an unsupported modality.'
    );
  const reqForLen = readSafeArrayLength(rawRequireEvidenceFor, modalityErr);
  if (reqForLen > SUPPORTED_MODALITIES.size) throw new Error(modalityErr);
  assertDenseArrayEndpoints(rawRequireEvidenceFor, reqForLen, modalityErr);
  const requireEvidenceFor: EvidenceGateClaimModalityV1[] = [];
  const seenModalities = new Set<EvidenceGateClaimModalityV1>();
  for (let i = 0; i < reqForLen; i += 1) {
    const modality = readDenseElement(rawRequireEvidenceFor, i, modalityErr);
    if (
      typeof modality !== 'string' ||
      !SUPPORTED_MODALITIES.has(modality as EvidenceGateClaimModalityV1) ||
      seenModalities.has(modality as EvidenceGateClaimModalityV1)
    )
      throw new Error(modalityErr);
    seenModalities.add(modality as EvidenceGateClaimModalityV1);
    requireEvidenceFor.push(modality as EvidenceGateClaimModalityV1);
  }
  assertUnchangedArrayLength(rawRequireEvidenceFor, reqForLen, modalityErr);

  const rawAsOf = readOwnOptionalProp(
    policyRecord,
    'asOf',
    'Evidence Gate asOf must be an ISO date or date-time.'
  );
  let asOf: string | undefined;
  let asOfNs: bigint | null = null;
  if (rawAsOf !== undefined) {
    const parsedAsOf = parseStrictIsoTimestamp(rawAsOf);
    if (parsedAsOf === null)
      throw new Error('Evidence Gate asOf must be an ISO date or date-time.');
    asOf = rawAsOf as string;
    asOfNs = parsedAsOf;
  }
  const rawMinAuthority = readOwnOptionalProp(
    policyRecord,
    'minAuthority',
    'Evidence Gate minAuthority must be a non-negative safe integer.'
  );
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
  const digestCache = new Map<string, string>();
  const claims: EvidenceGateClaimV1[] = [];
  for (let i = 0; i < claimsLen; i += 1) {
    const claim = readDenseElement(
      rawClaims,
      i,
      'Evidence Gate claim must be an object.'
    );
    if (!claim || typeof claim !== 'object' || safeIsArray(claim))
      throw new Error('Evidence Gate claim must be an object.');
    const claimRecord = claim as Record<string, unknown>;
    const claimId = readProp(
      claimRecord,
      'id',
      'Evidence Gate claim id must be unique and non-empty.'
    );
    if (typeof claimId !== 'string' || !claimId || ids.has(claimId))
      throw new Error(
        `Evidence Gate claim id must be unique and non-empty: ${formatDiagnosticValue(claimId)}.`
      );
    ids.add(claimId);
    const claimText = readProp(
      claimRecord,
      'text',
      `Evidence Gate claim ${claimId} text must be non-empty.`
    );
    if (typeof claimText !== 'string' || !claimText)
      throw new Error(`Evidence Gate claim ${claimId} text must be non-empty.`);
    if (UTF8_ENCODER.encode(claimText).length > limits.maxClaimTextBytes)
      throw new Error(`Evidence Gate claim ${claimId} exceeds the text limit.`);
    const claimModality = readProp(
      claimRecord,
      'modality',
      `Evidence Gate claim ${claimId} has an unsupported modality.`
    );
    if (
      typeof claimModality !== 'string' ||
      !SUPPORTED_MODALITIES.has(claimModality as EvidenceGateClaimModalityV1)
    )
      throw new Error(
        `Evidence Gate claim ${claimId} has an unsupported modality.`
      );
    const evLimitErr = `Evidence Gate claim ${claimId} exceeds the evidence limit.`;
    const rawEvidence = readProp(claimRecord, 'evidence', evLimitErr);
    if (!safeIsArray(rawEvidence)) throw new Error(evLimitErr);
    const evLen = readSafeArrayLength(rawEvidence, evLimitErr);
    if (evLen > limits.maxEvidencePerClaim) throw new Error(evLimitErr);
    const refErr = 'Evidence Gate evidence reference must be an object.';
    assertDenseArrayEndpoints(rawEvidence, evLen, refErr);
    const evidence: EvidenceGateEvidenceReferenceV1[] = [];
    for (let j = 0; j < evLen; j += 1) {
      const rawRef = readDenseElement(rawEvidence, j, refErr);
      evidence.push(validateReference(rawRef, objectById, digestCache));
    }
    assertUnchangedArrayLength(rawEvidence, evLen, refErr);
    claims.push({
      id: claimId,
      text: claimText,
      modality: claimModality as EvidenceGateClaimModalityV1,
      evidence,
    });
  }
  assertUnchangedArrayLength(
    rawClaims,
    claimsLen,
    'Evidence Gate claim must be an object.'
  );

  return {
    principal,
    policy: {
      knowledge,
      asOf,
      asOfNs,
      minAuthority,
      onConflict,
      requireEvidenceFor,
      requireEvidenceSet: seenModalities,
    },
    claims,
  };
}

function validateReference(
  reference: unknown,
  objectById: Map<string, KnowledgeObjectV1>,
  digestCache: Map<string, string>
): EvidenceGateEvidenceReferenceV1 {
  if (!reference || typeof reference !== 'object' || safeIsArray(reference))
    throw new Error('Evidence Gate evidence reference must be an object.');
  const record = reference as Record<string, unknown>;
  const objectId = readProp(
    record,
    'objectId',
    'Evidence Gate evidence objectId must be non-empty.'
  );
  if (typeof objectId !== 'string' || !objectId)
    throw new Error('Evidence Gate evidence objectId must be non-empty.');
  const relation = readProp(
    record,
    'relation',
    'Unsupported Evidence Gate evidence relation.'
  );
  if (
    typeof relation !== 'string' ||
    !SUPPORTED_RELATIONS.has(relation as EvidenceGateEvidenceRelationV1)
  )
    throw new Error(
      `Unsupported Evidence Gate evidence relation: ${formatDiagnosticValue(relation)}.`
    );
  const refSourceDigest = readProp(
    record,
    'sourceDigest',
    `Evidence Gate source digest mismatch for object ${objectId}.`
  );
  const start = readProp(
    record,
    'start',
    'Evidence Gate span must be non-empty.'
  );
  const end = readProp(record, 'end', 'Evidence Gate span must be non-empty.');
  const object = objectById.get(objectId);
  if (!object)
    throw new Error(
      `Evidence Gate evidence references unknown object ${objectId}.`
    );
  let expectedDigest = digestCache.get(objectId);
  if (expectedDigest === undefined) {
    expectedDigest = sourceDigest(object);
    digestCache.set(objectId, expectedDigest);
  }
  if (refSourceDigest !== expectedDigest)
    throw new Error(
      `Evidence Gate source digest mismatch for object ${objectId}.`
    );
  evidenceSpanTextV1(object, start as number, end as number);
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
  principal: string,
  authorizedCache: Map<string, boolean>,
  applicableCache: Map<string, boolean>
): EvidenceGateClaimResultV1 {
  const reasons: string[] = [];
  const evidence: string[] = [];
  let supports = 0;
  let contradicts = 0;
  let qualifies = 0;

  for (const reference of claim.evidence) {
    const object = objectById.get(reference.objectId)!;
    let isAuthorized = authorizedCache.get(object.id);
    if (isAuthorized === undefined) {
      isAuthorized = authorized(object, policy.knowledge, principal);
      authorizedCache.set(object.id, isAuthorized);
    }
    if (!isAuthorized) {
      reasons.push(`evidence-not-authorized:${object.id}`);
      continue;
    }
    let isApplicable = applicableCache.get(object.id);
    if (isApplicable === undefined) {
      isApplicable = applicable(object, policy);
      applicableCache.set(object.id, isApplicable);
    }
    if (!isApplicable) {
      reasons.push(`evidence-not-applicable:${object.id}`);
      continue;
    }
    evidence.push(evidenceKey(reference));
    if (reference.relation === 'supports') supports += 1;
    else if (reference.relation === 'contradicts') contradicts += 1;
    else qualifies += 1;
  }

  const requiresEvidence = policy.requireEvidenceSet.has(claim.modality);
  let decision: EvidenceGateDecisionV1;
  if (supports > 0 && contradicts > 0) {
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
    !ARRAY_IS_ARRAY(object.meta)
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
