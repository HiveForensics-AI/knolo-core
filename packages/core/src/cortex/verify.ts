import { evaluateCortexKar } from './kar.js';
import { createCortexSession, type CortexSession } from './session.js';
import {
  createCortexSnapshotCache,
  MAX_TRACE_SNAPSHOT_NODES,
  normalizeCortexError,
  snapshotCortexJson,
} from './snapshot.js';
import type { CortexTraceV1, CortexVerification } from './types.js';
import { validateCortexTrace } from './validate.js';
import { replayHashBeforeSortedPlans } from './replay_compat.js';
import { retrieveHits, type CortexRetrieval } from './retrieve.js';

/**
 * Recompute roots, evidence identity, retrieval receipts, and KAR refs.
 * A successful result means the trace matches the image. It does not mean the answer is true.
 */
export async function verifyCortexAnswer(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  question: string;
  result: unknown;
  retriever?: CortexSession['retriever'];
  queryEmbedding?: Float32Array;
}): Promise<CortexVerification> {
  try {
    if (!isPlainRecord(input)) {
      return {
        ok: false,
        code: 'CORTEX_TRACE_INVALID',
        message: 'Verification input must be a plain object.',
      };
    }
    // Read each input field once from own properties and isolate the untrusted
    // trace in a single-read null-prototype snapshot before async awaits so
    // getter traps, prototype pollution, or concurrent mutations cannot swap
    // rounds, evidence, or receipts after validateCortexTrace runs.
    const rawImage = readOwnFieldSingle(input, 'image');
    const graph = readOwnFieldSingle(input, 'graph');
    const question = readOwnFieldSingle(input, 'question');
    const rawResult = readOwnFieldSingle(input, 'result');
    const retriever = readOwnFieldSingle(input, 'retriever') as
      CortexSession['retriever'] | undefined;
    const rawQueryEmbedding = readOwnFieldSingle(input, 'queryEmbedding');
    if (retriever !== undefined && typeof retriever !== 'function') {
      return {
        ok: false,
        code: 'CORTEX_POLICY_INVALID',
        message: 'Verification retriever must be a function.',
      };
    }
    const queryEmbedding = snapshotQueryEmbedding(rawQueryEmbedding);
    if (queryEmbedding === null) {
      return {
        ok: false,
        code: 'CORTEX_TRACE_INVALID',
        message:
          'Verification queryEmbedding must be a non-detached Float32Array of finite numbers.',
      };
    }
    const image = snapshotImageBytes(rawImage);
    if (image === null) {
      return {
        ok: false,
        code: 'CORTEX_IMAGE_INVALID',
        message:
          'Verification image must be a non-detached Uint8Array or ArrayBuffer.',
      };
    }
    const traceSnapshot = snapshotCortexJson(
      rawResult,
      'trace',
      createCortexSnapshotCache(),
      MAX_TRACE_SNAPSHOT_NODES
    ) as CortexTraceV1;
    const trace = validateCortexTrace(traceSnapshot);
    if (
      typeof question !== 'string' ||
      question.trim().replace(/\s+/gu, ' ') !== trace.question
    ) {
      return {
        ok: false,
        code: 'CORTEX_ROOT_MISMATCH',
        message: 'Question does not match the trace.',
      };
    }
    const session = await createCortexSession({
      image,
      graph,
      retriever,
      policy: trace.policy,
      ...(trace.karPlan !== undefined ? { plan: trace.karPlan } : {}),
    });
    if (!sameImage(session.image, trace.image)) {
      return {
        ok: false,
        code: 'CORTEX_IMAGE_INVALID',
        message: 'Mounted image identity does not match the trace.',
      };
    }
    if ((trace.karEvaluations?.length ?? 0) > 0 && graph === undefined) {
      return {
        ok: false,
        code: 'CORTEX_KAR_UNBOUND',
        message: 'KAR references require the graph.',
      };
    }
    const selected = new Map<
      string,
      { score: number; excerpt: string; sourceDigest: string; source?: string }
    >();
    for (const round of trace.rounds) {
      const retrieved = await retrieveHits(
        session.mounted,
        trace.policy,
        round.query,
        retriever,
        queryEmbedding
      );
      const ids = retrieved.hits.map((hit) => hit.id);
      if (
        ids.join('\u0001') !== round.lexicalHitIds.join('\u0001') ||
        !sameReceipt(retrieved, round.queryReceipt)
      ) {
        return {
          ok: false,
          code: 'CORTEX_RECEIPT_MISMATCH',
          message: `Retrieval round ${round.round} does not replay.`,
        };
      }
      const hits = new Map(retrieved.hits.map((hit) => [hit.id, hit]));
      for (const id of round.selectedIds) {
        if (!sameStringList(ids, round.lexicalHitIds)) {
          return {
            ok: false,
            code: 'CORTEX_RECEIPT_MISMATCH',
            message: `Retrieval round ${round.round} does not replay.`,
          };
        }
        const hit = hits.get(id);
        if (!hit) {
          return {
            ok: false,
            code: 'CORTEX_EVIDENCE_UNBOUND',
            message: `Selected id ${id} was not retrieved in round ${round.round}.`,
          };
        }
        if (!selected.has(id)) selected.set(id, hit);
      }
    }
    for (const evidence of trace.selectedEvidence) {
      const hit = selected.get(evidence.id);
      if (!hit) {
        return {
          ok: false,
          code: 'CORTEX_EVIDENCE_UNBOUND',
          message: `Evidence ${evidence.id} was not selected by a replayed round.`,
        };
      }
      if (
        hit.sourceDigest !== evidence.sourceDigest ||
        hit.excerpt !== evidence.excerpt ||
        (hit.source ?? '') !== (evidence.source ?? '')
      ) {
        return {
          ok: false,
          code: 'CORTEX_EVIDENCE_UNBOUND',
          message: `Evidence ${evidence.id} does not match the replayed hit.`,
        };
      }
      if (
        !Number.isFinite(hit.score) ||
        !Object.is(hit.score, evidence.score)
      ) {
        return {
          ok: false,
          code: 'CORTEX_EVIDENCE_UNBOUND',
          message: `Evidence ${evidence.id} score does not match retrieval.`,
        };
      }
    }
    if (trace.karEvaluations && trace.karEvaluations.length > 0) {
      for (const ref of trace.karEvaluations) {
        const actual = evaluateCortexKar(session, ref.proposition);
        if (
          actual.status !== ref.status ||
          actual.karRoot !== ref.karRoot ||
          actual.evidenceSetRoot !== ref.evidenceSetRoot ||
          actual.planDigest !== ref.planDigest
        ) {
          return {
            ok: false,
            code: 'CORTEX_KAR_UNBOUND',
            message: 'KAR reference does not match a fresh evaluation.',
          };
        }
      }
    }
    return {
      ok: true,
      traceRoot: trace.receipt.traceRoot,
      answerRoot: trace.receipt.answerRoot,
      evidenceRoot: trace.receipt.evidenceRoot,
    };
  } catch (error) {
    let code: ReturnType<typeof normalizeCortexError>['code'] =
      'CORTEX_TRACE_INVALID';
    let message = 'Trace verification failed.';
    try {
      const normalized = normalizeCortexError(
        error,
        'Trace verification failed.',
        'trace'
      );
      code = normalized.code;
      if (
        typeof normalized.message === 'string' &&
        normalized.message.trim().length > 0
      ) {
        message = normalized.message;
      }
    } catch {
      // Keep fallback code and non-empty message if error inspection throws.
    }
    return { ok: false, code, message };
  }
}

