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

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof ArrayBuffer) return true;
  try {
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
  if (
    typeof SharedArrayBuffer !== 'undefined' &&
    value instanceof SharedArrayBuffer
  ) {
    return true;
  }
  try {
    return typeof sharedArrayBufferByteLengthGetter.call(value) === 'number';
  } catch {
    return false;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof Uint8Array) return true;
  try {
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

function copyBytesOf(
  input: ArrayBufferLike | Uint8Array,
  label: string,
  maxBytes?: number
): Uint8Array {
  if (isUint8Array(input)) {
    if (isArrayBuffer(input.buffer)) {
      assertAttachedArrayBuffer(input.buffer, label);
    } else if (!isSharedArrayBuffer(input.buffer)) {
      throw new Error(`${label} must be a Uint8Array or ArrayBuffer.`);
    }
    if (maxBytes !== undefined && input.byteLength > maxBytes) {
      throw new Error(`${label} exceeds ${maxBytes} bytes.`);
    }
    return Uint8Array.from(input);
  }
  if (isArrayBuffer(input)) {
    assertAttachedArrayBuffer(input, label);
    if (maxBytes !== undefined && input.byteLength > maxBytes) {
      throw new Error(`${label} exceeds ${maxBytes} bytes.`);
    }
    return Uint8Array.from(new Uint8Array(input));
  }
  if (isSharedArrayBuffer(input)) {
    if (maxBytes !== undefined && input.byteLength > maxBytes) {
      throw new Error(`${label} exceeds ${maxBytes} bytes.`);
    }
    return Uint8Array.from(new Uint8Array(input));
  }
  throw new Error(`${label} must be a Uint8Array or ArrayBuffer.`);
}

function sha256Hex(input: Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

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

function isExoticObject(value: object): boolean {
  if (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof Error ||
    ArrayBuffer.isView(value) ||
    isArrayBuffer(value) ||
    isSharedArrayBuffer(value)
  ) {
    return true;
  }
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return true;
  } catch {
    return true;
  }
  return hasIntrinsicExoticBrand(value);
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
