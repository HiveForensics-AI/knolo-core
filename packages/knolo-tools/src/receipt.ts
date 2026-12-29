import { createHash } from 'node:crypto';

import {
  verifyKnoloReceiptBundleV1,
  type KnoloReceiptBundleReportV1,
  type KnoloReceiptBundleV1,
} from '@knolo/core';

/**
 * Version tag of the portable answer object produced by {@link citeReceiptBundle}.
 * Mirrors `knolo receipt cite` in @knolo/cli so adapters can emit the same shape.
 */
export const KNOLO_VERIFIED_ANSWER_VERSION = 'knolo-verified-answer-v1';

/** A `knolo-verified-answer-v1` object: a verified bundle pinned to its pack. */
export type KnoloVerifiedAnswerV1 = {
  version: typeof KNOLO_VERIFIED_ANSWER_VERSION;
  bundleSha256: `sha256-${string}`;
  pack: {
    byteSha256: string;
    stateRoot: string;
    reference?: string;
  };
};

/** Result of verifying a bundle and citing it: the report plus the answer. */
export type KnoloReceiptBundleCitation = {
  report: KnoloReceiptBundleReportV1;
  answer: KnoloVerifiedAnswerV1;
};

const HEX_64 = /^[a-f0-9]{64}$/;
const STATE_ROOT = /^sha256-[a-f0-9]{64}$/;
const PACK_REF = /^[a-z0-9-]+\/[a-z0-9-]+@[^@\s]+$/;
const MAX_JSON_DEPTH = 64;
const MAX_RAW_BUNDLE_BYTES = 16 * 1024 * 1024;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

const REFLECT_APPLY = Reflect.apply;
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError ===
  'function'
    ? (Error as unknown as { isError: (v: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const ARRAY_BUFFER_SLICE = ArrayBuffer.prototype.slice;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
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
const TYPED_ARRAY_SET = TYPED_ARRAY_PROTO.set as (
  array: ArrayLike<number>,
  offset?: number
) => void;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function readArrayBufferByteLength(value: unknown): number | null {
  if (!value || typeof value !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH) {
    return null;
  }
  try {
    const length = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
    return typeof length === 'number' ? length : null;
  } catch {
    return null;
  }
}

function readSharedArrayBufferByteLength(value: unknown): number | null {
  if (!value || typeof value !== 'object' || !SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    return null;
  }
  try {
    const length = REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
    return typeof length === 'number' ? length : null;
  } catch {
    return null;
  }
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return readArrayBufferByteLength(value) !== null;
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  return readSharedArrayBufferByteLength(value) !== null;
}

function isDetachedArrayBuffer(buf: ArrayBuffer): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buf, []));
    } catch {
      return true;
    }
  }
  try {
    REFLECT_APPLY(ARRAY_BUFFER_SLICE, buf, [0, 0]);
    return false;
  } catch {
    return true;
  }
}

function assertAttachedArrayBuffer(buf: ArrayBuffer, label: string): void {
  if (isDetachedArrayBuffer(buf)) {
    throw new Error(`${label} buffer is detached.`);
  }
}

function snapshotUint8Array(
  input: unknown,
  label: string,
  maxBytes?: number
): Uint8Array | null {
  if (
    !input ||
    typeof input !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return null;
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, input, []);
  } catch {
    return null;
  }
  if (tag !== 'Uint8Array') {
    return null;
  }
  const buffer = REFLECT_APPLY(
    TYPED_ARRAY_BUFFER,
    input,
    []
  ) as ArrayBufferLike;
  if (isArrayBuffer(buffer)) {
    assertAttachedArrayBuffer(buffer, label);
  } else if (!isSharedArrayBuffer(buffer)) {
    throw new Error(`${label} must be a Uint8Array or ArrayBuffer.`);
  }
  const byteOffset = REFLECT_APPLY(
    TYPED_ARRAY_BYTE_OFFSET,
    input,
    []
  ) as number;
  const byteLength = REFLECT_APPLY(
    TYPED_ARRAY_BYTE_LENGTH,
    input,
    []
  ) as number;
  if (maxBytes !== undefined && byteLength > maxBytes) {
    throw new Error(`${label} exceeds ${maxBytes} bytes.`);
  }
  const copy = new Uint8Array(byteLength);
  REFLECT_APPLY(TYPED_ARRAY_SET, copy, [
    new Uint8Array(buffer, byteOffset, byteLength),
  ]);
  return copy;
}

