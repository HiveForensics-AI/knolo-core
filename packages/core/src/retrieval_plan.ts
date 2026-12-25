import { getTextEncoder } from './utils/utf8.js';
import { sha256Hex } from './utils/sha256.js';

export type RetrievalPlan = {
  version: 'retrieval-v4.0';
  analyzer?: { id: string; digest: string };
  normalize: string;
  scope: {
    namespace?: string[];
    source?: string[];
    requiredPhrases?: string[][];
  };
  generate: string[];
  constrain: string[];
  expand: { enabled: boolean; graph: boolean };
  rescore: string[];
  semantic: { enabled: boolean; grounded: boolean };
  diversify: string;
  /** Normalized result-affecting query settings included in planHash. */
  options: Record<string, unknown>;
  planHash: string;
};

const MAX_PLAN_DEPTH = 64;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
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
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};
const NOOP = (): void => {};

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function hasInternalSlot(
  fn: (() => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

function hasErrorBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value)) return true;
  if (hasOwn(value, Symbol.toStringTag)) return true;
  try {
    const proto = Object.getPrototypeOf(value);
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    ) {
      return true;
    }
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  if (ArrayBuffer.isView(value)) return false;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return false;
    } catch {
      /* not a TypedArray */
    }
  }
  if (hasInternalSlot(DATA_VIEW_BYTE_LENGTH, value)) return false;
  if (hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) return false;
  if (hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) return false;
  if (hasInternalSlot(MAP_SIZE, value)) return false;
  if (hasInternalSlot(SET_SIZE, value)) return false;
  if (hasInternalSlot(DATE_VALUE_OF, value)) return false;
  if (hasInternalSlot(REGEXP_SOURCE, value)) return false;
  if (hasInternalSlot(NUMBER_VALUE_OF, value)) return false;
  if (hasInternalSlot(STRING_VALUE_OF, value)) return false;
  if (hasInternalSlot(BOOLEAN_VALUE_OF, value)) return false;
  if (hasInternalSlot(SYMBOL_VALUE_OF, value)) return false;
  if (hasInternalSlot(BIGINT_VALUE_OF, value)) return false;
  try {
    WEAK_MAP_HAS.call(value, value);
    return false;
  } catch {
    /* not a WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return false;
  } catch {
    /* not a WeakSet */
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return false;
    } catch {
      /* not a WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, value);
      return false;
    } catch {
      /* not a FinalizationRegistry */
    }
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return false;
  } catch {
    /* not a Promise */
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return false;
    } catch {
      /* not a WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return false;
    } catch {
      /* not a FinalizationRegistry */
    }
  }
  if (hasErrorBrand(value)) return false;
  if (OBJECT_TO_STRING.call(value) === '[object Arguments]') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function canonicalizePlanValue(
  value: unknown,
  seen: Set<object>,
  depth: number,
  omitKeys?: ReadonlySet<string>
): unknown {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('Retrieval plan contains non-finite number.');
    }
    return Object.is(value, -0) ? 0 : value;
  }
  if (
    value === undefined ||
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint'
  ) {
    throw new TypeError(
      `Retrieval plan contains unsupported ${typeof value} value.`
    );
  }
  if (typeof value !== 'object') {
    throw new TypeError('Retrieval plan contains unsupported value.');
  }
  if (depth > MAX_PLAN_DEPTH) {
    throw new TypeError('Retrieval plan exceeds maximum nesting depth.');
  }
  if (seen.has(value)) {
    throw new TypeError('Retrieval plan contains circular reference.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
        throw new TypeError('Retrieval plan contains invalid array length.');
      }
      const out: unknown[] = new Array(len);
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len) {
          throw new TypeError(
            'Retrieval plan array mutated during canonicalization.'
          );
        }
        if (!hasOwn(value, i)) {
          throw new TypeError('Retrieval plan contains sparse array.');
        }
        const item = value[i];
        if (value.length !== len) {
          throw new TypeError(
            'Retrieval plan array mutated during canonicalization.'
          );
        }
        out[i] = canonicalizePlanValue(item, seen, depth + 1);
        if (value.length !== len) {
          throw new TypeError(
            'Retrieval plan array mutated during canonicalization.'
          );
        }
      }
      if (value.length !== len) {
        throw new TypeError(
          'Retrieval plan array mutated during canonicalization.'
        );
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      throw new TypeError('Retrieval plan contains non-plain object.');
    }
    let hasOwnToJson = false;
    let ownToJsonValue: unknown;
    if (hasOwn(value, 'toJSON')) {
      hasOwnToJson = true;
      ownToJsonValue = value.toJSON;
      if (typeof ownToJsonValue === 'function') {
        throw new TypeError('Retrieval plan contains non-plain object.');
      }
    } else if (typeof (value as { toJSON?: unknown }).toJSON === 'function') {
      throw new TypeError('Retrieval plan contains non-plain object.');
    }
    const cloned: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      if (omitKeys?.has(key)) {
        continue;
      }
      const entry =
        key === 'toJSON' && hasOwnToJson ? ownToJsonValue : value[key];
      if (entry !== undefined) {
        Object.defineProperty(cloned, key, {
          value: canonicalizePlanValue(entry, seen, depth + 1),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
    return cloned;
  } finally {
    seen.delete(value);
  }
}

function serializeCanonicalJson(value: unknown): string {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'number'
  ) {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(serializeCanonicalJson).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map(
      (key) => `${JSON.stringify(key)}:${serializeCanonicalJson(record[key])}`
    )
    .join(',')}}`;
}

const ROOT_OMIT_KEYS = new Set(['planHash']);

export function createRetrievalPlan(
  input: Omit<RetrievalPlan, 'planHash'>
): RetrievalPlan {
  if (!isPlainRecord(input)) {
    throw new TypeError('Retrieval plan input must be a plain object.');
  }
  const snapshot = canonicalizePlanValue(
    input,
    new Set<object>(),
    0,
    ROOT_OMIT_KEYS
  ) as Omit<RetrievalPlan, 'planHash'>;
  const canonical = serializeCanonicalJson(snapshot);
  return {
    ...snapshot,
    planHash: `sha256-${sha256Hex(getTextEncoder().encode(canonical))}`,
  };
}
