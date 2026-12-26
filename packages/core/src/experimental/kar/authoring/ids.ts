import { digest } from '../canonicalize.js';
import {
  CEG_BINDING_DOMAIN,
  CEG_NODE_DOMAIN,
  CEG_RELATION_DOMAIN,
} from './constants.js';

/**
 * Stable compiler identities for `ceg-source-1`.
 * The preimage is canonical JSON. These ids are not KAR certificate roots.
 */

const MAX_BINDING_REQUIREMENTS = 100_000;
const hasOwn = Object.prototype.hasOwnProperty;
const reflectApply = Reflect.apply;

type OwnReadResult =
  | { ok: true; present: false; value: undefined }
  | { ok: true; present: true; value: unknown }
  | { ok: false };

function readOwnProperty(target: object, key: PropertyKey): OwnReadResult {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(target, key);
  } catch {
    return { ok: false };
  }
  if (!desc) return { ok: true, present: false, value: undefined };
  if (reflectApply(hasOwn, desc, ['value'])) {
    return { ok: true, present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return {
        ok: true,
        present: true,
        value: reflectApply(desc.get, target, []),
      };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, present: true, value: undefined };
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readSafeArrayLength(
  array: object
): { ok: true; value: number } | { ok: false } {
  const read = readOwnProperty(array, 'length');
  if (!read.ok || !read.present) return { ok: false };
  const len = read.value;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0
  ) {
    return { ok: false };
  }
  return { ok: true, value: len };
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function assertString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.includes('\u0000') || hasLoneSurrogate(value)) {
    throw new TypeError(`${label} must be a valid UTF-16 string without NUL bytes.`);
  }
  return value;
}

function assertNonEmptyString(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.includes('\u0000') ||
    hasLoneSurrogate(value)
  ) {
    throw new TypeError(`${label} must be a non-empty valid UTF-16 string without NUL bytes.`);
  }
  return value;
}

function assertNullableString(value: unknown, label: string): string | null {
  if (
    value !== null &&
    (typeof value !== 'string' || value.includes('\u0000') || hasLoneSurrogate(value))
  ) {
    throw new TypeError(`${label} must be a valid UTF-16 string without NUL bytes or null.`);
  }
  return value;
}

