import { canonicalize } from './canonicalize.js';
import { evaluate } from './evaluate.js';
import type { KarResult } from './types.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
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
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const SENTINEL_OBJ: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch {}
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch {}
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch {}
  try { REFLECT_APPLY(WEAK_MAP_HAS, value, [SENTINEL_OBJ]); return true; } catch {}
  try { REFLECT_APPLY(WEAK_SET_HAS, value, [SENTINEL_OBJ]); return true; } catch {}
  try { REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]); return true; } catch {}
  if (REGEXP_SOURCE) {
    try { REFLECT_APPLY(REGEXP_SOURCE, value, []); return true; } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch {}
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true;
    } catch {}
  }
  if (DATA_VIEW_BUFFER) {
    try { REFLECT_APPLY(DATA_VIEW_BUFFER, value, []); return true; } catch {}
  }
  if (WEAK_REF_DEREF) {
    try { REFLECT_APPLY(WEAK_REF_DEREF, value, []); return true; } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]); return true; } catch {}
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

export function verify(
  image: unknown,
  graph: unknown,
  query: unknown,
  plan: unknown,
  claimed: KarResult,
): { ok: boolean; reason: string } {
  if (!isPlainRecord(claimed)) {
    return { ok: false, reason: 'claimed result must be a plain object' };
  }
  let actual: KarResult;
  let actualCanonical: string;
  let claimedCanonical: string;
  let claimedStatus: string;
  try {
    const rawStatus = REFLECT_APPLY(HAS_OWN, claimed, ['status'])
      ? claimed.status
      : undefined;
    if (typeof rawStatus !== 'string') {
      return { ok: false, reason: 'claimed result is missing own string status' };
    }
    claimedStatus = rawStatus;
    claimedCanonical = canonicalize(claimed);
    actual = evaluate(image, graph, query, plan);
    actualCanonical = canonicalize(actual);
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : 'verification failed',
    };
  }
  if (actualCanonical !== claimedCanonical) {
    return { ok: false, reason: `status ${actual.status} did not match ${claimedStatus}` };
  }
  return { ok: true, reason: '' };
}
