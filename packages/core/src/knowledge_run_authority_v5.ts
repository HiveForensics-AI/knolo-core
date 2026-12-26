import {
  V5_MAX_CBOR_DEPTH,
  canonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  verifyKnowledgeRunV1,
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
  resolveKey: (
    principal: string,
    algorithm: string,
    keyId?: string
  ) => Uint8Array | undefined;
  verifySignature: (
    algorithm: string,
    key: Uint8Array,
    message: Uint8Array,
    signature: Uint8Array
  ) => boolean;
  expectedKeyringRoot?: Digest;
};

export type KnowledgeRunAuthorityAsyncVerificationOptionsV1 = Omit<
  KnowledgeRunAuthorityVerificationOptionsV1,
  'verifySignature'
> & {
  verifySignature: (
    algorithm: string,
    key: Uint8Array,
    message: Uint8Array,
    signature: Uint8Array
  ) => boolean | Promise<boolean>;
};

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
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TAG_BRAND = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const UINT8_ARRAY_SET = Uint8Array.prototype.set;
const BOOLEAN_VALUE_OF_BRAND = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF_BRAND = Number.prototype.valueOf;
const STRING_VALUE_OF_BRAND = String.prototype.valueOf;
const SYMBOL_VALUE_OF_BRAND = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF_BRAND =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;

function snapshotUint8Array(value: unknown): Uint8Array | null {
  if (
    !value ||
    typeof value !== 'object' ||
    !TYPED_ARRAY_TAG_BRAND ||
    !TYPED_ARRAY_BUFFER_GETTER ||
    !TYPED_ARRAY_BYTE_OFFSET_GETTER ||
    !TYPED_ARRAY_BYTE_LENGTH_GETTER
  ) {
    return null;
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TAG_BRAND, value, []);
  } catch {
    return null;
  }
  if (tag !== 'Uint8Array') return null;

  let buffer: ArrayBufferLike;
  let byteOffset: number;
  let byteLength: number;
  try {
    buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER_GETTER,
      value,
      []
    ) as ArrayBufferLike;
    byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET_GETTER,
      value,
      []
    ) as number;
    byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH_GETTER,
      value,
      []
    ) as number;
  } catch {
    return null;
  }

  let bufferByteLength: number | undefined;
  if (ARRAY_BUFFER_BYTE_LENGTH_BRAND) {
    try {
      bufferByteLength = REFLECT_APPLY(
        ARRAY_BUFFER_BYTE_LENGTH_BRAND,
        buffer,
        []
      ) as number;
    } catch {
      bufferByteLength = undefined;
    }
  }
  if (bufferByteLength === undefined && SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND) {
    try {
      bufferByteLength = REFLECT_APPLY(
        SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND,
        buffer,
        []
      ) as number;
    } catch {
      bufferByteLength = undefined;
    }
  }
  if (
    bufferByteLength === undefined ||
    !isNonNegativeSafeInt(byteOffset) ||
    !isNonNegativeSafeInt(byteLength) ||
    byteOffset + byteLength > bufferByteLength
  ) {
    return null;
  }

  try {
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    REFLECT_APPLY(UINT8_ARRAY_SET, copy, [view]);
    return copy;
  } catch {
    return null;
  }
}

function encodeEnvelopePayload(
  fields: Omit<KnowledgeRunAuthorityEnvelopeV1, 'signature'>
): Uint8Array {
  return canonicalCbor({
    algorithm: fields.algorithm,
    expiresAt: fields.expiresAt,
    imageStateRoot: fields.imageStateRoot,
    issuedAt: fields.issuedAt,
    issuer: fields.issuer,
    ...(fields.keyId === undefined ? {} : { keyId: fields.keyId }),
    ...(fields.keyringRoot === undefined
      ? {}
      : { keyringRoot: fields.keyringRoot }),
    runId: fields.runId,
    runRoot: fields.runRoot,
    subject: fields.subject,
    version: fields.version,
  } as unknown as CborValue);
}