function compareUtf16(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function cegNodeId(name: string): string {
  return digest({
    domain: CEG_NODE_DOMAIN,
    name: assertNonEmptyString(name, 'name'),
  });
}

export function cegRelationId(
  from: string,
  relation: string,
  to: string
): string {
  return digest({
    domain: CEG_RELATION_DOMAIN,
    from: assertString(from, 'from'),
    relation: assertString(relation, 'relation'),
    to: assertString(to, 'to'),
  });
}

const BINDING_ID_KEYS: ReadonlySet<string> = new Set([
  'nodeId',
  'evidenceId',
  'requirements',
  'authority',
  'unauthorized',
  'validFrom',
  'validUntil',
  'provenance',
]);

const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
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
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (reflectApply(hasOwn, value, [Symbol.toStringTag])) return false;
  const proto = Object.getPrototypeOf(value);
  if (
    proto !== null &&
    proto !== Object.prototype &&
    Symbol.toStringTag in value
  ) {
    return false;
  }
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (reflectApply(hasOwn, value, [Symbol.toStringTag])) return true;
  if (hasErrorBrand(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      DATA_VIEW_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

export function cegBindingId(parts: {
  nodeId: string;
  evidenceId: string;
  requirements: readonly string[];
  authority: number | null;
  unauthorized: true | null;
  validFrom: string | null;
  validUntil: string | null;
  provenance: string | null;
}): string {
  if (!isPlainObject(parts)) {
    throw new TypeError('CEG binding id parts must be a plain object.');
  }
  const record = parts as unknown as Record<string, unknown>;
  let ownKeys: Array<string | symbol>;
  try {
    ownKeys = Reflect.ownKeys(record);
  } catch {
    throw new TypeError('CEG binding id parts keys could not be inspected.');
  }
  const snapshot = new Map<string, unknown>();
  for (const key of ownKeys) {
    if (typeof key === 'symbol') {
      throw new TypeError(
        'CEG binding id parts must not contain symbol properties.'
      );
    }
    if (!BINDING_ID_KEYS.has(key)) {
      throw new TypeError(`Unknown CEG binding id property "${key}".`);
    }
    const read = readOwnProperty(record, key);
    if (!read.ok) {
      throw new TypeError(
        `CEG binding id property "${key}" could not be read.`
      );
    }
    if (read.present) {
      snapshot.set(key, read.value);
    }
  }
  const requiredField = (key: string): unknown => {
    if (!snapshot.has(key)) {
      throw new TypeError(
        `CEG binding id parts must include own property "${key}".`
      );
    }
    return snapshot.get(key);
  };

  const nodeId = assertNonEmptyString(requiredField('nodeId'), 'nodeId');
  const evidenceId = assertNonEmptyString(
    requiredField('evidenceId'),
    'evidenceId'
  );
  const rawReqs = requiredField('requirements');
  if (!isArraySafe(rawReqs)) {
    throw new TypeError('requirements must be an array.');
  }
  const reqLenRead = readSafeArrayLength(rawReqs);
  if (!reqLenRead.ok) {
    throw new TypeError(
      'requirements length must be a non-negative safe integer.'
    );
  }
  const reqLen = reqLenRead.value;
  if (reqLen > MAX_BINDING_REQUIREMENTS) {
    throw new RangeError(
      'requirements length exceeds maximum supported limit.'
    );
  }
  if (reqLen > 1_000) {
    let ownKeyCount: number;
    try {
      ownKeyCount = Object.keys(rawReqs).length;
    } catch {
      throw new TypeError('requirements keys could not be inspected.');
    }
    if (ownKeyCount < reqLen) {
      throw new TypeError('requirements must not contain sparse holes.');
    }
  }
  const requirements: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < reqLen; i += 1) {
    const elemRead = readOwnProperty(rawReqs, String(i));
    if (!elemRead.ok) {
      throw new TypeError(`requirements[${i}] could not be read.`);
    }
    if (!elemRead.present) {
      throw new TypeError(`requirements[${i}] must not be a sparse hole.`);
    }
    const lenCheck = readSafeArrayLength(rawReqs);
    if (!lenCheck.ok || lenCheck.value !== reqLen) {
      throw new TypeError(
        'requirements array length changed during validation.'
      );
    }
    const req = assertNonEmptyString(elemRead.value, `requirements[${i}]`);
    if (seen.has(req)) {
      throw new TypeError(`Duplicate requirement "${req}" in CEG binding id.`);
    }
    seen.add(req);
    requirements.push(req);
  }
  requirements.sort(compareUtf16);
  const authority = requiredField('authority');
  if (
    authority !== null &&
    (typeof authority !== 'number' ||
      !Number.isSafeInteger(authority) ||
      authority < 0 ||
      Object.is(authority, -0))
  ) {
    throw new TypeError('authority must be a non-negative safe integer (not -0) or null.');
  }
  const unauthorized = requiredField('unauthorized');
  if (unauthorized !== null && unauthorized !== true) {
    throw new TypeError('unauthorized must be true or null.');
  }
  const validFrom = assertNullableString(
    requiredField('validFrom'),
    'validFrom'
  );
  const validUntil = assertNullableString(
    requiredField('validUntil'),
    'validUntil'
  );
  const provenance = assertNullableString(
    requiredField('provenance'),
    'provenance'
  );
  return digest({
    domain: CEG_BINDING_DOMAIN,
    nodeId,
    evidenceId,
    requirements,
    authority,
    unauthorized,
    validFrom,
    validUntil,
    provenance,
  });
}