function sameImage(
  actual: CortexTraceV1['image'],
  expected: CortexTraceV1['image']
): boolean {
  return (
    actual.kind === expected.kind &&
    actual.stateRoot === expected.stateRoot &&
    actual.commitDigest === expected.commitDigest &&
    actual.knowledgeRoot === expected.knowledgeRoot
  );
}

function sameReceipt(
  { receipt: actual, v4Receipt }: CortexRetrieval,
  expected: CortexTraceV1['rounds'][number]['queryReceipt']
): boolean {
  // Compare fields directly: JSON.stringify would honour a toJSON supplied by
  // the trace and could serialize a different receipt than the one stored.
  if (!expected || typeof expected !== 'object' || Array.isArray(expected)) {
    return false;
  }
  if (
    actual.kind !== expected.kind ||
    actual.normalizedQuery !== expected.normalizedQuery
  ) {
    return false;
  }
  if (actual.kind === 'v4-receipt') {
    return (
      expected.kind === 'v4-receipt' &&
      actual.packDigest === expected.packDigest &&
      // Core 6.2.6 and earlier wrote another replay hash for the same receipt.
      (actual.replayHash === expected.replayHash ||
        (v4Receipt !== undefined &&
          replayHashBeforeSortedPlans(v4Receipt) === expected.replayHash))
    );
  }
  if (actual.kind === 'v5-result') {
    return (
      expected.kind === 'v5-result' &&
      actual.planRoot === expected.planRoot &&
      actual.resultRoot === expected.resultRoot &&
      actual.stateRoot === expected.stateRoot
    );
  }
  return (
    expected.kind === 'host-retriever' &&
    actual.retrieverRoot === expected.retrieverRoot
  );
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const NOOP = (): void => {};
const WEAK_PROBE: object = Object.create(null);

type UtilTypesCheck = (value: unknown) => boolean;
type NodeUtilTypes = Partial<Record<string, UtilTypesCheck>>;

const NODE_UTIL_CHECK_NAMES = [
  'isNativeError',
  'isDate',
  'isMap',
  'isSet',
  'isRegExp',
  'isPromise',
  'isWeakMap',
  'isWeakSet',
  'isBoxedPrimitive',
  'isAnyArrayBuffer',
  'isArrayBufferView',
  'isArgumentsObject',
  'isGeneratorObject',
  'isMapIterator',
  'isSetIterator',
  'isModuleNamespaceObject',
  'isCryptoKey',
  'isKeyObject',
  'isExternal',
] as const;

function loadNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { types?: NodeUtilTypes } | NodeUtilTypes | undefined;
      };
    };
    const mod = host.process?.getBuiltinModule?.('node:util') as
      { types?: NodeUtilTypes } | undefined;
    if (mod && typeof mod === 'object' && mod.types) {
      return mod.types;
    }
    const direct = host.process?.getBuiltinModule?.('node:util/types');
    return direct as NodeUtilTypes | undefined;
  } catch {
    return undefined;
  }
}

