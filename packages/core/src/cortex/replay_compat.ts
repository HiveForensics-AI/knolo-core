import type { QueryReceipt } from '../receipt.js';
import { hasBuiltInSlot } from '../utils/builtin_slots.js';
import { sha256Hex } from '../utils/sha256.js';
import { getTextEncoder } from '../utils/utf8.js';

type FieldOrder = { readonly [field: string]: true | FieldOrder };

/**
 * Field order of a V4 retrieval plan in core 6.2.6 and earlier.
 * Published traces depend on it, so it must not change.
 */
const PLAN_FIELDS_6_2_6: FieldOrder = {
  version: true,
  analyzer: { id: true, digest: true },
  normalize: true,
  scope: { namespace: true, source: true, requiredPhrases: true },
  generate: true,
  constrain: true,
  expand: { enabled: true, graph: true },
  rescore: true,
  semantic: { enabled: true, grounded: true },
  diversify: true,
  options: {
    topK: true,
    minScore: true,
    namespace: true,
    source: true,
    requiredPhrases: true,
    queryExpansion: {
      enabled: true,
      docs: true,
      terms: true,
      weight: true,
      minTermLength: true,
    },
    graph: { expand: true, maxExtraTerms: true, predicates: true },
    semantic: {
      enabled: true,
      mode: true,
      topN: true,
      minLexConfidence: true,
      minSemanticScore: true,
      force: true,
      blend: { enabled: true, wLex: true, wSem: true },
      provider: true,
      sidecarPath: true,
      sidecar: true,
      queryEmbedding: true,
    },
  },
};

const MAX_SNAPSHOT_DEPTH = 32;
const MAX_SNAPSHOT_NODES = 20_000;
const MAX_SNAPSHOT_KEYS = 2_000;
const MAX_SNAPSHOT_ARRAY_LENGTH = 20_000;

const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const BLOB_SIZE_GET =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const ABORT_SIGNAL_ABORTED_GET =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const TEXT_ENCODER_ENCODING_GET =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING_GET =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;
const PROBE_TOKEN = Object.freeze({});
const SNAPSHOT_FAIL = Symbol('snapshot_fail');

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

function loadHostUtilChecks(): UtilTypesCheck[] | undefined {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (id: string) => NodeUtilTypes | undefined;
      };
    };
    const types = host.process?.getBuiltinModule?.('node:util/types');
    if (!types) return undefined;
    const checks: UtilTypesCheck[] = [];
    for (const name of NODE_UTIL_CHECK_NAMES) {
      const fn = types[name];
      if (typeof fn === 'function') checks.push(fn);
    }
    return checks.length > 0 ? checks : undefined;
  } catch {
    return undefined;
  }
}

const HOST_UTIL_CHECKS = loadHostUtilChecks();

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (HOST_UTIL_CHECKS) {
      for (const check of HOST_UTIL_CHECKS) {
        if (check(value)) return true;
      }
    } else if (hasBuiltInSlot(value)) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_UNREGISTER, value, [PROBE_TOKEN]);
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  if (URL_HREF_GET) {
    try {
      REFLECT_APPLY(URL_HREF_GET, value, []);
      return true;
    } catch {
      // Not a URL.
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {
      // Not a URLSearchParams.
    }
  }
  if (BLOB_SIZE_GET) {
    try {
      REFLECT_APPLY(BLOB_SIZE_GET, value, []);
      return true;
    } catch {
      // Not a Blob.
    }
  }
  if (ABORT_SIGNAL_ABORTED_GET) {
    try {
      REFLECT_APPLY(ABORT_SIGNAL_ABORTED_GET, value, []);
      return true;
    } catch {
      // Not an AbortSignal.
    }
  }
  if (TEXT_ENCODER_ENCODING_GET) {
    try {
      REFLECT_APPLY(TEXT_ENCODER_ENCODING_GET, value, []);
      return true;
    } catch {
      // Not a TextEncoder.
    }
  }
  if (TEXT_DECODER_ENCODING_GET) {
    try {
      REFLECT_APPLY(TEXT_DECODER_ENCODING_GET, value, []);
      return true;
    } catch {
      // Not a TextDecoder.
    }
  }
  return false;
}

function defineOwn(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  const desc = Object.create(null) as PropertyDescriptor;
  desc.value = value;
  desc.enumerable = true;
  desc.writable = true;
  desc.configurable = true;
  Object.defineProperty(target, key, desc);
}

function isPlainSnapshotRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !ARRAY_IS_ARRAY(value) &&
    Object.getPrototypeOf(value) === null
  );
}

