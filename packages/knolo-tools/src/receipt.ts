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

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isAccessibleObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || isArraySafe(value)) return false;
  try {
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  try {
    if (value instanceof ArrayBuffer) return true;
    return typeof arrayBufferByteLengthGetter?.call(value) === 'number';
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !sharedArrayBufferByteLengthGetter ||
    !value ||
    typeof value !== 'object'
  ) {
    return false;
  }
  try {
    if (
      typeof SharedArrayBuffer !== 'undefined' &&
      value instanceof SharedArrayBuffer
    ) {
      return true;
    }
    return typeof sharedArrayBufferByteLengthGetter.call(value) === 'number';
  } catch {
    return false;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  try {
    if (value instanceof Uint8Array) return true;
    return typedArrayTagGetter?.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function assertAttachedArrayBuffer(buf: ArrayBuffer, label: string): void {
  try {
    arrayBufferSlice.call(buf, 0, 0);
  } catch {
    throw new Error(`${label} buffer is detached.`);
  }
}

const SAFE_KEY = /^[A-Za-z_$][A-Za-z0-9_$-]{0,63}$/;
const ANSI_ESCAPE = /\x1b\[[0-9;]*[A-Za-z]/g;

function describeValueType(value: unknown): string {
  if (value === null) return 'null';
  try {
    if (isArraySafe(value)) return 'array';
    if (typeof value !== 'object') return typeof value;
    if (value instanceof Date) return 'Date';
    if (value instanceof RegExp) return 'RegExp';
    if (value instanceof Map) return 'Map';
    if (value instanceof Set) return 'Set';
    if (value instanceof Error) return 'Error';
    if (ArrayBuffer.isView(value)) {
      const tag = Object.prototype.toString.call(value);
      return tag.startsWith('[object ') && tag.endsWith(']')
        ? tag.slice(8, -1)
        : 'ArrayBufferView';
    }
    if (isArrayBuffer(value)) return 'ArrayBuffer';
    if (isSharedArrayBuffer(value)) return 'SharedArrayBuffer';
    return 'object';
  } catch {
    return typeof value;
  }
}

function formatPathSegment(parent: string, key: string): string {
  if (SAFE_KEY.test(key)) {
    return parent ? `${parent}.${key}` : key;
  }
  const cleaned = key
    .replace(ANSI_ESCAPE, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .trim();
  const shown =
    cleaned.length === 0
      ? '(unprintable)'
      : cleaned.length > 48
        ? `${cleaned.slice(0, 48)}...`
        : cleaned;
  return `${parent}[${JSON.stringify(shown)}]`;
}

function copyBytesOf(
  input: ArrayBufferLike | Uint8Array,
  label: string,
  maxBytes?: number
): Uint8Array {
  if (isUint8Array(input)) {
    if (isArrayBuffer(input.buffer)) {
      assertAttachedArrayBuffer(input.buffer, label);
    } else if (!isSharedArrayBuffer(input.buffer)) {
      throw new Error(
        `${label} must be a Uint8Array or ArrayBuffer. Backing buffer is ${describeValueType(input.buffer)}.`
      );
    }
    if (maxBytes !== undefined && input.byteLength > maxBytes) {
      throw new Error(
        `${label} exceeds ${maxBytes} bytes (got ${input.byteLength} bytes).`
      );
    }
    return Uint8Array.from(input);
  }
  if (isArrayBuffer(input)) {
    assertAttachedArrayBuffer(input, label);
    if (maxBytes !== undefined && input.byteLength > maxBytes) {
      throw new Error(
        `${label} exceeds ${maxBytes} bytes (got ${input.byteLength} bytes).`
      );
    }
    return Uint8Array.from(new Uint8Array(input));
  }
  if (isSharedArrayBuffer(input)) {
    if (maxBytes !== undefined && input.byteLength > maxBytes) {
      throw new Error(
        `${label} exceeds ${maxBytes} bytes (got ${input.byteLength} bytes).`
      );
    }
    return Uint8Array.from(new Uint8Array(input));
  }
  throw new Error(
    `${label} must be a Uint8Array or ArrayBuffer. Got ${describeValueType(input)}.`
  );
}

function sha256Hex(input: Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return isAccessibleObject(value);
}

function isExoticObject(value: object): boolean {
  try {
    return (
      value instanceof Date ||
      value instanceof RegExp ||
      value instanceof Map ||
      value instanceof Set ||
      value instanceof Error ||
      ArrayBuffer.isView(value) ||
      isArrayBuffer(value) ||
      isSharedArrayBuffer(value)
    );
  } catch {
    return true;
  }
}

function snapshotJsonLike(
  value: unknown,
  seen: Set<object>,
  depth = 0,
  path = 'bundle'
): unknown {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error(
      `Raw receipt bundle exceeds maximum nesting depth. ${path} exceeds ${MAX_JSON_DEPTH} levels.`
    );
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
      throw new Error(
        `Knolo receipt bundle contains a non-finite number. ${path} is ${String(value)}.`
      );
    }
    return value;
  }
  if (
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint' ||
    typeof value !== 'object'
  ) {
    throw new Error(
      `Knolo receipt bundle contains a non-JSON value. ${path} has unsupported type ${typeof value}.`
    );
  }
  if (seen.has(value)) {
    throw new Error(
      `Knolo receipt bundle contains a circular reference. ${path} references an ancestor object.`
    );
  }
  seen.add(value);
  try {
    if (isArraySafe(value)) {
      const out: unknown[] = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        if (!hasOwn(value, i)) {
          throw new Error(
            `Knolo receipt bundle contains a sparse array. ${path}[${i}] is missing.`
          );
        }
        const itemPath = `${path}[${i}]`;
        const item = snapshotJsonLike(value[i], seen, depth + 1, itemPath);
        if (item === undefined) {
          throw new Error(
            `Knolo receipt bundle contains a non-JSON value. ${itemPath} is undefined.`
          );
        }
        out[i] = item;
      }
      return out;
    }
    if (!isAccessibleObject(value) || isExoticObject(value)) {
      throw new Error(
        `Knolo receipt bundle contains a non-plain object. ${path} must be a plain object, got ${describeValueType(value)}.`
      );
    }
    if (typeof (value as { toJSON?: unknown }).toJSON === 'function') {
      throw new Error(
        `Knolo receipt bundle contains a non-plain object. ${path} defines a custom toJSON() method.`
      );
    }
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
      const child = snapshotJsonLike(
        source[key],
        seen,
        depth + 1,
        formatPathSegment(path, key)
      );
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
    throw new Error(
      `Knolo receipt bundle must be an object with a pack. bundle must be an object, got ${describeValueType(bundle)}.`
    );
  }
  return snapshotJsonLike(bundle, new Set(), 0, 'bundle') as Record<
    string,
    unknown
  >;
}

function parseRawBundle(rawBytes: Uint8Array): Record<string, unknown> {
  if (rawBytes.byteLength > MAX_RAW_BUNDLE_BYTES) {
    throw new Error(
      `Raw receipt bundle exceeds ${MAX_RAW_BUNDLE_BYTES} bytes (got ${rawBytes.byteLength} bytes).`
    );
  }
  let text: string;
  try {
    text = utf8Decoder.decode(rawBytes);
  } catch {
    throw new Error(
      'Raw receipt bundle is not valid UTF-8 JSON. Invalid UTF-8 encoding.'
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      'Raw receipt bundle is not valid UTF-8 JSON. JSON parse failed.'
    );
  }
  if (!isRecord(parsed)) {
    throw new Error(
      `Raw receipt bundle must decode to a JSON object. Got ${describeValueType(parsed)}.`
    );
  }
  return parsed;
}

function findJsonMismatch(
  left: unknown,
  right: unknown,
  depth = 0,
  path = 'bundle'
): string | null {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error(
      `Raw receipt bundle exceeds maximum nesting depth. ${path} exceeds ${MAX_JSON_DEPTH} levels.`
    );
  }
  if (left === null || right === null) {
    return left === right
      ? null
      : `${path} type differs (raw ${describeValueType(left)} vs parsed ${describeValueType(right)}).`;
  }
  if (typeof left !== 'object' || typeof right !== 'object') {
    if (typeof left !== typeof right) {
      return `${path} type differs (raw ${describeValueType(left)} vs parsed ${describeValueType(right)}).`;
    }
    if (Object.is(left, right)) return null;
    if (left === 0 && right === 0) {
      return `${path} differs between -0 and 0.`;
    }
    return `${path} value differs.`;
  }
  if (isArraySafe(left) || isArraySafe(right)) {
    if (!isArraySafe(left) || !isArraySafe(right)) {
      return `${path} type differs (raw ${describeValueType(left)} vs parsed ${describeValueType(right)}).`;
    }
    if (left.length !== right.length) {
      return `${path} array length differs (raw ${left.length} vs parsed ${right.length}).`;
    }
    for (let index = 0; index < left.length; index += 1) {
      if (!hasOwn(left, index) || !hasOwn(right, index)) {
        return `${path}[${index}] is missing.`;
      }
      const diff = findJsonMismatch(
        left[index],
        right[index],
        depth + 1,
        `${path}[${index}]`
      );
      if (diff !== null) return diff;
    }
    return null;
  }
  if (!isRecord(left) || !isRecord(right)) {
    return `${path} type differs (raw ${describeValueType(left)} vs parsed ${describeValueType(right)}).`;
  }
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  for (const key of leftKeys) {
    if (!hasOwn(right, key)) {
      return `${formatPathSegment(path, key)} is present in raw bytes but missing from parsed bundle.`;
    }
  }
  for (const key of rightKeys) {
    if (!hasOwn(left, key)) {
      return `${formatPathSegment(path, key)} is present in parsed bundle but missing from raw bytes.`;
    }
  }
  for (const key of leftKeys) {
    const diff = findJsonMismatch(
      left[key],
      right[key],
      depth + 1,
      formatPathSegment(path, key)
    );
    if (diff !== null) return diff;
  }
  return null;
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
    throw new Error(
      `Knolo receipt bundle must be an object with a pack. pack must be an object, got ${describeValueType(packValue)}.`
    );
  }
  const byteSha256 = ownProperty(packValue, 'byteSha256');
  const stateRoot = ownProperty(packValue, 'stateRoot');
  const reference = ownProperty(packValue, 'reference');
  if (typeof byteSha256 !== 'string') {
    throw new Error(
      `Knolo receipt bundle pack pin is invalid. pack.byteSha256 must be a string, got ${describeValueType(byteSha256)}.`
    );
  }
  if (!HEX_64.test(byteSha256)) {
    throw new Error(
      'Knolo receipt bundle pack pin is invalid. pack.byteSha256 must be 64 lowercase hex characters.'
    );
  }
  if (typeof stateRoot !== 'string') {
    throw new Error(
      `Knolo receipt bundle pack pin is invalid. pack.stateRoot must be a string, got ${describeValueType(stateRoot)}.`
    );
  }
  if (!STATE_ROOT.test(stateRoot)) {
    throw new Error(
      'Knolo receipt bundle pack pin is invalid. pack.stateRoot must match "sha256-<64 lowercase hex>".'
    );
  }
  if (reference !== undefined) {
    if (typeof reference !== 'string') {
      throw new Error(
        `Knolo receipt bundle pack reference is invalid. pack.reference must be a string, got ${describeValueType(reference)}.`
      );
    }
    if (!PACK_REF.test(reference)) {
      throw new Error(
        'Knolo receipt bundle pack reference is invalid. pack.reference must match "<owner>/<name>@<version>".'
      );
    }
  }
  const rawBytes = copyBytesOf(
    rawBundle,
    'Raw receipt bundle',
    MAX_RAW_BUNDLE_BYTES
  );
  const parsedRaw = parseRawBundle(rawBytes);
  const mismatch = findJsonMismatch(parsedRaw, bundle);
  if (mismatch !== null) {
    throw new Error(
      `Raw receipt bundle bytes do not match the parsed bundle. ${mismatch}`
    );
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