function snapshotPayloadFields(
  envelope: KnowledgeRunAuthorityEnvelopeV1
): Omit<KnowledgeRunAuthorityEnvelopeV1, 'signature'> {
  if (!isPlainRecord(envelope)) {
    throw new Error('Malformed or expired V5 run authority envelope.');
  }
  const keyId = ownField(envelope, 'keyId');
  const keyringRoot = ownField(envelope, 'keyringRoot');
  return {
    algorithm: ownField(envelope, 'algorithm') as string,
    expiresAt: ownField(envelope, 'expiresAt') as number,
    imageStateRoot: ownField(envelope, 'imageStateRoot') as Digest,
    issuedAt: ownField(envelope, 'issuedAt') as number,
    issuer: ownField(envelope, 'issuer') as string,
    ...(keyId === undefined ? {} : { keyId }),
    ...(keyringRoot === undefined ? {} : { keyringRoot }),
    runId: ownField(envelope, 'runId') as Digest,
    runRoot: ownField(envelope, 'runRoot') as Digest,
    subject: ownField(envelope, 'subject') as string,
    version: ownField(envelope, 'version') as 1,
  };
}

export function runAuthorityPayloadV1(
  envelope: KnowledgeRunAuthorityEnvelopeV1
): Uint8Array {
  return encodeEnvelopePayload(snapshotPayloadFields(envelope));
}

export function runAuthorityRootV1(
  envelope: KnowledgeRunAuthorityEnvelopeV1
): Digest {
  const fields = snapshotPayloadFields(envelope);
  const signature = snapshotUint8Array(ownField(envelope, 'signature'));
  if (!signature) {
    throw new Error('Malformed or expired V5 run authority envelope.');
  }
  return digestDomain(
    'run-authority-envelope',
    canonicalCbor({
      payload: encodeEnvelopePayload(fields),
      signature,
    } as unknown as CborValue)
  );
}

export function verifyKnowledgeRunAuthorityV5(
  run: KnowledgeRunV1,
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  options: KnowledgeRunAuthorityVerificationOptionsV1
): KnowledgeRunAuthorityVerificationV1 {
  const verifiedOptions = validateOptions(options);
  const runSnapshot = snapshotRun(run);
  verifyKnowledgeRunV1(runSnapshot);
  const snapshot = validateAndSnapshotEnvelope(envelope, verifiedOptions.now);
  assertBinding(runSnapshot, snapshot, verifiedOptions.expectedKeyringRoot);
  const rawKey = verifiedOptions.resolveKey(
    snapshot.issuer,
    snapshot.algorithm,
    snapshot.keyId
  );
  const key = snapshotUint8Array(rawKey);
  if (!key || key.length === 0) {
    throw new Error('V5 run authority signature verification failed.');
  }
  const payload = encodeEnvelopePayload(snapshot);
  const verifiedResult = result(snapshot, payload);
  const verified = verifiedOptions.verifySignature(
    snapshot.algorithm,
    key,
    payload,
    new Uint8Array(snapshot.signature)
  );
  if (verified !== true) {
    throw new Error('V5 run authority signature verification failed.');
  }
  return verifiedResult;
}