function snapshotPlainValue(
  value: unknown,
  ancestors: Set<object>,
  depth: number,
  budget: { nodes: number }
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
      return SNAPSHOT_FAIL;
    }
    return value;
  }
  if (typeof value !== 'object') {
    return SNAPSHOT_FAIL;
  }
  if (depth > MAX_SNAPSHOT_DEPTH) {
    return SNAPSHOT_FAIL;
  }
  budget.nodes += 1;
  if (budget.nodes > MAX_SNAPSHOT_NODES) {
    return SNAPSHOT_FAIL;
  }
  if (ancestors.has(value)) {
    return SNAPSHOT_FAIL;
  }

  let isArr: boolean;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    return SNAPSHOT_FAIL;
  }

  ancestors.add(value);
  try {
    if (isArr) {
      let proto: unknown;
      let hasProtoOwn = false;
      let hasToJsonOwn = false;
      let hasTagOwn = false;
      let len: unknown;
      try {
        proto = Object.getPrototypeOf(value);
        hasProtoOwn = REFLECT_APPLY(HAS_OWN, value, ['__proto__']);
        hasToJsonOwn = REFLECT_APPLY(HAS_OWN, value, ['toJSON']);
        hasTagOwn = REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag]);
        len = (value as unknown[]).length;
      } catch {
        return SNAPSHOT_FAIL;
      }
      if (
        proto !== Array.prototype ||
        hasProtoOwn ||
        hasToJsonOwn ||
        hasTagOwn
      ) {
        return SNAPSHOT_FAIL;
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0) ||
        len > MAX_SNAPSHOT_ARRAY_LENGTH
      ) {
        return SNAPSHOT_FAIL;
      }
      const out: unknown[] = [];
      for (let index = 0; index < len; index += 1) {
        let present: boolean;
        let item: unknown;
        try {
          present = REFLECT_APPLY(HAS_OWN, value, [index]);
          item = present ? (value as unknown[])[index] : undefined;
        } catch {
          return SNAPSHOT_FAIL;
        }
        if (!present) {
          return SNAPSHOT_FAIL;
        }
        const snapped = snapshotPlainValue(item, ancestors, depth + 1, budget);
        if (snapped === SNAPSHOT_FAIL) return SNAPSHOT_FAIL;
        out.push(snapped);
      }
      let endLen: unknown;
      try {
        endLen = (value as unknown[]).length;
      } catch {
        return SNAPSHOT_FAIL;
      }
      if (!Object.is(endLen, len)) {
        return SNAPSHOT_FAIL;
      }
      return out;
    }

    let proto: unknown;
    let hasProtoOwn = false;
    let hasToJsonOwn = false;
    try {
      proto = Object.getPrototypeOf(value);
      hasProtoOwn = REFLECT_APPLY(HAS_OWN, value, ['__proto__']);
      hasToJsonOwn = REFLECT_APPLY(HAS_OWN, value, ['toJSON']);
    } catch {
      return SNAPSHOT_FAIL;
    }
    if (proto !== Object.prototype && proto !== null) {
      return SNAPSHOT_FAIL;
    }
    if (hasProtoOwn || hasToJsonOwn || hasBuiltinBrand(value)) {
      return SNAPSHOT_FAIL;
    }

    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      return SNAPSHOT_FAIL;
    }
    if (keys.length > MAX_SNAPSHOT_KEYS) {
      return SNAPSHOT_FAIL;
    }

    const out = Object.create(null) as Record<string, unknown>;
    for (const key of keys) {
      if (key === '__proto__' || key === 'toJSON') {
        return SNAPSHOT_FAIL;
      }
      let prop: unknown;
      try {
        prop = (value as Record<string, unknown>)[key];
      } catch {
        return SNAPSHOT_FAIL;
      }
      if (prop === undefined) continue;
      const snapped = snapshotPlainValue(prop, ancestors, depth + 1, budget);
      if (snapped === SNAPSHOT_FAIL) return SNAPSHOT_FAIL;
      defineOwn(out, key, snapped);
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

function snapshotReceipt(receipt: unknown):
  | {
      entries: [string, unknown][];
      plan: Record<string, unknown>;
    }
  | undefined {
  if (typeof receipt !== 'object' || receipt === null) return undefined;
  let isArr: boolean;
  let proto: unknown;
  let hasProtoOwn = false;
  let hasToJsonOwn = false;
  try {
    isArr = ARRAY_IS_ARRAY(receipt);
    proto = Object.getPrototypeOf(receipt);
    hasProtoOwn = REFLECT_APPLY(HAS_OWN, receipt, ['__proto__']);
    hasToJsonOwn = REFLECT_APPLY(HAS_OWN, receipt, ['toJSON']);
  } catch {
    return undefined;
  }
  if (
    isArr ||
    (proto !== Object.prototype && proto !== null) ||
    hasProtoOwn ||
    hasToJsonOwn ||
    hasBuiltinBrand(receipt)
  ) {
    return undefined;
  }

  let keys: string[];
  try {
    keys = Object.keys(receipt);
  } catch {
    return undefined;
  }
  if (keys.length > MAX_SNAPSHOT_KEYS) return undefined;

  const ancestors = new Set<object>([receipt]);
  const budget = { nodes: 1 };
  const entries: [string, unknown][] = [];
  let planSnapshot: Record<string, unknown> | undefined;

  for (const key of keys) {
    if (key === '__proto__' || key === 'toJSON') return undefined;
    if (key === 'replayHash' || key === 'verified') continue;
    let raw: unknown;
    try {
      raw = (receipt as Record<string, unknown>)[key];
    } catch {
      return undefined;
    }
    if (key === 'plan') {
      const snappedPlan = snapshotPlainValue(raw, ancestors, 1, budget);
      if (
        snappedPlan === SNAPSHOT_FAIL ||
        !isPlainSnapshotRecord(snappedPlan)
      ) {
        return undefined;
      }
      planSnapshot = snappedPlan;
      entries.push(['plan', undefined]);
      continue;
    }
    if (raw === undefined) {
      if (key === 'analyzer') {
        entries.push(['analyzer', undefined]);
      }
      continue;
    }
    const snapped = snapshotPlainValue(raw, ancestors, 1, budget);
    if (snapped === SNAPSHOT_FAIL) return undefined;
    entries.push([key, snapped]);
  }

  if (!planSnapshot) return undefined;
  return { entries, plan: planSnapshot };
}

/**
 * Return the replay hash that core 6.2.6 and earlier wrote for this receipt.
 *
 * Those versions hashed the retrieval plan, and the receipt around it, with
 * the plan fields in the order above. Core 6.2.7 sorts them first, so the same
 * retrieval got a new `planHash` and a new `replayHash`. The receipt passed in
 * must come from a fresh query, so an accepted hash still commits the plan,
 * the hits, and the evidence spans.
 *
 * Returns undefined when the plan has a field those versions did not write.
 */
export function replayHashBeforeSortedPlans(
  receipt: QueryReceipt
): string | undefined {
  const snapped = snapshotReceipt(receipt);
  if (!snapped) return undefined;

  const planFields = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(snapped.plan)) {
    if (key === 'planHash') continue;
    defineOwn(planFields, key, snapped.plan[key]);
  }
  const plan = inFieldOrder(planFields, PLAN_FIELDS_6_2_6);
  if (!plan) return undefined;

  const planHash = hashJson(plan);
  if (!planHash) return undefined;

  const planWithHash = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(plan)) {
    defineOwn(planWithHash, key, plan[key]);
  }
  defineOwn(planWithHash, 'planHash', planHash);

  const payload = Object.create(null) as Record<string, unknown>;
  let wroteAnalyzer = false;
  let wrotePlan = false;
  for (const [key, value] of snapped.entries) {
    if (key === 'analyzer') {
      wroteAnalyzer = true;
      if (plan.analyzer !== undefined) {
        defineOwn(payload, 'analyzer', plan.analyzer);
      }
      continue;
    }
    if (key === 'plan') {
      wrotePlan = true;
      defineOwn(payload, 'plan', planWithHash);
      continue;
    }
    defineOwn(payload, key, value);
  }
  if (!wroteAnalyzer && plan.analyzer !== undefined) {
    defineOwn(payload, 'analyzer', plan.analyzer);
  }
  if (!wrotePlan) {
    defineOwn(payload, 'plan', planWithHash);
  }
  return hashJson(payload);
}

function inFieldOrder(
  value: Record<string, unknown>,
  order: FieldOrder
): Record<string, unknown> | undefined {
  if (!isPlainSnapshotRecord(value)) return undefined;
  if (Object.keys(value).some((field) => !hasOwn(order, field))) {
    return undefined;
  }
  const ordered = Object.create(null) as Record<string, unknown>;
  for (const [field, nested] of Object.entries(order)) {
    if (!hasOwn(value, field)) continue;
    const entry = value[field];
    if (entry === undefined) continue;
    if (nested === true) {
      defineOwn(ordered, field, entry);
      continue;
    }
    if (!isPlainSnapshotRecord(entry)) return undefined;
    const child = inFieldOrder(entry, nested);
    if (!child) return undefined;
    defineOwn(ordered, field, child);
  }
  return ordered;
}

function hasOwn(value: object, field: string): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [field]);
}

function hashJson(value: unknown): string | undefined {
  let encoded: string;
  try {
    const serialized = JSON.stringify(value);
    if (typeof serialized !== 'string') return undefined;
    encoded = serialized;
  } catch {
    return undefined;
  }
  return `sha256-${sha256Hex(getTextEncoder().encode(encoded))}`;
}