const NODE_UTIL_TYPES = loadNodeUtilTypes();
const NODE_UTIL_CHECKS: UtilTypesCheck[] | undefined = (() => {
  if (!NODE_UTIL_TYPES) return undefined;
  const checks: UtilTypesCheck[] = [];
  for (const name of NODE_UTIL_CHECK_NAMES) {
    const fn = NODE_UTIL_TYPES[name];
    if (typeof fn === 'function') checks.push(fn);
  }
  return checks.length > 0 ? checks : undefined;
})();

function getGetter(
  proto: object | undefined,
  key: PropertyKey
): Function | undefined {
  if (!proto) return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

const ARRAY_BUFFER_BYTE_LENGTH = getGetter(ArrayBuffer.prototype, 'byteLength');
const ARRAY_BUFFER_DETACHED = getGetter(ArrayBuffer.prototype, 'detached');
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? getGetter(SharedArrayBuffer.prototype, 'byteLength')
    : undefined;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = getGetter(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
);
const TYPED_ARRAY_BUFFER = getGetter(TYPED_ARRAY_PROTO, 'buffer');
const TYPED_ARRAY_BYTE_OFFSET = getGetter(TYPED_ARRAY_PROTO, 'byteOffset');
const TYPED_ARRAY_BYTE_LENGTH = getGetter(TYPED_ARRAY_PROTO, 'byteLength');
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin as (
  target: number,
  start: number,
  end?: number
) => unknown;
const UINT8_SET = Uint8Array.prototype.set;
const FLOAT32_SET = Float32Array.prototype.set;

const ARRAY_ITER_NEXT = OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next as
  Function | undefined;
const STRING_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next as
  Function | undefined;
const REGEXP_STR_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g))?.next as
  Function | undefined;
const MAP_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(new Map().entries())?.next as
  Function | undefined;
const SET_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(new Set().values())?.next as
  Function | undefined;
const GEN_RETURN = OBJ_GET_PROTOTYPE_OF((function* () {})())?.return as
  Function | undefined;

type BrandProbe = readonly [Function | undefined, readonly unknown[]];

const INTL_OBJ =
  typeof Intl === 'object' && Intl !== null
    ? (Intl as unknown as Record<string, { prototype?: object } | undefined>)
    : undefined;

function getIntlMethod(name: string, prop: string): Function | undefined {
  const ctor = INTL_OBJ?.[name];
  const proto = ctor?.prototype as Record<string, unknown> | undefined;
  return typeof proto?.[prop] === 'function'
    ? (proto[prop] as Function)
    : undefined;
}

function getIntlGetter(name: string, prop: string): Function | undefined {
  const ctor = INTL_OBJ?.[name];
  return ctor?.prototype ? getGetter(ctor.prototype, prop) : undefined;
}