export async function verifyKnowledgeRunAuthorityV5Async(
  run: KnowledgeRunV1,
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  options: KnowledgeRunAuthorityAsyncVerificationOptionsV1
): Promise<KnowledgeRunAuthorityVerificationV1> {
  const verifiedOptions = validateOptions(options);
  const runSnapshot = snapshotRun(run);
  verifyKnowledgeRunV1(runSnapshot);
  const snapshot = validateAndSnapshotEnvelope(envelope, verifiedOptions.now);
  assertBinding(runSnapshot, snapshot, verifiedOptions.expectedKeyringRoot);
  const rawKey = verifiedOptions.resolveKey(
    snapshot.issuer,
    snapshot.algorithm,
    snapshot.keyId
  );
  const key = snapshotUint8Array(rawKey);
  if (!key || key.length === 0) {
    throw new Error('V5 run authority signature verification failed.');
  }
  const payload = encodeEnvelopePayload(snapshot);
  const verifiedResult = result(snapshot, payload);
  const verified = await verifiedOptions.verifySignature(
    snapshot.algorithm,
    key,
    payload,
    new Uint8Array(snapshot.signature)
  );
  if (verified !== true) {
    throw new Error('V5 run authority signature verification failed.');
  }
  return verifiedResult;
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(OBJ_HAS_OWN, value, [key]);
}

function ownField<T extends object, K extends keyof T>(
  value: T,
  key: K
): T[K] | undefined {
  return hasOwn(value, String(key)) ? value[key] : undefined;
}

