import { parseKiteCertificate, sameCertificate } from './certificate.js';
import { KiteError } from './errors.js';
import {
  createKiteSession,
  evaluateKiteSession,
  type KiteSession,
} from './session.js';
import type { KiteCertificate } from './types.js';

export type KiteVerification =
  | { ok: true; invarianceRoot: string; verdict: KiteCertificate['verdict'] }
  | { ok: false; code: string; message: string };

const hasOwn = Object.prototype.hasOwnProperty;
const reflectApply = Reflect.apply;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;

const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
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
function readOwnField(record: Record<string, unknown>, key: string): unknown {
  const desc = Object.getOwnPropertyDescriptor(record, key);
  if (!desc) return undefined;
  if (reflectApply(hasOwn, desc, ['value'])) return desc.value;
  if (typeof desc.get === 'function') {
    return reflectApply(desc.get, record, []);
  }
  return undefined;
}

function readBufferByteLength(buffer: unknown): number {
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      return reflectApply(ARRAY_BUFFER_BYTE_LENGTH, buffer, []) as number;
    } catch {
      // Not an ArrayBuffer; fall through to SharedArrayBuffer.
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    return reflectApply(SHARED_ARRAY_BUFFER_BYTE_LENGTH, buffer, []) as number;
  }
  throw new TypeError('unsupported buffer');
}

function copyBytes(
  buffer: ArrayBufferLike,
  byteOffset: number,
  byteLength: number
): Uint8Array {
  const view = new Uint8Array(buffer, byteOffset, byteLength);
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function snapshotValidBinaryImage(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH &&
    typeof TYPED_ARRAY_COPY_WITHIN === 'function'
  ) {
    try {
      if (reflectApply(TYPED_ARRAY_TO_STRING_TAG, value, []) === 'Uint8Array') {
        // ValidateTypedArray: rejects detached AND out-of-bounds views on resized buffers without invoking Symbol.species.
        reflectApply(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
        const buffer = reflectApply(
          TYPED_ARRAY_BUFFER,
          value,
          []
        ) as ArrayBufferLike;
        const bufferByteLength = readBufferByteLength(buffer);
        const byteOffset = reflectApply(
          TYPED_ARRAY_BYTE_OFFSET,
          value,
          []
        ) as number;
        const byteLength = reflectApply(
          TYPED_ARRAY_BYTE_LENGTH,
          value,
          []
        ) as number;
        if (
          !Number.isSafeInteger(bufferByteLength) ||
          !Number.isSafeInteger(byteOffset) ||
          !Number.isSafeInteger(byteLength) ||
          Object.is(bufferByteLength, -0) ||
          Object.is(byteOffset, -0) ||
          Object.is(byteLength, -0) ||
          bufferByteLength < 0 ||
          byteOffset < 0 ||
          byteLength < 0 ||
          byteOffset + byteLength > bufferByteLength
        ) {
          return null;
        }
        // The Uint8Array constructor re-validates bounds natively for both ArrayBuffer and SharedArrayBuffer.
        return copyBytes(buffer, byteOffset, byteLength);
      }
    } catch {
      // Not a valid non-detached Uint8Array.
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const byteLength = reflectApply(
        ARRAY_BUFFER_BYTE_LENGTH,
        value,
        []
      ) as number;
      if (!Number.isSafeInteger(byteLength) || Object.is(byteLength, -0) || byteLength < 0) {
        return null;
      }
      return copyBytes(value as ArrayBuffer, 0, byteLength);
    } catch {
      // Not a valid non-detached ArrayBuffer.
    }
  }
  return null;
}

function normalizeVerificationError(error: unknown): {
  ok: false;
  code: string;
  message: string;
} {
  try {
    if (error && typeof error === 'object') {
      const isKite = error instanceof KiteError;
      const isErr = isKite || error instanceof Error;
      const record = error as { code?: unknown; message?: unknown };
      const code = isKite ? record.code : undefined;
      const message = isErr ? record.message : undefined;
      if (
        isKite &&
        typeof code === 'string' &&
        code.length > 0 &&
        typeof message === 'string'
      ) {
        return { ok: false, code, message };
      }
      if (isErr && typeof message === 'string' && message.length > 0) {
        return {
          ok: false,
          code: 'KITE_CERTIFICATE_MISMATCH',
          message,
        };
      }
    }
  } catch {
    // Fall through to safe default.
  }
  return {
    ok: false,
    code: 'KITE_CERTIFICATE_MISMATCH',
    message: 'Certificate verification failed.',
  };
}

export async function verifyKiteCertificate(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  contract: unknown;
  rules: unknown;
  completeness?: unknown;
  changes?: unknown;
  bounds?: unknown;
  question?: string;
  asOf?: string | null;
  certificate: unknown;
}): Promise<KiteVerification> {
  try {
    if (!isPlainRecord(input)) {
      return {
        ok: false,
        code: 'KITE_CERTIFICATE_MISMATCH',
        message: 'Verification input must be an object.',
      };
    }
    const record = input;
    const question = readOwnField(record, 'question');
    if (question !== undefined && typeof question !== 'string') {
      return {
        ok: false,
        code: 'KITE_CONTRACT_INVALID',
        message: 'Question must be a string.',
      };
    }
    const image = snapshotValidBinaryImage(readOwnField(record, 'image'));
    if (!image) {
      return {
        ok: false,
        code: 'KITE_IMAGE_INVALID',
        message: 'Image must be a Uint8Array or ArrayBuffer.',
      };
    }
    const claimed = parseKiteCertificate(readOwnField(record, 'certificate'));
    const session: KiteSession = createKiteSession({
      image,
      graph: readOwnField(record, 'graph'),
      contract: readOwnField(record, 'contract'),
      rules: readOwnField(record, 'rules'),
      completeness: readOwnField(record, 'completeness'),
      changes: readOwnField(record, 'changes'),
      bounds: readOwnField(record, 'bounds'),
    });
    const fresh = await evaluateKiteSession(session, {
      question,
      asOf: readOwnField(record, 'asOf') as string | null | undefined,
    });
    if (!fresh.certificate) {
      return {
        ok: false,
        code: 'KITE_CERTIFICATE_MISMATCH',
        message: 'An unfinished search is not a certificate.',
      };
    }
    if (!sameCertificate(fresh.certificate, claimed)) {
      return {
        ok: false,
        code: 'KITE_CERTIFICATE_MISMATCH',
        message: 'Certificate does not match a fresh derivation.',
      };
    }
    return {
      ok: true,
      invarianceRoot: fresh.certificate.invarianceRoot,
      verdict: fresh.certificate.verdict,
    };
  } catch (error) {
    return normalizeVerificationError(error);
  }
}