const HEADERS_SYM_GETTERS: Function[] = [];
if (typeof Headers === 'function') {
  for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
    const getter = Object.getOwnPropertyDescriptor(Headers.prototype, sym)?.get;
    if (typeof getter === 'function') {
      HEADERS_SYM_GETTERS.push(getter);
    }
  }
}

const ALWAYS_BRAND_PROBES: readonly BrandProbe[] = [
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [WEAK_PROBE],
  ],
  [
    typeof URL === 'function' ? getGetter(URL.prototype, 'href') : undefined,
    [],
  ],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_STR_ITER_NEXT, []],
  [
    typeof DOMException === 'function'
      ? getGetter(DOMException.prototype, 'name')
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? getGetter(AbortController.prototype, 'signal')
      : undefined,
    [],
  ],
  [
    typeof AbortSignal === 'function'
      ? getGetter(AbortSignal.prototype, 'aborted')
      : undefined,
    [],
  ],
  [
    typeof EventTarget === 'function'
      ? EventTarget.prototype.removeEventListener
      : undefined,
    ['', null],
  ],
  [
    typeof Blob === 'function' ? getGetter(Blob.prototype, 'size') : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? getGetter(TextEncoder.prototype, 'encoding')
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? getGetter(TextDecoder.prototype, 'encoding')
      : undefined,
    [],
  ],
  ...HEADERS_SYM_GETTERS.map((fn): BrandProbe => [fn, []]),
  [
    typeof Event === 'function'
      ? getGetter(Event.prototype, 'type')
      : undefined,
    [],
  ],
  [
    typeof ReadableStream === 'function'
      ? getGetter(ReadableStream.prototype, 'locked')
      : undefined,
    [],
  ],
  [
    typeof WritableStream === 'function'
      ? getGetter(WritableStream.prototype, 'locked')
      : undefined,
    [],
  ],
  [
    typeof TransformStream === 'function'
      ? getGetter(TransformStream.prototype, 'readable')
      : undefined,
    [],
  ],
  [typeof Headers === 'function' ? Headers.prototype.has : undefined, ['x']],
  [typeof FormData === 'function' ? FormData.prototype.has : undefined, ['x']],
  [
    typeof Response === 'function'
      ? getGetter(Response.prototype, 'status')
      : undefined,
    [],
  ],
  [
    typeof Request === 'function'
      ? getGetter(Request.prototype, 'url')
      : undefined,
    [],
  ],
  [getIntlMethod('DateTimeFormat', 'resolvedOptions'), []],
  [getIntlMethod('NumberFormat', 'resolvedOptions'), []],
  [getIntlMethod('Collator', 'resolvedOptions'), []],
  [getIntlMethod('PluralRules', 'resolvedOptions'), []],
  [getIntlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
  [getIntlMethod('ListFormat', 'resolvedOptions'), []],
  [getIntlMethod('Segmenter', 'resolvedOptions'), []],
  [getIntlMethod('DisplayNames', 'resolvedOptions'), []],
  [getIntlGetter('Locale', 'baseName'), []],
];

const FALLBACK_BRAND_PROBES: readonly BrandProbe[] = [
  [Date.prototype.getTime, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [WEAK_PROBE]],
  [WeakSet.prototype.has, [WEAK_PROBE]],
  [Promise.prototype.then, [NOOP, NOOP]],
  [getGetter(RegExp.prototype, 'source'), []],
  [ARRAY_BUFFER_BYTE_LENGTH, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH, []],
  [getGetter(DataView.prototype, 'byteLength'), []],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [GEN_RETURN, []],
];

function runBrandProbes(value: object, probes: readonly BrandProbe[]): boolean {
  for (const [fn, args] of probes) {
    if (!fn) continue;
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // Does not carry this built-in slot.
    }
  }
  return false;
}

