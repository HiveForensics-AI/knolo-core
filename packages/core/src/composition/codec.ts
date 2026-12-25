import {
  canonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
} from '../knowledge_image_v5.js';
import { sha256Hex } from '../utils/sha256.js';
import {
  COMPOSITION_MAX_ALIAS_LENGTH,
  COMPOSITION_MAX_PATH_LENGTH,
} from './constants.js';
import { CompositionError, type CompositionCode } from './errors.js';

const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const MAX_EXACT_KEYS = 10_000;
const MAX_BASE64_LENGTH = 64 * 1024 * 1024;
const BASE64_ENCODE_CHUNK = 8192;

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const NOOP = (): void => {};
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_PROBE: object = {};
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;

function hasBuiltinBrand(value: object): boolean {
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    // not a Date
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    // not a Map
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    // not a Set
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakSet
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
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      // not a RegExp
    }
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
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) {
        return true;
      }
    } catch {
      // not a TypedArray
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      // not a DataView
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    BIGINT_VALUE_OF,
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      // not this boxed primitive
    }
  }
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      // not an Error
    }
  }
  if (ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  try {
    if (Object.prototype.toString.call(value) === '[object Error]') return true;
  } catch {
    return true;
  }
  if (
    !ERROR_IS_ERROR &&
    typeof structuredClone === 'function' &&
    Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)
  ) {
    try {
      return structuredClone(value) instanceof Error;
    } catch {
      return false;
    }
  }
  return false;
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
      return false;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function snapshotUint8Array(value: unknown): Uint8Array | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return null;
  }
  try {
    const tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
    if (tag !== 'Uint8Array') return null;
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      value,
      []
    ) as ArrayBufferLike;
    if (isDetachedArrayBuffer(buffer)) return null;
    const byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET,
      value,
      []
    ) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH,
      value,
      []
    ) as number;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

export function compareUtf16(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      // Allow cross-realm plain objects whose prototype chain terminates at null.
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

export function isDigest(value: unknown): value is Digest {
  return typeof value === 'string' && DIGEST_PATTERN.test(value);
}

export function requireDigest(
  value: unknown,
  path: string,
  code: CompositionCode = 'COMPOSITION_INVALID'
): Digest {
  if (!isDigest(value)) {
    throw new CompositionError(code, `${path} must be a sha256 digest.`, path);
  }
  return value;
}

export function fileSha256(bytes: Uint8Array): Digest {
  const safe = snapshotUint8Array(bytes);
  if (!safe) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'bytes must be a live Uint8Array.',
      'bytes'
    );
  }
  return `sha256-${sha256Hex(safe)}`;
}

export function rooted(domain: string, body: CborValue): Digest {
  return digestDomain(domain, canonicalCbor(body));
}

export function exactKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
  code: CompositionCode = 'COMPOSITION_INVALID'
): void {
  if (!isRecord(value)) {
    throw new CompositionError(code, `${path} must be a plain object.`, path);
  }
  let keys: string[];
  try {
    keys = OBJ_KEYS(value);
  } catch {
    throw new CompositionError(
      code,
      `${path} keys could not be enumerated.`,
      path
    );
  }
  if (keys.length > MAX_EXACT_KEYS) {
    throw new CompositionError(
      code,
      `${path} exceeds maximum key count.`,
      path
    );
  }
  const allowedSet = new Set<string>();
  for (let i = 0; i < allowed.length; i += 1) {
    allowedSet.add(allowed[i]);
  }
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (!allowedSet.has(key)) {
      throw new CompositionError(
        code,
        `${path} has unexpected field ${key}.`,
        path
      );
    }
  }
}

export function validToken(
  value: unknown,
  max = COMPOSITION_MAX_ALIAS_LENGTH
): value is string {
  if (typeof max !== 'number' || !Number.isInteger(max) || max < 1) {
    return false;
  }
  if (typeof value !== 'string' || value.length === 0 || value.length > max) {
    return false;
  }
  if (/\s/u.test(value)) return false;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

export function requireToken(
  value: unknown,
  path: string,
  reserved?: string
): string {
  if (reserved !== undefined && value === reserved) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `${path} cannot be "${reserved}". That name is reserved for the composition host.`,
      path
    );
  }
  if (!validToken(value)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `${path} must be a token of 1–${COMPOSITION_MAX_ALIAS_LENGTH} characters without whitespace or control characters.`,
      path
    );
  }
  return value;
}

export function validRelativePath(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > COMPOSITION_MAX_PATH_LENGTH
  ) {
    return false;
  }
  if (value.startsWith('/') || value.includes('\\') || value.includes('\0')) {
    return false;
  }
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return false;
  }
  const parts = value.split('/');
  return parts.every(
    (part) => part.length > 0 && part !== '.' && part !== '..'
  );
}

export function asBytes(value: unknown, path: string): Uint8Array {
  const safe = snapshotUint8Array(value);
  if (safe) return safe;
  throw new CompositionError(
    'COMPOSITION_INVALID',
    `${path} must be bytes.`,
    path
  );
}

export function copyBuffer(bytes: Uint8Array): ArrayBuffer {
  const safe = snapshotUint8Array(bytes);
  if (!safe) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'bytes must be a live Uint8Array.',
      'bytes'
    );
  }
  return safe.buffer as ArrayBuffer;
}

export function encodeBase64(bytes: Uint8Array): string {
  const safe = snapshotUint8Array(bytes);
  if (!safe) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'bytes must be a live Uint8Array.',
      'bytes'
    );
  }
  const chunks: string[] = [];
  for (let offset = 0; offset < safe.length; offset += BASE64_ENCODE_CHUNK) {
    const end = Math.min(offset + BASE64_ENCODE_CHUNK, safe.length);
    const slice = safe.subarray(offset, end);
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

export function decodeBase64(value: unknown, path: string): Uint8Array {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > MAX_BASE64_LENGTH ||
    value.length % 4 !== 0 ||
    !BASE64_PATTERN.test(value)
  ) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      `${path} must be base64.`,
      path
    );
  }
  let binary: string;
  try {
    binary = atob(value);
  } catch {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      `${path} must be base64.`,
      path
    );
  }
  const out = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    out[index] = binary.charCodeAt(index);
  }
  // Reject non-canonical trailing pad bits (e.g. "AB==" when canonical is "AA==").
  if (encodeBase64(out) !== value) {
    throw new CompositionError(
      'ATTESTATION_INVALID',
      `${path} must be canonical base64.`,
      path
    );
  }
  return out;
}

export function jsonText(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}
