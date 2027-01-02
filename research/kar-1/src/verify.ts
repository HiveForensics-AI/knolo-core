import { types } from 'node:util';
import { canonicalize } from './canonicalize.js';
import { evaluate } from './evaluate.js';
import type { KarResult } from './types.js';

const MAX_CLAIM_DEPTH = 64;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ: object = {};

function hasExoticBuiltinBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isAsyncFunction(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {}
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {}
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {}
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}
const OBJ_DEFINE_PROPERTY = Object.defineProperty;

function isNonNegSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0) &&
    value >= 0
  );
}

type SnapshotResult =
  { ok: true; value: unknown } | { ok: false; reason: string };

function snapshotClaimedValue(
  value: unknown,
  active: Set<object>,
  depth: number
): SnapshotResult {
  if (depth > MAX_CLAIM_DEPTH) {
    return {
      ok: false,
      reason: 'claimed result exceeds maximum nesting depth',
    };
  }
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      return { ok: false, reason: 'claimed result contains invalid number' };
    }
    return { ok: true, value };
  }
  if (typeof value !== 'object') {
    return { ok: false, reason: 'claimed result contains unsupported value' };
  }
  try {
    if (active.has(value)) {
      return {
        ok: false,
        reason: 'claimed result contains circular reference',
      };
    }
    if (ARRAY_IS_ARRAY(value)) {
      const len = value.length;
      if (!isNonNegSafeInt(len)) {
        return { ok: false, reason: 'claimed result contains malformed array' };
      }
      if (
        len > 0 &&
        (!REFLECT_APPLY(HAS_OWN, value, [0]) ||
          !REFLECT_APPLY(HAS_OWN, value, [len - 1]))
      ) {
        return { ok: false, reason: 'claimed result contains sparse array' };
      }
      active.add(value);
      try {
        const out: unknown[] = [];
        for (let i = 0; i < len; i += 1) {
          if (!REFLECT_APPLY(HAS_OWN, value, [i])) {
            return {
              ok: false,
              reason: 'claimed result contains sparse array',
            };
          }
          const item = snapshotClaimedValue(value[i], active, depth + 1);
          if (!item.ok) return item;
          out.push(item.value);
        }
        if (!Object.is(value.length, len)) {
          return {
            ok: false,
            reason: 'claimed result array mutated during verification',
          };
        }
        return { ok: true, value: out };
      } finally {
        active.delete(value);
      }
    }
    if (!isPlainRecord(value)) {
      return { ok: false, reason: 'claimed result contains non-plain object' };
    }
    active.add(value);
    try {
      const keys = OBJ_KEYS(value);
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        if (!REFLECT_APPLY(HAS_OWN, value, [key])) {
          return {
            ok: false,
            reason: 'claimed result mutated during verification',
          };
        }
        const entry = snapshotClaimedValue(value[key], active, depth + 1);
        if (!entry.ok) return entry;
        OBJ_DEFINE_PROPERTY(out, key, {
          value: entry.value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return { ok: true, value: out };
    } finally {
      active.delete(value);
    }
  } catch {
    return { ok: false, reason: 'claimed result threw during inspection' };
  }
}

function snapshotInputValue(
  value: unknown,
  active: Set<object>,
  depth: number
): { ok: true; value: unknown } | { ok: false } {
  if (depth > MAX_CLAIM_DEPTH) return { ok: false };
  if (!value || typeof value !== 'object') return { ok: true, value };
  try {
    if (active.has(value)) return { ok: false };
    if (ARRAY_IS_ARRAY(value)) {
      const len = value.length;
      if (!isNonNegSafeInt(len)) return { ok: false };
      if (
        len > 0 &&
        (!REFLECT_APPLY(HAS_OWN, value, [0]) ||
          !REFLECT_APPLY(HAS_OWN, value, [len - 1]))
      ) {
        return { ok: false };
      }
      active.add(value);
      try {
        const out: unknown[] = [];
        for (let i = 0; i < len; i += 1) {
          if (!REFLECT_APPLY(HAS_OWN, value, [i])) return { ok: false };
          const snap = snapshotInputValue(value[i], active, depth + 1);
          if (!snap.ok) return { ok: false };
          out.push(snap.value);
        }
        if (!Object.is(value.length, len)) return { ok: false };
        return { ok: true, value: out };
      } finally {
        active.delete(value);
      }
    }
    if (!isPlainRecord(value)) {
      // Touch prototype to ensure revoked Proxies fail closed.
      OBJ_GET_PROTOTYPE_OF(value);
      return { ok: true, value };
    }
    active.add(value);
    try {
      const keys = OBJ_KEYS(value);
      const out: Record<string, unknown> = {};
      for (const key of keys) {
        if (!REFLECT_APPLY(HAS_OWN, value, [key])) return { ok: false };
        const snap = snapshotInputValue(value[key], active, depth + 1);
        if (!snap.ok) return { ok: false };
        OBJ_DEFINE_PROPERTY(out, key, {
          value: snap.value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return { ok: true, value: out };
    } finally {
      active.delete(value);
    }
  } catch {
    return { ok: false };
  }
}

function safeErrorReason(error: unknown): string {
  try {
    if (
      error &&
      typeof error === 'object' &&
      (types.isNativeError(error) || error instanceof Error)
    ) {
      const msg = (error as { message?: unknown }).message;
      if (typeof msg === 'string' && msg.length > 0) return msg;
    }
  } catch {}
  return 'verification failed';
}

export function verify(
  image: unknown,
  graph: unknown,
  query: unknown,
  plan: unknown,
  claimed: KarResult
): { ok: boolean; reason: string } {
  if (!isPlainRecord(claimed)) {
    return { ok: false, reason: 'claimed result must be a plain object' };
  }
  const claimedSnap = snapshotClaimedValue(claimed, new Set<object>(), 0);
  if (!claimedSnap.ok) {
    return { ok: false, reason: claimedSnap.reason };
  }
  const snappedRecord = claimedSnap.value as Record<string, unknown>;
  const rawStatus = REFLECT_APPLY(HAS_OWN, snappedRecord, ['status'])
    ? snappedRecord.status
    : undefined;
  if (typeof rawStatus !== 'string') {
    return { ok: false, reason: 'claimed result is missing own string status' };
  }
  const imgSnap = snapshotInputValue(image, new Set<object>(), 0);
  const graphSnap = snapshotInputValue(graph, new Set<object>(), 0);
  const querySnap = snapshotInputValue(query, new Set<object>(), 0);
  const planSnap = snapshotInputValue(plan, new Set<object>(), 0);
  if (!imgSnap.ok || !graphSnap.ok || !querySnap.ok || !planSnap.ok) {
    return { ok: false, reason: 'verification input is malformed' };
  }
  let actual: KarResult;
  let actualCanonical: string;
  let claimedCanonical: string;
  try {
    claimedCanonical = canonicalize(snappedRecord);
    actual = evaluate(
      imgSnap.value,
      graphSnap.value,
      querySnap.value,
      planSnap.value
    );
    actualCanonical = canonicalize(actual);
  } catch (error) {
    return {
      ok: false,
      reason: safeErrorReason(error),
    };
  }
  if (actualCanonical !== claimedCanonical) {
    return {
      ok: false,
      reason: `status ${actual.status} did not match ${rawStatus}`,
    };
  }
  return { ok: true, reason: '' };
}
