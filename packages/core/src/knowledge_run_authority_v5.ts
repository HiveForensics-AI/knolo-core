import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  deserializeKnowledgeRunV1,
  serializeKnowledgeRunV1,
  type KnowledgeRunV1,
} from './knowledge_run_v5.js';

export type KnowledgeRunAuthorityEnvelopeV1 = {
  version: 1;
  issuer: string;
  subject: string;
  runId: Digest;
  runRoot: Digest;
  imageStateRoot: Digest;
  keyringRoot?: Digest;
  issuedAt: number;
  expiresAt: number;
  algorithm: string;
  keyId?: string;
  signature: Uint8Array;
};

export type KnowledgeRunAuthorityVerificationV1 = {
  valid: true;
  envelopeRoot: Digest;
  issuer: string;
  subject: string;
  runId: Digest;
  runRoot: Digest;
  imageStateRoot: Digest;
  keyringRoot?: Digest;
};

export type KnowledgeRunAuthorityVerificationOptionsV1 = {
  now: number;
  resolveKey: (principal: string, algorithm: string, keyId?: string) => Uint8Array | undefined;
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean;
  expectedKeyringRoot?: Digest;
};

export type KnowledgeRunAuthorityAsyncVerificationOptionsV1 = Omit<KnowledgeRunAuthorityVerificationOptionsV1, 'verifySignature'> & {
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean | Promise<boolean>;
};

export function runAuthorityPayloadV1(envelope: KnowledgeRunAuthorityEnvelopeV1): Uint8Array {
  const keyId = ownField(envelope, 'keyId');
  const keyringRoot = ownField(envelope, 'keyringRoot');
  return canonicalCbor({ algorithm: envelope.algorithm, expiresAt: envelope.expiresAt, imageStateRoot: envelope.imageStateRoot, issuedAt: envelope.issuedAt, issuer: envelope.issuer, ...(keyId === undefined ? {} : { keyId }), ...(keyringRoot === undefined ? {} : { keyringRoot }), runId: envelope.runId, runRoot: envelope.runRoot, subject: envelope.subject, version: envelope.version } as unknown as CborValue);
}

export function runAuthorityRootV1(envelope: KnowledgeRunAuthorityEnvelopeV1): Digest {
  return digestDomain('run-authority-envelope', canonicalCbor({ payload: runAuthorityPayloadV1(envelope), signature: envelope.signature } as unknown as CborValue));
}

export function verifyKnowledgeRunAuthorityV5(run: KnowledgeRunV1, envelope: KnowledgeRunAuthorityEnvelopeV1, options: KnowledgeRunAuthorityVerificationOptionsV1): KnowledgeRunAuthorityVerificationV1 {
  const verifiedOptions = validateOptions(options);
  const verifiedRun = snapshotVerifiedRun(run);
  const snapshot = validateAndSnapshotEnvelope(envelope, verifiedOptions.now);
  assertBinding(verifiedRun, snapshot, verifiedOptions.expectedKeyringRoot);
  const key = copyNonDetachedUint8Array(verifiedOptions.resolveKey(snapshot.issuer, snapshot.algorithm, snapshot.keyId));
  if (!key || key.length === 0) throw new Error('V5 run authority signature verification failed.');
  const payload = runAuthorityPayloadV1(snapshot);
  const verifiedResult = result(snapshot);
  const verified = verifiedOptions.verifySignature(snapshot.algorithm, key, payload, new Uint8Array(snapshot.signature));
  if (verified !== true) throw new Error('V5 run authority signature verification failed.');
  return verifiedResult;
}

export async function verifyKnowledgeRunAuthorityV5Async(run: KnowledgeRunV1, envelope: KnowledgeRunAuthorityEnvelopeV1, options: KnowledgeRunAuthorityAsyncVerificationOptionsV1): Promise<KnowledgeRunAuthorityVerificationV1> {
  const verifiedOptions = validateOptions(options);
  const verifiedRun = snapshotVerifiedRun(run);
  const snapshot = validateAndSnapshotEnvelope(envelope, verifiedOptions.now);
  assertBinding(verifiedRun, snapshot, verifiedOptions.expectedKeyringRoot);
  const key = copyNonDetachedUint8Array(verifiedOptions.resolveKey(snapshot.issuer, snapshot.algorithm, snapshot.keyId));
  if (!key || key.length === 0) throw new Error('V5 run authority signature verification failed.');
  const payload = runAuthorityPayloadV1(snapshot);
  const verifiedResult = result(snapshot);
  const verified = await verifiedOptions.verifySignature(snapshot.algorithm, key, payload, new Uint8Array(snapshot.signature));
  if (verified !== true) throw new Error('V5 run authority signature verification failed.');
  return verifiedResult;
}