function readOwnFieldSingle(record: object, key: string): unknown {
  const desc = Object.getOwnPropertyDescriptor(record, key);
  if (!desc) return undefined;
  if (REFLECT_APPLY(HAS_OWN, desc, ['value'])) {
    return desc.value;
  }
  if (typeof desc.get === 'function') {
    return REFLECT_APPLY(desc.get, record, []);
  }
  return undefined;
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (
      ARRAY_IS_ARRAY(value) ||
      ArrayBuffer.isView(value) ||
      value === RegExp.prototype
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (Object.getOwnPropertySymbols(value).length > 0) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
    if (NODE_UTIL_CHECKS) {
      for (const check of NODE_UTIL_CHECKS) {
        if (check(value)) return true;
      }
    }
  } catch {
    return true;
  }
  const limitDesc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canZeroLimit = Boolean(limitDesc?.writable);
  const prevLimit = canZeroLimit
    ? (Error as { stackTraceLimit?: unknown }).stackTraceLimit
    : undefined;
  if (canZeroLimit) {
    (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
  }
  try {
    if (!NODE_UTIL_CHECKS && runBrandProbes(value, FALLBACK_BRAND_PROBES)) {
      return true;
    }
    if (runBrandProbes(value, ALWAYS_BRAND_PROBES)) return true;
  } finally {
    if (canZeroLimit) {
      (Error as { stackTraceLimit?: unknown }).stackTraceLimit = prevLimit;
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (hasBuiltinBrand(value)) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    let depth = 0;
    while (proto !== null && proto !== Object.prototype) {
      if (++depth > 16) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      if (hasBuiltinBrand(proto)) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  try {
    if (ARRAY_BUFFER_DETACHED) {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    }
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function snapshotImageBytes(raw: unknown): Uint8Array | null {
  if (!raw || typeof raw !== 'object') return null;
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const byteLength = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, raw, []);
      if (typeof byteLength === 'number') {
        if (isDetachedArrayBuffer(raw as ArrayBuffer)) return null;
        const copy = new Uint8Array(byteLength);
        REFLECT_APPLY(UINT8_SET, copy, [new Uint8Array(raw as ArrayBuffer)]);
        return copy;
      }
    } catch {
      // not ArrayBuffer
    }
  }
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH
  ) {
    try {
      const tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, raw, []);
      if (tag !== 'Uint8Array') return null;
      // O(1) ValidateTypedArray: throws TypeError on detached or shrunk OOB RAB views.
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, raw, [0, 0, 0]);
      const buffer = REFLECT_APPLY(
        TYPED_ARRAY_BUFFER,
        raw,
        []
      ) as ArrayBufferLike;
      const byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, raw, []);
      const byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, raw, []);
      if (
        typeof byteOffset !== 'number' ||
        typeof byteLength !== 'number' ||
        byteOffset < 0 ||
        byteLength < 0
      ) {
        return null;
      }
      if (ARRAY_BUFFER_BYTE_LENGTH) {
        try {
          const backingLen = REFLECT_APPLY(
            ARRAY_BUFFER_BYTE_LENGTH,
            buffer,
            []
          );
          if (
            isDetachedArrayBuffer(buffer as ArrayBuffer) ||
            byteOffset + byteLength > backingLen
          ) {
            return null;
          }
        } catch {
          if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
            const sharedLen = REFLECT_APPLY(
              SHARED_ARRAY_BUFFER_BYTE_LENGTH,
              buffer,
              []
            );
            if (byteOffset + byteLength > sharedLen) return null;
          } else {
            return null;
          }
        }
      }
      const copy = new Uint8Array(byteLength);
      REFLECT_APPLY(UINT8_SET, copy, [
        new Uint8Array(buffer, byteOffset, byteLength),
      ]);
      return copy;
    } catch {
      return null;
    }
  }
  return null;
}

function snapshotQueryEmbedding(raw: unknown): Float32Array | undefined | null {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object') return null;
  if (
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return null;
  }
  try {
    const tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, raw, []);
    if (tag !== 'Float32Array') return null;
    // O(1) ValidateTypedArray: throws TypeError on detached or shrunk OOB RAB views.
    REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, raw, [0, 0, 0]);
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      raw,
      []
    ) as ArrayBufferLike;
    const byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, raw, []);
    const byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, raw, []);
    if (
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      byteOffset < 0 ||
      byteLength < 0 ||
      byteLength % 4 !== 0
    ) {
      return null;
    }
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        const backingLen = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
        if (
          isDetachedArrayBuffer(buffer as ArrayBuffer) ||
          byteOffset + byteLength > backingLen
        ) {
          return null;
        }
      } catch {
        if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
          const sharedLen = REFLECT_APPLY(
            SHARED_ARRAY_BUFFER_BYTE_LENGTH,
            buffer,
            []
          );
          if (byteOffset + byteLength > sharedLen) return null;
        } else {
          return null;
        }
      }
    }
    const copy = new Float32Array(byteLength / 4);
    REFLECT_APPLY(FLOAT32_SET, copy, [
      new Float32Array(buffer, byteOffset, byteLength / 4),
    ]);
    for (let i = 0; i < copy.length; i++) {
      if (!Number.isFinite(copy[i])) return null;
    }
    return copy;
  } catch {
    return null;
  }
}

function sameStringList(
  left: readonly string[],
  right: readonly string[]
): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}