function copyBytesOf(
  input: ArrayBufferLike | Uint8Array,
  label: string,
  maxBytes?: number
): Uint8Array {
  const fromUint8 = snapshotUint8Array(input, label, maxBytes);
  if (fromUint8 !== null) {
    return fromUint8;
  }
  const abLength = readArrayBufferByteLength(input);
  if (abLength !== null) {
    assertAttachedArrayBuffer(input as ArrayBuffer, label);
    if (maxBytes !== undefined && abLength > maxBytes) {
      throw new Error(`${label} exceeds ${maxBytes} bytes.`);
    }
    const copy = new Uint8Array(abLength);
    REFLECT_APPLY(TYPED_ARRAY_SET, copy, [
      new Uint8Array(input as ArrayBuffer, 0, abLength),
    ]);
    return copy;
  }
  const sabLength = readSharedArrayBufferByteLength(input);
  if (sabLength !== null) {
    if (maxBytes !== undefined && sabLength > maxBytes) {
      throw new Error(`${label} exceeds ${maxBytes} bytes.`);
    }
    const copy = new Uint8Array(sabLength);
    REFLECT_APPLY(TYPED_ARRAY_SET, copy, [
      new Uint8Array(input as SharedArrayBuffer, 0, sabLength),
    ]);
    return copy;
  }
  throw new Error(`${label} must be a Uint8Array or ArrayBuffer.`);
}