function hasIntrinsicExoticBrand(value: object): boolean {
  if (
    typeof ERROR_IS_ERROR_BRAND === 'function' &&
    ERROR_IS_ERROR_BRAND(value)
  ) {
    return true;
  }
  if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return true;
  if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
    return true;
  }
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG_BRAND) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG_BRAND, value, []) !== undefined) {
        return true;
      }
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
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function snapshotRunValue(
  value: unknown,
  seen: Set<object>,
  depth: number
): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  const bytes = snapshotUint8Array(value);
  if (bytes !== null) return bytes;
  if (depth > V5_MAX_CBOR_DEPTH) {
    throw new Error('Malformed V5 durable run.');
  }
  if (seen.has(value)) {
    throw new Error('Malformed V5 durable run.');
  }
  seen.add(value);
  try {
    let isArr: boolean;
    try {
      isArr = Array.isArray(value);
    } catch {
      throw new Error('Malformed V5 durable run.');
    }
    if (isArr) {
      const arr = value as unknown[];
      const out: unknown[] = new Array(arr.length);
      for (let i = 0; i < arr.length; i += 1) {
        if (!hasOwn(arr, i)) {
          throw new Error('Malformed V5 durable run.');
        }
        out[i] = snapshotRunValue(arr[i], seen, depth + 1);
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      let proto: unknown;
      try {
        proto = OBJ_GET_PROTOTYPE_OF(value);
      } catch {
        throw new Error('Malformed V5 durable run.');
      }
      if (proto !== Object.prototype && proto !== null) {
        return value;
      }
      throw new Error('Malformed V5 durable run.');
    }
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
      Object.defineProperty(out, key, {
        value: snapshotRunValue(source[key], seen, depth + 1),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function snapshotRun(run: unknown): KnowledgeRunV1 {
  if (!isPlainRecord(run)) {
    throw new Error('Malformed V5 durable run.');
  }
  return snapshotRunValue(run, new Set(), 0) as KnowledgeRunV1;
}

function validateOptions<
  T extends
    | KnowledgeRunAuthorityVerificationOptionsV1
    | KnowledgeRunAuthorityAsyncVerificationOptionsV1,
>(
  options: T
): {
  now: number;
  resolveKey: T['resolveKey'];
  verifySignature: T['verifySignature'];
  expectedKeyringRoot?: Digest;
} {
  if (!isPlainRecord(options) || !hasOwn(options, 'now')) {
    throw new Error('Malformed V5 run authority verification options.');
  }
  const now = ownField(options, 'now');
  const resolveKey = ownField(options, 'resolveKey');
  const verifySignature = ownField(options, 'verifySignature');
  const expectedKeyringRoot = ownField(options, 'expectedKeyringRoot');
  if (
    typeof resolveKey !== 'function' ||
    typeof verifySignature !== 'function' ||
    (expectedKeyringRoot !== undefined && !isDigest(expectedKeyringRoot))
  ) {
    throw new Error('Malformed V5 run authority verification options.');
  }
  return {
    now: now as number,
    resolveKey: resolveKey as T['resolveKey'],
    verifySignature: verifySignature as T['verifySignature'],
    expectedKeyringRoot,
  };
}

function validateAndSnapshotEnvelope(
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  now: number
): KnowledgeRunAuthorityEnvelopeV1 {
  if (!isPlainRecord(envelope)) {
    throw new Error('Malformed or expired V5 run authority envelope.');
  }
  const version = ownField(envelope, 'version');
  const issuer = ownField(envelope, 'issuer');
  const subject = ownField(envelope, 'subject');
  const algorithm = ownField(envelope, 'algorithm');
  const runId = ownField(envelope, 'runId');
  const runRoot = ownField(envelope, 'runRoot');
  const imageStateRoot = ownField(envelope, 'imageStateRoot');
  const keyringRoot = ownField(envelope, 'keyringRoot');
  const keyId = ownField(envelope, 'keyId');
  const signature = snapshotUint8Array(ownField(envelope, 'signature'));
  const issuedAt = ownField(envelope, 'issuedAt');
  const expiresAt = ownField(envelope, 'expiresAt');
  if (
    version !== 1 ||
    !isNonBlankString(issuer) ||
    !isNonBlankString(subject) ||
    !isNonBlankString(algorithm) ||
    !isDigest(runId) ||
    !isDigest(runRoot) ||
    !isDigest(imageStateRoot) ||
    (keyringRoot !== undefined && !isDigest(keyringRoot)) ||
    (keyId !== undefined && !isNonBlankString(keyId)) ||
    !signature ||
    signature.length === 0 ||
    !isNonNegativeSafeInt(now) ||
    !isNonNegativeSafeInt(issuedAt) ||
    !isNonNegativeSafeInt(expiresAt) ||
    issuedAt > now ||
    now >= expiresAt
  ) {
    throw new Error('Malformed or expired V5 run authority envelope.');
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

function assertBinding(
  run: KnowledgeRunV1,
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  expectedKeyringRoot?: Digest
): void {
  if (
    envelope.runId !== run.runId ||
    envelope.runRoot !== run.runRoot ||
    envelope.imageStateRoot !== run.imageStateRoot
  ) {
    throw new Error('V5 run authority binding mismatch.');
  }
  if (ownField(envelope, 'keyringRoot') !== expectedKeyringRoot) {
    throw new Error('V5 run authority keyring root mismatch.');
  }
}

function result(
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  payload: Uint8Array
): KnowledgeRunAuthorityVerificationV1 {
  const keyringRoot = ownField(envelope, 'keyringRoot');
  const envelopeRoot = digestDomain(
    'run-authority-envelope',
    canonicalCbor({
      payload,
      signature: envelope.signature,
    } as unknown as CborValue)
  );
  return {
    valid: true,
    envelopeRoot,
    issuer: envelope.issuer,
    subject: envelope.subject,
    runId: envelope.runId,
    runRoot: envelope.runRoot,
    imageStateRoot: envelope.imageStateRoot,
    ...(keyringRoot === undefined ? {} : { keyringRoot }),
  };
}

function isDigest(value: unknown): value is Digest {
  if (typeof value !== 'string') return false;
  try {
    digestBytes(value);
    return true;
  } catch {
    return false;
  }
}
/**
 * The verifier refuses an envelope with such a field forever, so the signer
 * must not sign it. The time of the check is the start of the validity.
 */
export function assertRunAuthorityEnvelopeFields(
  envelope: KnowledgeRunAuthorityEnvelopeV1
): void {
  if (!isPlainRecord(envelope)) {
    throw new Error('Malformed or expired V5 run authority envelope.');
  }
  const issuedAt = ownField(envelope, 'issuedAt');
  validateAndSnapshotEnvelope(
    { ...envelope, signature: new Uint8Array(1) },
    isNonNegativeSafeInt(issuedAt) ? issuedAt : 0
  );
}
