import {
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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_KEYS = Object.keys;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const UINT8_SET = Uint8Array.prototype.set;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyIntrinsicUint8Array(value: unknown): Uint8Array | null {
  if (
    !value ||
    typeof value !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return null;
  }
  try {
    if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== 'Uint8Array') {
      return null;
    }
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
    const out = new Uint8Array(byteLength);
    REFLECT_APPLY(UINT8_SET, out, [view]);
    return out;
  } catch {
    return null;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function snapshotOwnRecord(
  value: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of OBJ_KEYS(value)) {
    OBJ_DEFINE_PROPERTY(out, key, {
      value: value[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

export function runAuthorityPayloadV1(
  envelope: KnowledgeRunAuthorityEnvelopeV1
): Uint8Array {
  if (!isPlainRecord(envelope))
    throw new Error('Malformed or expired V5 run authority envelope.');
  const algorithm = ownField(envelope, 'algorithm');
  const expiresAt = ownField(envelope, 'expiresAt');
  const imageStateRoot = ownField(envelope, 'imageStateRoot');
  const issuedAt = ownField(envelope, 'issuedAt');
  const issuer = ownField(envelope, 'issuer');
  const keyId = ownField(envelope, 'keyId');
  const keyringRoot = ownField(envelope, 'keyringRoot');
  const runId = ownField(envelope, 'runId');
  const runRoot = ownField(envelope, 'runRoot');
  const subject = ownField(envelope, 'subject');
  const version = ownField(envelope, 'version');
  return canonicalCbor({
    algorithm,
    expiresAt,
    imageStateRoot,
    issuedAt,
    issuer,
    ...(keyId === undefined ? {} : { keyId }),
    ...(keyringRoot === undefined ? {} : { keyringRoot }),
    runId,
    runRoot,
    subject,
    version,
  } as unknown as CborValue);
}

export function runAuthorityRootV1(
  envelope: KnowledgeRunAuthorityEnvelopeV1
): Digest {
  if (!isPlainRecord(envelope))
    throw new Error('Malformed or expired V5 run authority envelope.');
  const snapshot = snapshotOwnRecord(
    envelope as unknown as Record<string, unknown>
  );
  const signature = copyIntrinsicUint8Array(ownField(snapshot, 'signature'));
  if (!signature)
    throw new Error('Malformed or expired V5 run authority envelope.');
  return digestDomain(
    'run-authority-envelope',
    canonicalCbor({
      payload: runAuthorityPayloadV1(
        snapshot as unknown as KnowledgeRunAuthorityEnvelopeV1
      ),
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
  if (!isPlainRecord(run)) throw new Error('Malformed V5 durable run.');
  const runSnapshot = snapshotOwnRecord(
    run as unknown as Record<string, unknown>
  ) as unknown as KnowledgeRunV1;
  verifyKnowledgeRunV1(runSnapshot);
  const snapshot = validateAndSnapshotEnvelope(envelope, verifiedOptions.now);
  assertBinding(runSnapshot, snapshot, verifiedOptions.expectedKeyringRoot);
  const resolvedKey = verifiedOptions.resolveKey(
    snapshot.issuer,
    snapshot.algorithm,
    snapshot.keyId
  );
  const keyCopy = copyIntrinsicUint8Array(resolvedKey);
  if (!keyCopy || keyCopy.length === 0)
    throw new Error('V5 run authority signature verification failed.');
  const payload = runAuthorityPayloadV1(snapshot);
  const verifiedResult = result(snapshot);
  const verified = verifiedOptions.verifySignature(
    snapshot.algorithm,
    keyCopy,
    payload,
    snapshot.signature.slice()
  );
  if (verified !== true)
    throw new Error('V5 run authority signature verification failed.');
  return verifiedResult;
}

export async function verifyKnowledgeRunAuthorityV5Async(
  run: KnowledgeRunV1,
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  options: KnowledgeRunAuthorityAsyncVerificationOptionsV1
): Promise<KnowledgeRunAuthorityVerificationV1> {
  const verifiedOptions = validateOptions(options);
  if (!isPlainRecord(run)) throw new Error('Malformed V5 durable run.');
  const runSnapshot = snapshotOwnRecord(
    run as unknown as Record<string, unknown>
  ) as unknown as KnowledgeRunV1;
  verifyKnowledgeRunV1(runSnapshot);
  const snapshot = validateAndSnapshotEnvelope(envelope, verifiedOptions.now);
  assertBinding(runSnapshot, snapshot, verifiedOptions.expectedKeyringRoot);
  const resolvedKey = verifiedOptions.resolveKey(
    snapshot.issuer,
    snapshot.algorithm,
    snapshot.keyId
  );
  const keyCopy = copyIntrinsicUint8Array(resolvedKey);
  if (!keyCopy || keyCopy.length === 0)
    throw new Error('V5 run authority signature verification failed.');
  const payload = runAuthorityPayloadV1(snapshot);
  const verifiedResult = result(snapshot);
  const verified = await verifiedOptions.verifySignature(
    snapshot.algorithm,
    keyCopy,
    payload,
    snapshot.signature.slice()
  );
  if (verified !== true)
    throw new Error('V5 run authority signature verification failed.');
  return verifiedResult;
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function ownField<T extends object, K extends keyof T>(
  value: T,
  key: K
): T[K] | undefined {
  return hasOwn(value, String(key)) ? value[key] : undefined;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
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
  const now = options.now;
  const resolveKey = ownField(options, 'resolveKey');
  const verifySignature = ownField(options, 'verifySignature');
  if (
    typeof resolveKey !== 'function' ||
    typeof verifySignature !== 'function'
  ) {
    throw new Error('Malformed V5 run authority verification options.');
  }
  const expectedKeyringRoot = ownField(options, 'expectedKeyringRoot');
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

function validateAndSnapshotEnvelope(
  envelope: KnowledgeRunAuthorityEnvelopeV1,
  now: number
): KnowledgeRunAuthorityEnvelopeV1 {
  if (!isPlainRecord(envelope))
    throw new Error('Malformed or expired V5 run authority envelope.');
  const version = ownField(envelope, 'version');
  const issuer = ownField(envelope, 'issuer');
  const subject = ownField(envelope, 'subject');
  const algorithm = ownField(envelope, 'algorithm');
  const runId = ownField(envelope, 'runId');
  const runRoot = ownField(envelope, 'runRoot');
  const imageStateRoot = ownField(envelope, 'imageStateRoot');
  const keyringRoot = ownField(envelope, 'keyringRoot');
  const keyId = ownField(envelope, 'keyId');
  const rawSignature = ownField(envelope, 'signature');
  const signature = copyIntrinsicUint8Array(rawSignature);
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
  )
    throw new Error('Malformed or expired V5 run authority envelope.');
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
  )
    throw new Error('V5 run authority binding mismatch.');
  if (ownField(envelope, 'keyringRoot') !== expectedKeyringRoot)
    throw new Error('V5 run authority keyring root mismatch.');
}

function result(
  envelope: KnowledgeRunAuthorityEnvelopeV1
): KnowledgeRunAuthorityVerificationV1 {
  const keyringRoot = ownField(envelope, 'keyringRoot');
  return {
    valid: true,
    envelopeRoot: runAuthorityRootV1(envelope),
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