function snapshotVerifiedRun(run: KnowledgeRunV1): KnowledgeRunV1 {
  return deserializeKnowledgeRunV1(serializeKnowledgeRunV1(run));
}

const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  try {
    if (!ArrayBuffer.isView(value)) return null;
    if (TYPED_ARRAY_TAG_BRAND && REFLECT_APPLY(TYPED_ARRAY_TAG_BRAND, value, []) !== 'Uint8Array') {
      return null;
    }
    const buffer = TYPED_ARRAY_BUFFER_GETTER
      ? (REFLECT_APPLY(TYPED_ARRAY_BUFFER_GETTER, value, []) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (ARRAY_BUFFER_DETACHED_GETTER) {
      try {
        if (REFLECT_APPLY(ARRAY_BUFFER_DETACHED_GETTER, buffer, []) === true) return null;
      } catch {
        /* SharedArrayBuffer */
      }
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET_GETTER, value, []))
      : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH_GETTER, value, []))
      : (value as Uint8Array).byteLength;
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buffer, byteOffset, byteLength));
    return copy;
  } catch {
    return null;
  }
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField<T extends object, K extends keyof T>(value: T, key: K): T[K] | undefined {
  return hasOwn(value, String(key)) ? value[key] : undefined;
}

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const NOOP_BRAND = (): void => {};
const WEAK_PROBE_BRAND: object = {};
const ERROR_IS_ERROR_BRAND = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const DATE_VALUE_OF_BRAND = Date.prototype.valueOf;
const MAP_HAS_BRAND = Map.prototype.has;
const SET_HAS_BRAND = Set.prototype.has;
const WEAK_MAP_HAS_BRAND = WeakMap.prototype.has;
const WEAK_SET_HAS_BRAND = WeakSet.prototype.has;
const WEAK_REF_DEREF_BRAND =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER_BRAND =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN_BRAND = Promise.prototype.then;
const REGEXP_SOURCE_BRAND = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_BRAND = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_BRAND = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_BRAND = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF_BRAND = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF_BRAND = Number.prototype.valueOf;
const STRING_VALUE_OF_BRAND = String.prototype.valueOf;
const SYMBOL_VALUE_OF_BRAND = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF_BRAND =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR_BRAND === 'function' && ERROR_IS_ERROR_BRAND(value)) {
    return true;
  }
  if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return true;
  if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return true;
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG_BRAND) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG_BRAND, value, []) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
  }
  const calls: Array<[Function | undefined, unknown[]]> = [
    [DATE_VALUE_OF_BRAND, []],
    [MAP_HAS_BRAND, [undefined]],
    [SET_HAS_BRAND, [undefined]],
    [WEAK_MAP_HAS_BRAND, [WEAK_PROBE_BRAND]],
    [WEAK_SET_HAS_BRAND, [WEAK_PROBE_BRAND]],
    [WEAK_REF_DEREF_BRAND, []],
    [FINALIZATION_REGISTRY_UNREGISTER_BRAND, [WEAK_PROBE_BRAND]],
    [PROMISE_THEN_BRAND, [NOOP_BRAND, NOOP_BRAND]],
    [REGEXP_SOURCE_BRAND, []],
    [ARRAY_BUFFER_BYTE_LENGTH_BRAND, []],
    [SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND, []],
    [DATA_VIEW_BYTE_LENGTH_BRAND, []],
    [BOOLEAN_VALUE_OF_BRAND, []],
    [NUMBER_VALUE_OF_BRAND, []],
    [STRING_VALUE_OF_BRAND, []],
    [SYMBOL_VALUE_OF_BRAND, []],
    [BIGINT_VALUE_OF_BRAND, []],
  ];
  for (const [fn, args] of calls) {
    if (!fn) continue;
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

function validateOptions<T extends KnowledgeRunAuthorityVerificationOptionsV1 | KnowledgeRunAuthorityAsyncVerificationOptionsV1>(options: T): {
  now: number;
  resolveKey: T['resolveKey'];
  verifySignature: T['verifySignature'];
  expectedKeyringRoot?: Digest;
} {
  if (!isPlainRecord(options)) {
    throw new Error('Malformed V5 run authority verification options.');
  }
  let hasNow: boolean;
  let now: unknown;
  let resolveKey: unknown;
  let verifySignature: unknown;
  let expectedKeyringRoot: unknown;
  try {
    hasNow = hasOwn(options, 'now');
    now = hasNow ? options.now : undefined;
    resolveKey = ownField(options, 'resolveKey');
    verifySignature = ownField(options, 'verifySignature');
    expectedKeyringRoot = ownField(options, 'expectedKeyringRoot');
  } catch {
    throw new Error('Malformed V5 run authority verification options.');
  }
  if (!hasNow || typeof resolveKey !== 'function' || typeof verifySignature !== 'function') {
    throw new Error('Malformed V5 run authority verification options.');
  }
  if (expectedKeyringRoot !== undefined && !isDigest(expectedKeyringRoot)) {
    throw new Error('Malformed V5 run authority verification options.');
  }
  return {
    now: now as number,
    resolveKey: resolveKey as T['resolveKey'],
    verifySignature: verifySignature as T['verifySignature'],
    expectedKeyringRoot,
  };
}

function validateAndSnapshotEnvelope(envelope: KnowledgeRunAuthorityEnvelopeV1, now: number): KnowledgeRunAuthorityEnvelopeV1 {
  if (!isPlainRecord(envelope)) throw new Error('Malformed or expired V5 run authority envelope.');
  let version: unknown;
  let issuer: unknown;
  let subject: unknown;
  let algorithm: unknown;
  let runId: unknown;
  let runRoot: unknown;
  let imageStateRoot: unknown;
  let keyringRoot: unknown;
  let keyId: unknown;
  let rawSignature: unknown;
  let issuedAt: unknown;
  let expiresAt: unknown;
  try {
    version = ownField(envelope, 'version');
    issuer = ownField(envelope, 'issuer');
    subject = ownField(envelope, 'subject');
    algorithm = ownField(envelope, 'algorithm');
    runId = ownField(envelope, 'runId');
    runRoot = ownField(envelope, 'runRoot');
    imageStateRoot = ownField(envelope, 'imageStateRoot');
    keyringRoot = ownField(envelope, 'keyringRoot');
    keyId = ownField(envelope, 'keyId');
    rawSignature = ownField(envelope, 'signature');
    issuedAt = ownField(envelope, 'issuedAt');
    expiresAt = ownField(envelope, 'expiresAt');
  } catch {
    throw new Error('Malformed or expired V5 run authority envelope.');
  }
  const signature = copyNonDetachedUint8Array(rawSignature);
  if (version !== 1 || !isNonBlankString(issuer) || !isNonBlankString(subject) || !isNonBlankString(algorithm) || !isDigest(runId) || !isDigest(runRoot) || !isDigest(imageStateRoot) || (keyringRoot !== undefined && !isDigest(keyringRoot)) || (keyId !== undefined && !isNonBlankString(keyId)) || !signature || signature.length === 0 || !isNonNegativeSafeInt(now) || !isNonNegativeSafeInt(issuedAt) || !isNonNegativeSafeInt(expiresAt) || issuedAt > now || now >= expiresAt) throw new Error('Malformed or expired V5 run authority envelope.');
  return {
    version: 1,
    issuer,
    subject,
    runId,
    runRoot,
    imageStateRoot,
    ...(keyringRoot === undefined ? {} : { keyringRoot }),
    issuedAt,
    expiresAt,
    algorithm,
    ...(keyId === undefined ? {} : { keyId }),
    signature,
  };
}

function assertBinding(run: KnowledgeRunV1, envelope: KnowledgeRunAuthorityEnvelopeV1, expectedKeyringRoot?: Digest): void {
  if (envelope.runId !== run.runId || envelope.runRoot !== run.runRoot || envelope.imageStateRoot !== run.imageStateRoot) throw new Error('V5 run authority binding mismatch.');
  if (ownField(envelope, 'keyringRoot') !== expectedKeyringRoot) throw new Error('V5 run authority keyring root mismatch.');
}

function result(envelope: KnowledgeRunAuthorityEnvelopeV1): KnowledgeRunAuthorityVerificationV1 {
  const keyringRoot = ownField(envelope, 'keyringRoot');
  return { valid: true, envelopeRoot: runAuthorityRootV1(envelope), issuer: envelope.issuer, subject: envelope.subject, runId: envelope.runId, runRoot: envelope.runRoot, imageStateRoot: envelope.imageStateRoot, ...(keyringRoot === undefined ? {} : { keyringRoot }) };
}
function isDigest(value: unknown): value is Digest { if (typeof value !== 'string') return false; try { digestBytes(value); return true; } catch { return false; } }

/**
 * The verifier refuses an envelope with such a field forever, so the signer
 * must not sign it. The time of the check is the start of the validity.
 */
export function assertRunAuthorityEnvelopeFields(envelope: KnowledgeRunAuthorityEnvelopeV1): void {
  const issuedAt = ownField(envelope, 'issuedAt');
  validateAndSnapshotEnvelope({ ...envelope, signature: new Uint8Array(1) }, isNonNegativeSafeInt(issuedAt) ? issuedAt : 0);
}
