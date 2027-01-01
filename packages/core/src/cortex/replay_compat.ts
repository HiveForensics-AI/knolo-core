import type { QueryReceipt } from '../receipt.js';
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
const EXOTIC_HAS_OWN = Object.prototype.hasOwnProperty;
const EXOTIC_TO_STRING = Object.prototype.toString;
const EXOTIC_REFLECT_APPLY = Reflect.apply;
const EXOTIC_NOOP = (): void => {};
const EXOTIC_WEAK_PROBE: object = {};
const EXOTIC_ERROR_IS_ERROR = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const EXOTIC_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [WeakMap.prototype.has, [EXOTIC_WEAK_PROBE]],
  [WeakSet.prototype.has, [EXOTIC_WEAK_PROBE]],
  [Promise.prototype.then, [EXOTIC_NOOP, EXOTIC_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([
        [FinalizationRegistry.prototype.unregister, [EXOTIC_WEAK_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];
const EXOTIC_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
  Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get,
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined,
  Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get,
];
const EXOTIC_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (EXOTIC_ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  try {
    if (EXOTIC_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (
      EXOTIC_REFLECT_APPLY(EXOTIC_TO_STRING, value, []) !== '[object Object]'
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (const [fn, args] of EXOTIC_BRAND_CALLS) {
    try {
      EXOTIC_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  for (const getter of EXOTIC_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      EXOTIC_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  if (EXOTIC_TYPED_ARRAY_TAG) {
    try {
      if (
        EXOTIC_REFLECT_APPLY(EXOTIC_TYPED_ARRAY_TAG, value, []) !== undefined
      ) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  return false;
}

function isPlainObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
}

export function replayHashBeforeSortedPlans(
  receipt: QueryReceipt
): string | undefined {
  if (!isPlainObjectRecord(receipt)) return undefined;
  const rawPlan = hasOwn(receipt, 'plan') ? receipt.plan : undefined;
  if (!isPlainObjectRecord(rawPlan)) return undefined;
  const { planHash: _planHash, ...fields } = rawPlan;
  const plan = inFieldOrder(fields, PLAN_FIELDS_6_2_6);
  if (!plan) return undefined;
  const { replayHash: _replayHash, verified: _verified, ...rest } = receipt;
  return hashJson({
    ...rest,
    analyzer: plan.analyzer,
    plan: { ...plan, planHash: hashJson(plan) },
  });
}

function inFieldOrder(
  value: Record<string, unknown>,
  order: FieldOrder
): Record<string, unknown> | undefined {
  if (!isPlainObjectRecord(value)) return undefined;
  if (Object.keys(value).some((field) => !hasOwn(order, field))) {
    return undefined;
  }
  const ordered: Record<string, unknown> = {};
  for (const [field, nested] of Object.entries(order)) {
    const entry = hasOwn(value, field) ? value[field] : undefined;
    if (entry === undefined) continue;
    if (nested === true) {
      ordered[field] = entry;
      continue;
    }
    if (!isPlainObjectRecord(entry)) return undefined;
    const child = inFieldOrder(entry, nested);
    if (!child) return undefined;
    ordered[field] = child;
  }
  return ordered;
}

function hasOwn(value: object, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, field);
}

function hashJson(value: unknown): string {
  return `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(value)))}`;
}