function sha256Hex(input: Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isExoticObject(value: object): boolean {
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
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      // not a RegExp
    }
  }
  if (isArrayBuffer(value) || isSharedArrayBuffer(value)) {
    return true;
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
      // ignore
    }
  }
  if (value instanceof Error) return true;
  try {
    const tag = REFLECT_APPLY(OBJ_TO_STRING, value, []);
    if (tag === '[object Error]' || tag === '[object Arguments]') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function snapshotJsonLike(
  value: unknown,
  seen: Set<object>,
  depth = 0
): unknown {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('Raw receipt bundle exceeds maximum nesting depth.');
  }
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Knolo receipt bundle contains a non-finite number.');
    }
    return value;
  }
  if (
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint' ||
    typeof value !== 'object'
  ) {
    throw new Error('Knolo receipt bundle contains a non-JSON value.');
  }
  if (seen.has(value)) {
    throw new Error('Knolo receipt bundle contains a circular reference.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: unknown[] = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        if (!hasOwn(value, i)) {
          throw new Error('Knolo receipt bundle contains a sparse array.');
        }
        const item = snapshotJsonLike(value[i], seen, depth + 1);
        if (item === undefined) {
          throw new Error('Knolo receipt bundle contains a non-JSON value.');
        }
        out[i] = item;
      }
      return out;
    }
    if (
      isExoticObject(value) ||
      typeof (value as { toJSON?: unknown }).toJSON === 'function'
    ) {
      throw new Error('Knolo receipt bundle contains a non-plain object.');
    }
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
      const child = snapshotJsonLike(source[key], seen, depth + 1);
      if (child !== undefined) {
        Object.defineProperty(out, key, {
          value: child,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function snapshotBundleObject(bundle: unknown): Record<string, unknown> {
  if (!isRecord(bundle)) {
    throw new Error('Knolo receipt bundle must be an object with a pack.');
  }
  return snapshotJsonLike(bundle, new Set(), 0) as Record<string, unknown>;
}

function parseRawBundle(rawBytes: Uint8Array): Record<string, unknown> {
  if (rawBytes.byteLength > MAX_RAW_BUNDLE_BYTES) {
    throw new Error(
      `Raw receipt bundle exceeds ${MAX_RAW_BUNDLE_BYTES} bytes.`
    );
  }
  let text: string;
  try {
    text = utf8Decoder.decode(rawBytes);
  } catch {
    throw new Error('Raw receipt bundle is not valid UTF-8 JSON.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Raw receipt bundle is not valid UTF-8 JSON.');
  }
  if (!isRecord(parsed)) {
    throw new Error('Raw receipt bundle must decode to a JSON object.');
  }
  return parsed;
}

function sameJsonValue(left: unknown, right: unknown, depth = 0): boolean {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('Raw receipt bundle exceeds maximum nesting depth.');
  }
  if (left === null || right === null) return left === right;
  if (typeof left !== 'object' || typeof right !== 'object') {
    return typeof left === typeof right && Object.is(left, right);
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) return false;
    if (left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (!hasOwn(left, index) || !hasOwn(right, index)) return false;
      if (!sameJsonValue(left[index], right[index], depth + 1)) return false;
    }
    return true;
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  for (const key of leftKeys) {
    if (!hasOwn(right, key)) {
      return false;
    }
    if (!sameJsonValue(left[key], right[key], depth + 1)) return false;
  }
  return true;
}

/**
 * Verify a portable receipt bundle against image bytes and produce a
 * `knolo-verified-answer-v1` object. Throws on any mismatch, including when
 * `rawBundle` does not decode to the verified `bundle`; nothing is returned
 * unless both verification and raw-bytes binding succeed.
 *
 * @param bundle     Parsed `knolo-receipt-bundle-v1` object.
 * @param imageBytes The Knowledge Image V5 bytes the bundle pins.
 * @param rawBundle  The exact bytes of `bundle` as read from disk. Its SHA-256
 *                   becomes `answer.bundleSha256`; it must decode as UTF-8 JSON
 *                   matching `bundle`.
 */
export function citeReceiptBundle(
  bundle: KnoloReceiptBundleV1,
  imageBytes: ArrayBufferLike | Uint8Array,
  rawBundle: ArrayBufferLike | Uint8Array
): KnoloReceiptBundleCitation {
  const snapBundle = snapshotBundleObject(bundle);
  const copiedImage = copyBytesOf(imageBytes, 'Image');
  const report = verifyKnoloReceiptBundleV1(snapBundle, copiedImage);
  const answer = buildVerifiedAnswerFromSnapshot(snapBundle, rawBundle);
  return { report, answer };
}

/**
 * Build the `knolo-verified-answer-v1` object for a bundle whose verification
 * has already succeeded. Pure: it does not re-verify against the image, so
 * only call it after {@link citeReceiptBundle} or `verifyKnoloReceiptBundleV1`
 * has returned ok. Validates that `rawBundle` decodes as UTF-8 JSON matching
 * `bundle` before hashing its exact bytes into `bundleSha256`.
 */
export function buildVerifiedAnswer(
  bundle: KnoloReceiptBundleV1,
  rawBundle: ArrayBufferLike | Uint8Array
): KnoloVerifiedAnswerV1 {
  const snapBundle = snapshotBundleObject(bundle);
  return buildVerifiedAnswerFromSnapshot(snapBundle, rawBundle);
}

function buildVerifiedAnswerFromSnapshot(
  bundle: Record<string, unknown>,
  rawBundle: ArrayBufferLike | Uint8Array
): KnoloVerifiedAnswerV1 {
  const packValue = ownProperty(bundle, 'pack');
  if (!isRecord(packValue)) {
    throw new Error('Knolo receipt bundle must be an object with a pack.');
  }
  const byteSha256 = ownProperty(packValue, 'byteSha256');
  const stateRoot = ownProperty(packValue, 'stateRoot');
  const reference = ownProperty(packValue, 'reference');
  if (
    typeof byteSha256 !== 'string' ||
    !HEX_64.test(byteSha256) ||
    typeof stateRoot !== 'string' ||
    !STATE_ROOT.test(stateRoot)
  ) {
    throw new Error('Knolo receipt bundle pack pin is invalid.');
  }
  if (
    reference !== undefined &&
    (typeof reference !== 'string' || !PACK_REF.test(reference))
  ) {
    throw new Error('Knolo receipt bundle pack reference is invalid.');
  }
  const rawBytes = copyBytesOf(
    rawBundle,
    'Raw receipt bundle',
    MAX_RAW_BUNDLE_BYTES
  );
  const parsedRaw = parseRawBundle(rawBytes);
  if (!sameJsonValue(parsedRaw, bundle)) {
    throw new Error('Raw receipt bundle bytes do not match the parsed bundle.');
  }
  return {
    version: KNOLO_VERIFIED_ANSWER_VERSION,
    bundleSha256: `sha256-${sha256Hex(rawBytes)}`,
    pack: {
      byteSha256,
      stateRoot,
      ...(reference !== undefined ? { reference } : {}),
    },
  };
}
