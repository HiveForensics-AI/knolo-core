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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayProto = OBJ_GET_PROTO(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayProto,
  'byteLength'
)?.get;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const dateValueOf = Date.prototype.valueOf;
const regExpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const weakRefDeref =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const finalizationRegistryUnregister =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const promiseThen = Promise.prototype.then;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const bigIntValueOf =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const errorIsError = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function hasInternalSlot(
  fn: ((...args: never[]) => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    REFLECT_APPLY(fn, value, []);
    return true;
  } catch {
    return false;
  }
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return Boolean(
    value &&
    typeof value === 'object' &&
    hasInternalSlot(arrayBufferByteLengthGetter, value)
  );
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  return Boolean(
    value &&
    typeof value === 'object' &&
    hasInternalSlot(sharedArrayBufferByteLengthGetter, value)
  );
}

function isDetachedArrayBuffer(buf: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    return Boolean(REFLECT_APPLY(arrayBufferDetachedGetter, buf, []));
  }
  try {
    REFLECT_APPLY(arrayBufferSlice, buf, [0, 0]);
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

function copyBytesOf(
  input: ArrayBufferLike | Uint8Array,
  label: string,
  maxBytes?: number
): Uint8Array {
  if (input && typeof input === 'object' && ArrayBuffer.isView(input)) {
    let tag: unknown;
    try {
      tag = typedArrayTagGetter
        ? REFLECT_APPLY(typedArrayTagGetter, input, [])
        : undefined;
    } catch {
      tag = undefined;
    }
    if (tag !== 'Uint8Array') {
      throw new Error(`${label} must be a Uint8Array or ArrayBuffer.`);
    }
    const buf = typedArrayBufferGetter
      ? (REFLECT_APPLY(typedArrayBufferGetter, input, []) as ArrayBufferLike)
      : input.buffer;
    if (isArrayBuffer(buf)) {
      assertAttachedArrayBuffer(buf, label);
    } else if (!isSharedArrayBuffer(buf)) {
      throw new Error(`${label} must be a Uint8Array or ArrayBuffer.`);
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(REFLECT_APPLY(typedArrayByteOffsetGetter, input, []))
      : input.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(REFLECT_APPLY(typedArrayByteLengthGetter, input, []))
      : input.byteLength;
    if (maxBytes !== undefined && byteLength > maxBytes) {
      throw new Error(`${label} exceeds ${maxBytes} bytes.`);
    }
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buf, byteOffset, byteLength));
    return copy;
  }
  if (isArrayBuffer(input)) {
    assertAttachedArrayBuffer(input, label);
    const byteLength = Number(
      REFLECT_APPLY(arrayBufferByteLengthGetter!, input, [])
    );
    if (maxBytes !== undefined && byteLength > maxBytes) {
      throw new Error(`${label} exceeds ${maxBytes} bytes.`);
    }
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(input, 0, byteLength));
    return copy;
  }
  if (isSharedArrayBuffer(input)) {
    const byteLength = Number(
      REFLECT_APPLY(sharedArrayBufferByteLengthGetter!, input, [])
    );
    if (maxBytes !== undefined && byteLength > maxBytes) {
      throw new Error(`${label} exceeds ${maxBytes} bytes.`);
    }
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(input, 0, byteLength));
    return copy;
  }
  throw new Error(`${label} must be a Uint8Array or ArrayBuffer.`);
}

function sha256Hex(input: Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return !isExoticObject(value);
  } catch {
    return false;
  }
}

function isExoticObject(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (typedArrayTagGetter) {
    try {
      if (REFLECT_APPLY(typedArrayTagGetter, value, []) !== undefined) {
        return true;
      }
    } catch {
      /* not TypedArray */
    }
  }
  if (hasInternalSlot(dataViewByteLengthGetter, value)) return true;
  if (isArrayBuffer(value) || isSharedArrayBuffer(value)) return true;
  if (hasInternalSlot(mapSizeGetter, value)) return true;
  if (hasInternalSlot(setSizeGetter, value)) return true;
  if (hasInternalSlot(dateValueOf, value)) return true;
  if (hasInternalSlot(regExpSourceGetter, value)) return true;
  if (hasInternalSlot(numberValueOf, value)) return true;
  if (hasInternalSlot(stringValueOf, value)) return true;
  if (hasInternalSlot(booleanValueOf, value)) return true;
  if (hasInternalSlot(symbolValueOf, value)) return true;
  if (hasInternalSlot(bigIntValueOf, value)) return true;
  try {
    REFLECT_APPLY(weakMapHas, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(weakSetHas, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  if (weakRefDeref) {
    try {
      REFLECT_APPLY(weakRefDeref, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (finalizationRegistryUnregister) {
    try {
      REFLECT_APPLY(finalizationRegistryUnregister, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  try {
    REFLECT_APPLY(promiseThen, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  try {
    if (errorIsError?.(value) || value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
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
      const len = value.length;
      if (!Number.isSafeInteger(len) || len < 0) {
        throw new Error('Knolo receipt bundle contains a malformed array.');
      }
      const out: unknown[] = new Array(len);
      for (let i = 0; i < len; i += 1) {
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
      !isRecord(value) ||
      typeof ownProperty(value, 'toJSON') === 'function' ||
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
