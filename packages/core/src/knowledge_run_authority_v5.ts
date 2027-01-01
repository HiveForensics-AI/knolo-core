import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import { verifyKnowledgeRunV1, type KnowledgeRunV1 } from './knowledge_run_v5.js';
import { copyNonDetachedUint8Array } from './utils/uint8_array.js';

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
  verifyKnowledgeRunV1(run);
  const snapshot = validateAndSnapshotEnvelope(envelope, verifiedOptions.now);
  assertBinding(run, snapshot, verifiedOptions.expectedKeyringRoot);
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
  verifyKnowledgeRunV1(run);
  const snapshot = validateAndSnapshotEnvelope(envelope, verifiedOptions.now);
  assertBinding(run, snapshot, verifiedOptions.expectedKeyringRoot);
  const key = copyNonDetachedUint8Array(verifiedOptions.resolveKey(snapshot.issuer, snapshot.algorithm, snapshot.keyId));
  if (!key || key.length === 0) throw new Error('V5 run authority signature verification failed.');
  const payload = runAuthorityPayloadV1(snapshot);
  const verifiedResult = result(snapshot);
  const verified = await verifiedOptions.verifySignature(snapshot.algorithm, key, payload, new Uint8Array(snapshot.signature));
  if (verified !== true) throw new Error('V5 run authority signature verification failed.');
  return verifiedResult;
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
  if (!isPlainRecord(options) || !hasOwn(options, 'now') || !hasOwn(options, 'resolveKey') || typeof options.resolveKey !== 'function' || !hasOwn(options, 'verifySignature') || typeof options.verifySignature !== 'function') {
    throw new Error('Malformed V5 run authority verification options.');
  }
  const expectedKeyringRoot = ownField(options, 'expectedKeyringRoot');
  if (expectedKeyringRoot !== undefined && !isDigest(expectedKeyringRoot)) {
    throw new Error('Malformed V5 run authority verification options.');
  }
  return {
    now: options.now as number,
    resolveKey: options.resolveKey as T['resolveKey'],
    verifySignature: options.verifySignature as T['verifySignature'],
    expectedKeyringRoot,
  };
}

const TEXT = 'must be a string that is not blank.';
const DIGEST = 'must be "sha256-" and 64 lowercase hex digits.';
const TIME = `must be a whole number from 0 to ${Number.MAX_SAFE_INTEGER}.`;

function envelopeError(reason: string): Error {
  return new Error(`Malformed or expired V5 run authority envelope. ${reason}`);
}

function validateAndSnapshotEnvelope(envelope: KnowledgeRunAuthorityEnvelopeV1, now: number): KnowledgeRunAuthorityEnvelopeV1 {
  if (!isPlainRecord(envelope)) throw envelopeError('It must be a plain object.');
  const version = ownField(envelope, 'version');
  const issuer = ownField(envelope, 'issuer');
  const subject = ownField(envelope, 'subject');
  const algorithm = ownField(envelope, 'algorithm');
  const runId = ownField(envelope, 'runId');
  const runRoot = ownField(envelope, 'runRoot');
  const imageStateRoot = ownField(envelope, 'imageStateRoot');
  const keyringRoot = ownField(envelope, 'keyringRoot');
  const keyId = ownField(envelope, 'keyId');
  const signature = copyNonDetachedUint8Array(ownField(envelope, 'signature'));
  const issuedAt = ownField(envelope, 'issuedAt');
  const expiresAt = ownField(envelope, 'expiresAt');
  if (version !== 1) throw envelopeError('version must be 1.');
  if (!isNonBlankString(issuer)) throw envelopeError(`issuer ${TEXT}`);
  if (!isNonBlankString(subject)) throw envelopeError(`subject ${TEXT}`);
  if (!isNonBlankString(algorithm)) throw envelopeError(`algorithm ${TEXT}`);
  if (!isDigest(runId)) throw envelopeError(`runId ${DIGEST}`);
  if (!isDigest(runRoot)) throw envelopeError(`runRoot ${DIGEST}`);
  if (!isDigest(imageStateRoot)) throw envelopeError(`imageStateRoot ${DIGEST}`);
  if (keyringRoot !== undefined && !isDigest(keyringRoot)) throw envelopeError(`keyringRoot ${DIGEST}`);
  if (keyId !== undefined && !isNonBlankString(keyId)) throw envelopeError(`keyId ${TEXT}`);
  if (!signature || signature.length === 0) {
    throw envelopeError('signature must be a Uint8Array that is not empty.');
  }
  if (!isNonNegativeSafeInt(now)) throw envelopeError(`now ${TIME}`);
  if (!isNonNegativeSafeInt(issuedAt)) throw envelopeError(`issuedAt ${TIME}`);
  if (!isNonNegativeSafeInt(expiresAt)) throw envelopeError(`expiresAt ${TIME}`);
  if (issuedAt > now || now >= expiresAt) {
    throw envelopeError(`It was issued at ${issuedAt} and expires at ${expiresAt}, and now is ${now}.`);
  }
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
