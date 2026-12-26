import { PROMISE_THEN } from '../../../utils/promise_then.js';
/**
 * Machine-readable CEG authoring diagnostics.
 * Severity `error` blocks compilation. `warning` and `info` do not.
 */

export type CegSeverity = 'error' | 'warning' | 'info';

export type CegDiagnostic = {
  severity: CegSeverity;
  code: string;
  path: string;
  message: string;
};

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
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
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
const WEAK_PROBE: object = {};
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
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function isSeverity(value: unknown): value is CegSeverity {
  return value === 'error' || value === 'warning' || value === 'info';
}

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function snapshotDenseArray(diagnostics: readonly CegDiagnostic[]): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(diagnostics);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new TypeError('CEG diagnostics must be a dense array.');
  }
  const len = diagnostics.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError('CEG diagnostics array length is invalid.');
  }
  if (Object.keys(diagnostics).length < len) {
    throw new TypeError('CEG diagnostics array must not be sparse.');
  }
  const items: unknown[] = [];
  for (let index = 0; index < len; index += 1) {
    if (!REFLECT_APPLY(HAS_OWN, diagnostics, [index])) {
      throw new TypeError('CEG diagnostics array must not be sparse.');
    }
    items.push(diagnostics[index]);
    if (diagnostics.length !== len) {
      throw new TypeError(
        'CEG diagnostics array length mutated during traversal.'
      );
    }
  }
  return items;
}

function snapshotDiagnostic(item: unknown): CegDiagnostic {
  if (!isPlainRecord(item)) {
    throw new TypeError('CEG diagnostic entry must be a plain object.');
  }
  const severity = readOwnField(item, 'severity');
  const code = readOwnField(item, 'code');
  const path = readOwnField(item, 'path');
  const message = readOwnField(item, 'message');
  if (!isSeverity(severity)) {
    throw new TypeError(
      'CEG diagnostic severity must be error, warning, or info.'
    );
  }
  if (
    typeof code !== 'string' ||
    typeof path !== 'string' ||
    typeof message !== 'string'
  ) {
    throw new TypeError(
      'CEG diagnostic code, path, and message must be strings.'
    );
  }
  return { severity, code, path, message };
}

export function diagnostic(
  severity: CegSeverity,
  code: string,
  path: string,
  message: string
): CegDiagnostic {
  if (!isSeverity(severity)) {
    throw new TypeError(
      'CEG diagnostic severity must be error, warning, or info.'
    );
  }
  if (
    typeof code !== 'string' ||
    typeof path !== 'string' ||
    typeof message !== 'string'
  ) {
    throw new TypeError(
      'CEG diagnostic code, path, and message must be strings.'
    );
  }
  return { severity, code, path, message };
}

export function hasErrors(diagnostics: readonly CegDiagnostic[]): boolean {
  const items = snapshotDenseArray(diagnostics);
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (!isPlainRecord(item)) {
      throw new TypeError('CEG diagnostic entry must be a plain object.');
    }
    const severity = readOwnField(item, 'severity');
    if (!isSeverity(severity)) {
      throw new TypeError(
        'CEG diagnostic severity must be error, warning, or info.'
      );
    }
    if (severity === 'error') return true;
  }
  return false;
}

/** Keys that assign through `Object.prototype` instead of creating an own property. */
export function isReservedObjectKey(key: string): boolean {
  return key === '__proto__' || key === 'prototype' || key === 'constructor';
}

export function sortDiagnostics(
  diagnostics: readonly CegDiagnostic[]
): CegDiagnostic[] {
  const items = snapshotDenseArray(diagnostics).map(snapshotDiagnostic);
  return items.sort((left, right) => {
    const severity = severityRank(left.severity) - severityRank(right.severity);
    if (severity !== 0) return severity;
    if (left.code < right.code) return -1;
    if (left.code > right.code) return 1;
    if (left.path < right.path) return -1;
    if (left.path > right.path) return 1;
    if (left.message < right.message) return -1;
    if (left.message > right.message) return 1;
    return 0;
  });
}

function severityRank(severity: CegSeverity): number {
  if (severity === 'error') return 0;
  if (severity === 'warning') return 1;
  return 2;
}
