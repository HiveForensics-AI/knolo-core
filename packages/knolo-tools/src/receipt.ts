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

function isExoticObject(value: object): boolean {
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

/**
 * Version tag of the portable receipt bundle envelope written by
 * `knolo receipt export`. Mirrors `@knolo/core` and `@knolo/cli` so a host
 * adapter can build the same object without shelling out to the CLI.
 */
export const KNOLO_RECEIPT_BUNDLE_VERSION = 'knolo-receipt-bundle-v1';

const BUNDLE_QUERY_RECEIPT_VERSION = 'openclaw-knolo-query-v1';
const BUNDLE_EVIDENCE_RECEIPT_VERSION = 'knolo-mcp-evidence-receipt-v1';
const BUNDLE_QUERY_ID = /^qr_[a-f0-9]{24}$/;
const BUNDLE_EVIDENCE_ID = /^er_[a-f0-9]{24}$/;

/** Options for {@link buildReceiptBundle}. */
export type KnoloReceiptBundleBuildOptions = {
  /** Policy JSON committed by the image's `policyRoot`. */
  policy: KnoloReceiptBundleV1['policy'];
  /**
   * Principal bound in the bundle. A query receipt uses
   * `authorization.principal`; passing a different value here is an error.
   * An evidence receipt has no authorization record, so its principal must
   * be given here.
   */
  principal?: string;
  /** Optional `publisher/slug@version` reference for the pack. */
  reference?: string;
  /**
   * Omit `caller` and `recordDigest` from the receipt copy, as
   * `knolo receipt export --redact` does. The query text stays.
   */
  redact?: boolean;
};

/**
 * Build a portable `knolo-receipt-bundle-v1` envelope from a receipt record
 * written to `auditDir` by `@knolo/mcp` or `@knolo/tools`, using the same
 * envelope rules as `knolo receipt export` in `@knolo/cli`.
 *
 * Pure: it reads no file, contacts no network, and does not verify the
 * bundle against an image. Pass the result with the image bytes to
 * {@link citeReceiptBundle} or `verifyKnoloReceiptBundleV1` before trusting
 * it. A receipt is an integrity check. It does not mean a claim is proven.
 */
export function buildReceiptBundle(
  record: unknown,
  options: KnoloReceiptBundleBuildOptions
): KnoloReceiptBundleV1 {
  if (!isRecord(options)) {
    throw new Error('Receipt bundle options must be an object.');
  }
  const policy = ownProperty(options, 'policy');
  if (!isRecord(policy)) {
    throw new Error('Receipt bundle policy must be a JSON object.');
  }
  if (!isRecord(record)) {
    throw new Error('Receipt record must be a JSON object.');
  }
  const version = ownProperty(record, 'version');
  if (
    version !== BUNDLE_QUERY_RECEIPT_VERSION &&
    version !== BUNDLE_EVIDENCE_RECEIPT_VERSION
  ) {
    throw new Error('Unsupported receipt version.');
  }
  const idPattern =
    version === BUNDLE_QUERY_RECEIPT_VERSION
      ? BUNDLE_QUERY_ID
      : BUNDLE_EVIDENCE_ID;
  const receiptId = ownProperty(record, 'receiptId');
  if (typeof receiptId !== 'string' || !idPattern.test(receiptId)) {
    throw new Error('Receipt id is invalid.');
  }
  const byteSha256 = ownProperty(record, 'byteSha256');
  const stateRoot = ownProperty(record, 'stateRoot');
  if (typeof byteSha256 !== 'string' || !HEX_64.test(byteSha256)) {
    throw new Error('Receipt byte digest is invalid.');
  }
  if (typeof stateRoot !== 'string' || !STATE_ROOT.test(stateRoot)) {
    throw new Error('Receipt state root is invalid.');
  }
  const reference = ownProperty(options, 'reference');
  if (
    reference !== undefined &&
    (typeof reference !== 'string' || !PACK_REF.test(reference))
  ) {
    throw new Error(
      'Receipt bundle pack reference must be publisher/slug@version.'
    );
  }
  const redact = ownProperty(options, 'redact');
  if (redact !== undefined && typeof redact !== 'boolean') {
    throw new Error('Receipt bundle redact must be a boolean.');
  }
  const principalOption = ownProperty(options, 'principal');
  if (
    principalOption !== undefined &&
    (typeof principalOption !== 'string' || !principalOption.trim())
  ) {
    throw new Error('Receipt bundle principal must be a non-empty string.');
  }
  let principal: string;
  if (version === BUNDLE_QUERY_RECEIPT_VERSION) {
    const authorization = ownProperty(record, 'authorization');
    const authorizedPrincipal = isRecord(authorization)
      ? ownProperty(authorization, 'principal')
      : undefined;
    if (
      typeof authorizedPrincipal !== 'string' ||
      !authorizedPrincipal.trim()
    ) {
      throw new Error('Query receipt has no authorization principal.');
    }
    if (
      principalOption !== undefined &&
      principalOption !== authorizedPrincipal
    ) {
      throw new Error(
        'Query receipt principal does not match the supplied principal.'
      );
    }
    principal = authorizedPrincipal;
  } else {
    if (principalOption === undefined) {
      throw new Error('Evidence receipt bundle needs a principal.');
    }
    principal = principalOption;
  }
  return {
    version: KNOLO_RECEIPT_BUNDLE_VERSION,
    type: version,
    pack: {
      byteSha256,
      stateRoot,
      ...(reference === undefined ? {} : { reference }),
    },
    principal,
    policy: policy as KnoloReceiptBundleV1['policy'],
    redacted: redact === true ? { caller: true } : null,
    receipt:
      redact === true ? redactReceiptRecord(record) : copyReceiptRecord(record),
  };
}

function redactReceiptRecord(
  record: Record<string, unknown>
): Record<string, unknown> {
  return copyReceiptRecord(record, true);
}

function copyReceiptRecord(
  record: Record<string, unknown>,
  omitCaller = false
): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    if (omitCaller && (key === 'caller' || key === 'recordDigest')) {
      continue;
    }
    Object.defineProperty(copy, key, {
      value: record[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy;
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
