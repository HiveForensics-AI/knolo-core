import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  syncSummaryRootV1,
  type KnowledgeSyncRelationV1,
  type KnowledgeSyncSummaryV1,
} from './knowledge_sync_v5.js';
import type { Ed25519AuthorityKeyringV1 } from './knowledge_crypto_v5.js';

export type KnowledgeSyncRequestV1 = {
  version: 1;
  kind: 'sync-request';
  requestId: Digest;
  sender: string;
  summary: KnowledgeSyncSummaryV1;
  wantObjectIds: Digest[];
  wantEventIds: Digest[];
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  nonce: Uint8Array;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export type KnowledgeSyncResponseV1 = {
  version: 1;
  kind: 'sync-response';
  requestRoot: Digest;
  responder: string;
  summary: KnowledgeSyncSummaryV1;
  relation: KnowledgeSyncRelationV1;
  objectIds: Digest[];
  eventIds: Digest[];
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export type KnowledgeSyncMessageVerificationOptionsV1 = {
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

export type KnowledgeSyncMessageAsyncVerificationOptionsV1 = Omit<
  KnowledgeSyncMessageVerificationOptionsV1,
  'verifySignature'
> & {
  verifySignature: (
    algorithm: string,
    key: Uint8Array,
    message: Uint8Array,
    signature: Uint8Array
  ) => boolean | Promise<boolean>;
};

export function createKnowledgeSyncRequestV1(
  input: Omit<KnowledgeSyncRequestV1, 'requestId' | 'signature'>
): KnowledgeSyncRequestV1 {
  const snap = snapshotRequest(input, false, false, false);
  const requestId = expectedRequestId(snap);
  return { ...snap, requestId, signature: new Uint8Array() };
}

export function createKnowledgeSyncResponseV1(
  input: Omit<KnowledgeSyncResponseV1, 'requestRoot' | 'signature'> & {
    request: KnowledgeSyncRequestV1;
  }
): KnowledgeSyncResponseV1 {
  if (!isPlainObject(input))
    throw malformed('response', 'It must be a plain object.');
  const rawRequest = readOwnFieldOrThrow(input, 'request', () =>
    malformed('response', 'request could not be read.')
  );
  const requestRoot = syncRequestRootV1(rawRequest as KnowledgeSyncRequestV1);
  const snap = snapshotResponse(input, false, false, requestRoot);
  return { ...snap, signature: new Uint8Array() };
}

export function syncRequestPayloadV1(
  request: KnowledgeSyncRequestV1
): Uint8Array {
  return syncRequestPayloadFromSnapshot(
    snapshotRequest(request, false, true, false)
  );
}

export function syncResponsePayloadV1(
  response: KnowledgeSyncResponseV1
): Uint8Array {
  return syncResponsePayloadFromSnapshot(
    snapshotResponse(response, false, false)
  );
}

export function syncRequestRootV1(request: KnowledgeSyncRequestV1): Digest {
  return syncRequestRootFromSnapshot(
    snapshotRequest(request, false, true, true)
  );
}

export function syncResponseRootV1(response: KnowledgeSyncResponseV1): Digest {
  return syncResponseRootFromSnapshot(snapshotResponse(response, false, true));
}

export function verifyKnowledgeSyncRequestV5(
  request: KnowledgeSyncRequestV1,
  options: KnowledgeSyncMessageVerificationOptionsV1
): void {
  const opts = snapshotVerificationOptions(options);
  const requestSnap = snapshotRequest(request, true, true, true);
  validateMessageTime(
    requestSnap.issuedAt,
    requestSnap.expiresAt,
    opts.now as number
  );
  if (opts.expectedKeyringRoot !== undefined) {
    validateDigest(opts.expectedKeyringRoot as Digest, 'expectedKeyringRoot');
  }
  if (requestSnap.keyringRoot !== opts.expectedKeyringRoot)
    throw new Error('V5 sync request keyring root mismatch.');
  if (
    typeof opts.resolveKey !== 'function' ||
    typeof opts.verifySignature !== 'function'
  )
    throw new Error('V5 sync request signature verification failed.');
  const key = copyNonDetachedBytes(
    REFLECT_APPLY(
      opts.resolveKey as (...args: unknown[]) => unknown,
      undefined,
      [requestSnap.sender, requestSnap.algorithm, requestSnap.keyId]
    )
  );
  if (!key || key.length === 0)
    throw new Error('V5 sync request signature verification failed.');
  const verified = REFLECT_APPLY(
    opts.verifySignature as (...args: unknown[]) => unknown,
    undefined,
    [
      requestSnap.algorithm,
      key,
      syncRequestPayloadFromSnapshot(requestSnap),
      requestSnap.signature.slice(),
    ]
  );
  if (verified !== true)
    throw new Error('V5 sync request signature verification failed.');
}

export async function verifyKnowledgeSyncRequestV5Async(
  request: KnowledgeSyncRequestV1,
  options: KnowledgeSyncMessageAsyncVerificationOptionsV1
): Promise<void> {
  const opts = snapshotVerificationOptions(options);
  const requestSnap = snapshotRequest(request, true, true, true);
  validateMessageTime(
    requestSnap.issuedAt,
    requestSnap.expiresAt,
    opts.now as number
  );
  if (opts.expectedKeyringRoot !== undefined) {
    validateDigest(opts.expectedKeyringRoot as Digest, 'expectedKeyringRoot');
  }
  if (requestSnap.keyringRoot !== opts.expectedKeyringRoot)
    throw new Error('V5 sync request keyring root mismatch.');
  if (
    typeof opts.resolveKey !== 'function' ||
    typeof opts.verifySignature !== 'function'
  )
    throw new Error('V5 sync request signature verification failed.');
  const key = copyNonDetachedBytes(
    REFLECT_APPLY(
      opts.resolveKey as (...args: unknown[]) => unknown,
      undefined,
      [requestSnap.sender, requestSnap.algorithm, requestSnap.keyId]
    )
  );
  if (!key || key.length === 0)
    throw new Error('V5 sync request signature verification failed.');
  const verified = await REFLECT_APPLY(
    opts.verifySignature as (...args: unknown[]) => unknown,
    undefined,
    [
      requestSnap.algorithm,
      key,
      syncRequestPayloadFromSnapshot(requestSnap),
      requestSnap.signature.slice(),
    ]
  );
  if (verified !== true)
    throw new Error('V5 sync request signature verification failed.');
}

export function verifyKnowledgeSyncResponseV5(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  options: KnowledgeSyncMessageVerificationOptionsV1
): void {
  const opts = snapshotVerificationOptions(options);
  const responseSnap = snapshotResponse(response, true, true);
  validateMessageTime(
    responseSnap.issuedAt,
    responseSnap.expiresAt,
    opts.now as number
  );
  const requestSnap = snapshotRequest(request, true, true, true);
  if (opts.expectedKeyringRoot !== undefined) {
    validateDigest(opts.expectedKeyringRoot as Digest, 'expectedKeyringRoot');
  }
  if (responseSnap.requestRoot !== syncRequestRootFromSnapshot(requestSnap))
    throw new Error('V5 sync response request binding mismatch.');
  if (responseSnap.keyringRoot !== requestSnap.keyringRoot)
    throw new Error('V5 sync response keyring root mismatch.');
  if (responseSnap.keyringRoot !== opts.expectedKeyringRoot)
    throw new Error('V5 sync response keyring root mismatch.');
  if (
    typeof opts.resolveKey !== 'function' ||
    typeof opts.verifySignature !== 'function'
  )
    throw new Error('V5 sync response signature verification failed.');
  const key = copyNonDetachedBytes(
    REFLECT_APPLY(
      opts.resolveKey as (...args: unknown[]) => unknown,
      undefined,
      [responseSnap.responder, responseSnap.algorithm, responseSnap.keyId]
    )
  );
  if (!key || key.length === 0)
    throw new Error('V5 sync response signature verification failed.');
  const verified = REFLECT_APPLY(
    opts.verifySignature as (...args: unknown[]) => unknown,
    undefined,
    [
      responseSnap.algorithm,
      key,
      syncResponsePayloadFromSnapshot(responseSnap),
      responseSnap.signature.slice(),
    ]
  );
  if (verified !== true)
    throw new Error('V5 sync response signature verification failed.');
}

export async function verifyKnowledgeSyncResponseV5Async(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  options: KnowledgeSyncMessageAsyncVerificationOptionsV1
): Promise<void> {
  const opts = snapshotVerificationOptions(options);
  const responseSnap = snapshotResponse(response, true, true);
  validateMessageTime(
    responseSnap.issuedAt,
    responseSnap.expiresAt,
    opts.now as number
  );
  const requestSnap = snapshotRequest(request, true, true, true);
  if (opts.expectedKeyringRoot !== undefined) {
    validateDigest(opts.expectedKeyringRoot as Digest, 'expectedKeyringRoot');
  }
  if (responseSnap.requestRoot !== syncRequestRootFromSnapshot(requestSnap))
    throw new Error('V5 sync response request binding mismatch.');
  if (responseSnap.keyringRoot !== requestSnap.keyringRoot)
    throw new Error('V5 sync response keyring root mismatch.');
  if (responseSnap.keyringRoot !== opts.expectedKeyringRoot)
    throw new Error('V5 sync response keyring root mismatch.');
  if (
    typeof opts.resolveKey !== 'function' ||
    typeof opts.verifySignature !== 'function'
  )
    throw new Error('V5 sync response signature verification failed.');
  const key = copyNonDetachedBytes(
    REFLECT_APPLY(
      opts.resolveKey as (...args: unknown[]) => unknown,
      undefined,
      [responseSnap.responder, responseSnap.algorithm, responseSnap.keyId]
    )
  );
  if (!key || key.length === 0)
    throw new Error('V5 sync response signature verification failed.');
  const verified = await REFLECT_APPLY(
    opts.verifySignature as (...args: unknown[]) => unknown,
    undefined,
    [
      responseSnap.algorithm,
      key,
      syncResponsePayloadFromSnapshot(responseSnap),
      responseSnap.signature.slice(),
    ]
  );
  if (verified !== true)
    throw new Error('V5 sync response signature verification failed.');
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const NON_EXOTIC_CACHE = new WeakSet<object>();
const REGISTRY_TOKEN: object = {};
const NOOP = (): void => {};

const NODE_UTIL_TYPES:
  Record<string, ((value: unknown) => boolean) | undefined> | undefined =
  (() => {
    try {
      const proc = (
        globalThis as {
          process?: { getBuiltinModule?: (id: string) => unknown };
        }
      ).process;
      if (typeof proc?.getBuiltinModule === 'function') {
        const mod = proc.getBuiltinModule('node:util') as
          | {
              types?: Record<string, ((value: unknown) => boolean) | undefined>;
            }
          | undefined;
        return mod?.types;
      }
    } catch {
      /* non-Node or Node < 20.16 without getBuiltinModule */
    }
    return undefined;
  })();

const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO?.copyWithin as
  ((target: number, start: number, end?: number) => unknown) | undefined;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINAL_REG_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const BOOL_VALUE_OF = Boolean.prototype.valueOf;
const NUM_VALUE_OF = Number.prototype.valueOf;
const STR_VALUE_OF = String.prototype.valueOf;
const SYM_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;

const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const DOM_EXCEPTION_NAME_GET =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL_GET =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const ABORT_SIGNAL_ABORTED_GET =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const EVENT_TYPE_GET =
  typeof Event === 'function'
    ? Object.getOwnPropertyDescriptor(Event.prototype, 'type')?.get
    : undefined;
const READABLE_STREAM_LOCKED_GET =
  typeof ReadableStream === 'function'
    ? Object.getOwnPropertyDescriptor(ReadableStream.prototype, 'locked')?.get
    : undefined;
const WRITABLE_STREAM_LOCKED_GET =
  typeof WritableStream === 'function'
    ? Object.getOwnPropertyDescriptor(WritableStream.prototype, 'locked')?.get
    : undefined;
const TRANSFORM_STREAM_READABLE_GET =
  typeof TransformStream === 'function'
    ? Object.getOwnPropertyDescriptor(TransformStream.prototype, 'readable')
        ?.get
    : undefined;
const BLOB_SIZE_GET =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING_GET =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING_GET =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;

const ARRAY_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const STRING_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const REGEXP_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF('a'.matchAll(/a/g))?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const MAP_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const SET_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF((function* () {})())?.return as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();

const INTL_BRAND_PROBES: ReadonlyArray<() => unknown> = (() => {
  const probes: Array<() => unknown> = [];
  if (typeof Intl !== 'object' || Intl === null) return Object.freeze(probes);
  const intlObj = Intl as unknown as Record<
    string,
    { prototype?: Record<string, unknown> } | undefined
  >;
  for (const name of [
    'DateTimeFormat',
    'NumberFormat',
    'Collator',
    'PluralRules',
    'RelativeTimeFormat',
    'ListFormat',
    'Segmenter',
    'DisplayNames',
  ]) {
    const fn = intlObj[name]?.prototype?.resolvedOptions;
    if (typeof fn === 'function') probes.push(fn as () => unknown);
  }
  const localeProto = intlObj.Locale?.prototype;
  if (localeProto) {
    const baseNameGet = Object.getOwnPropertyDescriptor(
      localeProto,
      'baseName'
    )?.get;
    if (typeof baseNameGet === 'function') probes.push(baseNameGet);
  }
  return Object.freeze(probes);
})();

const PRIVATE_BRAND_SYMBOLS: ReadonlyArray<symbol> = (() => {
  const syms = new Set<symbol>();
  const makers: Array<() => unknown> = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof Event === 'function' ? new Event('x') : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () =>
      typeof Request === 'function'
        ? new Request('https://example.invalid')
        : null,
    () => (typeof Response === 'function' ? new Response() : null),
  ];
  for (const make of makers) {
    try {
      const sample = make();
      if (!sample || typeof sample !== 'object') continue;
      for (const sym of Object.getOwnPropertySymbols(sample)) {
        if (Symbol.keyFor(sym) === undefined) syms.add(sym);
      }
    } catch {
      /* unavailable in runtime */
    }
  }
  return Object.freeze([...syms]);
})();

const HEADERS_BRAND_GETTERS: ReadonlyArray<() => unknown> = (() => {
  const getters: Array<() => unknown> = [];
  if (typeof Headers !== 'function') return Object.freeze(getters);
  try {
    const stripped = Object.setPrototypeOf(new Headers(), null);
    const plain = {};
    const nullObj = Object.create(null);
    for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
      const desc = Object.getOwnPropertyDescriptor(Headers.prototype, sym);
      if (typeof desc?.get !== 'function') continue;
      let okStripped = false;
      try {
        desc.get.call(stripped);
        okStripped = true;
      } catch {
        /* ignore */
      }
      if (!okStripped) continue;
      let throwsPlain = false;
      try {
        desc.get.call(plain);
      } catch {
        throwsPlain = true;
      }
      let throwsNull = false;
      try {
        desc.get.call(nullObj);
      } catch {
        throwsNull = true;
      }
      if (throwsPlain && throwsNull) getters.push(desc.get);
    }
  } catch {
    /* ignore */
  }
  return Object.freeze(getters);
})();

const UTIL_TYPE_CHECKS: ReadonlyArray<(value: unknown) => boolean> =
  Object.freeze(
    [
      'isNativeError',
      'isDate',
      'isRegExp',
      'isMap',
      'isSet',
      'isWeakMap',
      'isWeakSet',
      'isPromise',
      'isAnyArrayBuffer',
      'isArrayBufferView',
      'isArgumentsObject',
      'isBoxedPrimitive',
      'isGeneratorObject',
      'isMapIterator',
      'isSetIterator',
      'isModuleNamespaceObject',
      'isExternal',
      'isCryptoKey',
      'isKeyObject',
    ]
      .map((name) => NODE_UTIL_TYPES?.[name])
      .filter(
        (fn): fn is (value: unknown) => boolean => typeof fn === 'function'
      )
  );

const FALLBACK_CALL_PROBES: ReadonlyArray<(...args: unknown[]) => unknown> =
  Object.freeze(
    [
      DATE_VALUE_OF,
      REGEXP_SOURCE_GET,
      MAP_SIZE_GET,
      SET_SIZE_GET,
      ARRAY_BUFFER_BYTE_LENGTH_GET,
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET,
      DATA_VIEW_BYTE_LENGTH_GET,
      BOOL_VALUE_OF,
      NUM_VALUE_OF,
      STR_VALUE_OF,
      SYM_VALUE_OF,
      BIGINT_VALUE_OF,
      WEAK_REF_DEREF,
      URL_HREF_GET,
      URL_SEARCH_PARAMS_TO_STRING,
      DOM_EXCEPTION_NAME_GET,
      ABORT_CONTROLLER_SIGNAL_GET,
      ABORT_SIGNAL_ABORTED_GET,
      EVENT_TYPE_GET,
      READABLE_STREAM_LOCKED_GET,
      WRITABLE_STREAM_LOCKED_GET,
      TRANSFORM_STREAM_READABLE_GET,
      BLOB_SIZE_GET,
      TEXT_ENCODER_ENCODING_GET,
      TEXT_DECODER_ENCODING_GET,
      ARRAY_ITER_NEXT,
      STRING_ITER_NEXT,
      REGEXP_ITER_NEXT,
      MAP_ITER_NEXT,
      SET_ITER_NEXT,
      GENERATOR_RETURN,
      ...INTL_BRAND_PROBES,
      ...HEADERS_BRAND_GETTERS,
    ].filter(
      (fn): fn is (...args: unknown[]) => unknown => typeof fn === 'function'
    )
  );

function withSuppressedStackTrace<T>(fn: () => T): T {
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canAdjust =
    desc !== undefined &&
    HAS_OWN.call(desc, 'value') &&
    HAS_OWN.call(desc, 'writable') &&
    desc.writable === true;
  const previous = canAdjust ? (desc.value as number) : undefined;
  if (canAdjust) {
    (Error as { stackTraceLimit: number }).stackTraceLimit = 0;
  }
  try {
    return fn();
  } finally {
    if (canAdjust && previous !== undefined) {
      (Error as { stackTraceLimit: number }).stackTraceLimit = previous;
    }
  }
}

function hasExoticBrand(value: object): boolean {
  for (let i = 0; i < UTIL_TYPE_CHECKS.length; i += 1) {
    try {
      if (UTIL_TYPE_CHECKS[i]!(value)) return true;
    } catch {
      return true;
    }
  }
  for (let i = 0; i < PRIVATE_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (HAS_OWN.call(value, PRIVATE_BRAND_SYMBOLS[i]!)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (
      value instanceof Array ||
      value instanceof Error ||
      value instanceof Date ||
      value instanceof RegExp ||
      value instanceof Map ||
      value instanceof Set ||
      value instanceof Promise ||
      ArrayBuffer.isView(value)
    ) {
      return true;
    }
    if (
      TYPED_ARRAY_TAG_GET !== undefined &&
      REFLECT_APPLY(TYPED_ARRAY_TAG_GET, value, []) !== undefined
    ) {
      return true;
    }
  } catch {
    return true;
  }
  return withSuppressedStackTrace(() => {
    for (let i = 0; i < FALLBACK_CALL_PROBES.length; i += 1) {
      try {
        REFLECT_APPLY(FALLBACK_CALL_PROBES[i]!, value, []);
        return true;
      } catch {
        /* not this brand */
      }
    }
    try {
      REFLECT_APPLY(WEAK_MAP_HAS, value, [REGISTRY_TOKEN]);
      return true;
    } catch {
      /* not WeakMap */
    }
    try {
      REFLECT_APPLY(WEAK_SET_HAS, value, [REGISTRY_TOKEN]);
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
    if (FINAL_REG_UNREGISTER !== undefined) {
      try {
        REFLECT_APPLY(FINAL_REG_UNREGISTER, value, [REGISTRY_TOKEN]);
        return true;
      } catch {
        /* not FinalizationRegistry */
      }
    }
    return false;
  });
}

function canCacheNonExotic(value: object): boolean {
  if (NODE_UTIL_TYPES === undefined) return false;
  const isProxy = NODE_UTIL_TYPES.isProxy;
  if (typeof isProxy !== 'function') return false;
  try {
    return !isProxy(value);
  } catch {
    return false;
  }
}

type OwnReadResult =
  | { ok: true; present: false; value: undefined }
  | { ok: true; present: true; value: unknown }
  | { ok: false };

function readOwnProperty(target: object, key: PropertyKey): OwnReadResult {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(target, key);
  } catch {
    return { ok: false };
  }
  if (!desc) return { ok: true, present: false, value: undefined };
  if (REFLECT_APPLY(HAS_OWN, desc, ['value'])) {
    return { ok: true, present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return {
        ok: true,
        present: true,
        value: REFLECT_APPLY(desc.get, target, []),
      };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, present: true, value: undefined };
}

function readOwnFieldOrThrow(
  value: object,
  key: PropertyKey,
  onError: () => Error
): unknown {
  const res = readOwnProperty(value, key);
  if (!res.ok) throw onError();
  return res.present ? res.value : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    ) {
      return false;
    }
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  const cacheable = canCacheNonExotic(value);
  if (cacheable && NON_EXOTIC_CACHE.has(value)) return true;
  if (hasExoticBrand(value)) return false;
  if (cacheable) NON_EXOTIC_CACHE.add(value);
  return true;
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (TYPED_ARRAY_TAG_GET) {
    try {
      return REFLECT_APPLY(TYPED_ARRAY_TAG_GET, value, []) === 'Uint8Array';
    } catch {
      return false;
    }
  }
  return value instanceof Uint8Array;
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyNonDetachedBytes(value: unknown): Uint8Array | null {
  if (!isUint8Array(value)) return null;
  try {
    if (TYPED_ARRAY_COPY_WITHIN !== undefined) {
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    }
    const buffer = TYPED_ARRAY_BUFFER_GET
      ? (REFLECT_APPLY(TYPED_ARRAY_BUFFER_GET, value, []) as ArrayBufferLike)
      : value.buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GET
      ? (REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET_GET, value, []) as number)
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GET
      ? (REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH_GET, value, []) as number)
      : value.byteLength;
    if (
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      !Number.isSafeInteger(byteOffset) ||
      !Number.isSafeInteger(byteLength) ||
      byteOffset < 0 ||
      byteLength < 0 ||
      Object.is(byteOffset, -0) ||
      Object.is(byteLength, -0)
    ) {
      return null;
    }
    if (ARRAY_BUFFER_BYTE_LENGTH_GET) {
      try {
        const backingLen = REFLECT_APPLY(
          ARRAY_BUFFER_BYTE_LENGTH_GET,
          buffer,
          []
        ) as number;
        if (isDetachedArrayBuffer(buffer as ArrayBuffer)) return null;
        if (byteOffset + byteLength > backingLen) return null;
      } catch {
        if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET) {
          const sharedLen = REFLECT_APPLY(
            SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET,
            buffer,
            []
          ) as number;
          if (byteOffset + byteLength > sharedLen) return null;
        } else {
          return null;
        }
      }
    }
    return new Uint8Array(new Uint8Array(buffer, byteOffset, byteLength));
  } catch {
    return null;
  }
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function isValidProtocolToken(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('\u0000') &&
    !hasLoneSurrogate(value)
  );
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function snapshotVerificationOptions<
  T extends
    | KnowledgeSyncMessageVerificationOptionsV1
    | KnowledgeSyncMessageAsyncVerificationOptionsV1,
>(
  options: T
): {
  now: unknown;
  expectedKeyringRoot: unknown;
  resolveKey: unknown;
  verifySignature: unknown;
} {
  if (!isPlainObject(options))
    throw new Error('V5 sync verification options must be an object.');
  const badOpts = (): Error =>
    new Error('V5 sync verification options must be an object.');
  return {
    now: readOwnFieldOrThrow(options, 'now', badOpts),
    expectedKeyringRoot: readOwnFieldOrThrow(
      options,
      'expectedKeyringRoot',
      badOpts
    ),
    resolveKey: readOwnFieldOrThrow(options, 'resolveKey', badOpts),
    verifySignature: readOwnFieldOrThrow(options, 'verifySignature', badOpts),
  };
}

function syncRequestPayloadFromSnapshot(
  request: KnowledgeSyncRequestV1
): Uint8Array {
  return canonicalCbor({
    algorithm: request.algorithm,
    expiresAt: request.expiresAt,
    issuedAt: request.issuedAt,
    keyringRoot: request.keyringRoot ?? null,
    keyId: request.keyId ?? null,
    kind: request.kind,
    nonce: request.nonce,
    requestId: request.requestId,
    sender: request.sender,
    summary: request.summary.summaryRoot,
    version: request.version,
    wantEventIds: request.wantEventIds,
    wantObjectIds: request.wantObjectIds,
  } as unknown as CborValue);
}

function syncResponsePayloadFromSnapshot(
  response: KnowledgeSyncResponseV1
): Uint8Array {
  return canonicalCbor({
    algorithm: response.algorithm,
    eventIds: response.eventIds,
    expiresAt: response.expiresAt,
    issuedAt: response.issuedAt,
    keyringRoot: response.keyringRoot ?? null,
    keyId: response.keyId ?? null,
    kind: response.kind,
    objectIds: response.objectIds,
    relation: response.relation,
    requestRoot: response.requestRoot,
    responder: response.responder,
    summary: response.summary.summaryRoot,
    version: response.version,
  } as unknown as CborValue);
}

function syncRequestRootFromSnapshot(request: KnowledgeSyncRequestV1): Digest {
  return digestDomain(
    'sync-request',
    canonicalCbor({
      payload: syncRequestPayloadFromSnapshot(request),
      signature: request.signature,
    } as unknown as CborValue)
  );
}

function syncResponseRootFromSnapshot(
  response: KnowledgeSyncResponseV1
): Digest {
  return digestDomain(
    'sync-response',
    canonicalCbor({
      payload: syncResponsePayloadFromSnapshot(response),
      signature: response.signature,
    } as unknown as CborValue)
  );
}

const TEXT = 'a string that is not blank.';
const DIGEST = '"sha256-" and 64 lowercase hex digits.';
const TIME = `a whole number from 0 to ${Number.MAX_SAFE_INTEGER}.`;
const RELATIONS = ['equal', 'local-ahead', 'remote-ahead', 'diverged'];
const SUMMARY = 'It must come from createKnowledgeSyncSummaryV1().';

function malformed(
  record: 'request' | 'response' | 'summary',
  reason: string
): Error {
  return new Error(`Malformed V5 sync ${record}. ${reason}`);
}

function snapshotRequest(
  request: unknown,
  requireSignature: boolean,
  requireRequestId: boolean,
  requireSignatureType: boolean
): KnowledgeSyncRequestV1 {
  if (!isPlainObject(request))
    throw malformed('request', 'It must be a plain object.');
  const badReq =
    (field: string): (() => Error) =>
    () =>
      malformed('request', `${field} could not be read.`);
  const version = readOwnFieldOrThrow(request, 'version', badReq('version'));
  const kind = readOwnFieldOrThrow(request, 'kind', badReq('kind'));
  const requestId = readOwnFieldOrThrow(
    request,
    'requestId',
    badReq('requestId')
  );
  const sender = readOwnFieldOrThrow(request, 'sender', badReq('sender'));
  const algorithm = readOwnFieldOrThrow(
    request,
    'algorithm',
    badReq('algorithm')
  );
  const keyId = readOwnFieldOrThrow(request, 'keyId', badReq('keyId'));
  const rawNonce = readOwnFieldOrThrow(request, 'nonce', badReq('nonce'));
  const rawSignature = readOwnFieldOrThrow(
    request,
    'signature',
    badReq('signature')
  );
  const rawSummary = readOwnFieldOrThrow(request, 'summary', badReq('summary'));
  const rawWantObjectIds = readOwnFieldOrThrow(
    request,
    'wantObjectIds',
    badReq('wantObjectIds')
  );
  const rawWantEventIds = readOwnFieldOrThrow(
    request,
    'wantEventIds',
    badReq('wantEventIds')
  );
  const issuedAt = readOwnFieldOrThrow(request, 'issuedAt', badReq('issuedAt'));
  const expiresAt = readOwnFieldOrThrow(
    request,
    'expiresAt',
    badReq('expiresAt')
  );
  const keyringRoot = readOwnFieldOrThrow(
    request,
    'keyringRoot',
    badReq('keyringRoot')
  );
  const nonce = copyNonDetachedBytes(rawNonce);
  let signature: Uint8Array;
  if (requireSignature || requireSignatureType) {
    const copied = copyNonDetachedBytes(rawSignature);
    if (!copied || (requireSignature && copied.length === 0))
      throw malformed(
        'request',
        `signature must be ${requireSignature ? 'a Uint8Array that is not empty' : 'a Uint8Array'}.`
      );
    signature = copied;
  } else if (rawSignature !== undefined) {
    const copied = copyNonDetachedBytes(rawSignature);
    if (!copied) throw malformed('request', 'signature must be a Uint8Array.');
    signature = copied;
  } else {
    signature = new Uint8Array();
  }
  if (version !== 1) throw malformed('request', 'version must be 1.');
  if (kind !== 'sync-request')
    throw malformed('request', 'kind must be "sync-request".');
  if (requireRequestId && (typeof requestId !== 'string' || !requestId))
    throw malformed('request', `requestId must be ${DIGEST}`);
  if (!isValidProtocolToken(sender))
    throw malformed('request', `sender must be ${TEXT}`);
  if (!isValidProtocolToken(algorithm))
    throw malformed('request', `algorithm must be ${TEXT}`);
  if (keyId !== undefined && !isValidProtocolToken(keyId))
    throw malformed('request', `keyId must be ${TEXT}`);
  if (!nonce || nonce.length === 0 || nonce.length > 64)
    throw malformed(
      'request',
      'nonce must be a Uint8Array with 1 to 64 bytes.'
    );
  const summary = snapshotSummary(rawSummary);
  const wantObjectIds = snapshotIds(
    rawWantObjectIds as Digest[],
    'wantObjectIds'
  );
  const wantEventIds = snapshotIds(rawWantEventIds as Digest[], 'wantEventIds');
  validateWindow(issuedAt as number, expiresAt as number);
  if (keyringRoot !== undefined)
    validateDigest(keyringRoot as Digest, 'keyringRoot');
  const snap: KnowledgeSyncRequestV1 = {
    version: 1,
    kind: 'sync-request',
    requestId: requireRequestId ? (requestId as Digest) : '',
    sender,
    summary,
    wantObjectIds,
    wantEventIds,
    algorithm,
    ...(keyId !== undefined ? { keyId } : {}),
    ...(keyringRoot !== undefined
      ? { keyringRoot: keyringRoot as Digest }
      : {}),
    nonce,
    issuedAt: issuedAt as number,
    expiresAt: expiresAt as number,
    signature,
  };
  if (requireRequestId) {
    validateDigest(requestId as Digest, 'requestId');
    if (requestId !== expectedRequestId(snap))
      throw new Error('V5 sync request ID mismatch.');
  }
  return snap;
}

function snapshotResponse(
  response: unknown,
  requireSignature: boolean,
  requireSignatureType: boolean,
  overrideRequestRoot?: Digest
): KnowledgeSyncResponseV1 {
  if (!isPlainObject(response))
    throw malformed('response', 'It must be a plain object.');
  const badResp =
    (field: string): (() => Error) =>
    () =>
      malformed('response', `${field} could not be read.`);
  const version = readOwnFieldOrThrow(response, 'version', badResp('version'));
  const kind = readOwnFieldOrThrow(response, 'kind', badResp('kind'));
  const requestRoot =
    overrideRequestRoot !== undefined
      ? overrideRequestRoot
      : readOwnFieldOrThrow(response, 'requestRoot', badResp('requestRoot'));
  const responder = readOwnFieldOrThrow(
    response,
    'responder',
    badResp('responder')
  );
  const algorithm = readOwnFieldOrThrow(
    response,
    'algorithm',
    badResp('algorithm')
  );
  const relation = readOwnFieldOrThrow(
    response,
    'relation',
    badResp('relation')
  );
  const keyId = readOwnFieldOrThrow(response, 'keyId', badResp('keyId'));
  const rawSignature = readOwnFieldOrThrow(
    response,
    'signature',
    badResp('signature')
  );
  const rawSummary = readOwnFieldOrThrow(
    response,
    'summary',
    badResp('summary')
  );
  const rawObjectIds = readOwnFieldOrThrow(
    response,
    'objectIds',
    badResp('objectIds')
  );
  const rawEventIds = readOwnFieldOrThrow(
    response,
    'eventIds',
    badResp('eventIds')
  );
  const issuedAt = readOwnFieldOrThrow(
    response,
    'issuedAt',
    badResp('issuedAt')
  );
  const expiresAt = readOwnFieldOrThrow(
    response,
    'expiresAt',
    badResp('expiresAt')
  );
  const keyringRoot = readOwnFieldOrThrow(
    response,
    'keyringRoot',
    badResp('keyringRoot')
  );
  let signature: Uint8Array;
  if (requireSignature || requireSignatureType) {
    const copied = copyNonDetachedBytes(rawSignature);
    if (!copied || (requireSignature && copied.length === 0))
      throw malformed(
        'response',
        `signature must be ${requireSignature ? 'a Uint8Array that is not empty' : 'a Uint8Array'}.`
      );
    signature = copied;
  } else if (rawSignature !== undefined) {
    const copied = copyNonDetachedBytes(rawSignature);
    if (!copied) throw malformed('response', 'signature must be a Uint8Array.');
    signature = copied;
  } else {
    signature = new Uint8Array();
  }
  if (version !== 1) throw malformed('response', 'version must be 1.');
  if (kind !== 'sync-response')
    throw malformed('response', 'kind must be "sync-response".');
  if (typeof requestRoot !== 'string' || !requestRoot)
    throw malformed('response', `requestRoot must be ${DIGEST}`);
  if (!isValidProtocolToken(responder))
    throw malformed('response', `responder must be ${TEXT}`);
  if (!isValidProtocolToken(algorithm))
    throw malformed('response', `algorithm must be ${TEXT}`);
  if (typeof relation !== 'string' || !RELATIONS.includes(relation))
    throw malformed(
      'response',
      `relation must be one of ${RELATIONS.join(', ')}.`
    );
  if (keyId !== undefined && !isValidProtocolToken(keyId))
    throw malformed('response', `keyId must be ${TEXT}`);
  const summary = snapshotSummary(rawSummary);
  validateDigest(requestRoot as Digest, 'requestRoot');
  const objectIds = snapshotIds(rawObjectIds as Digest[], 'objectIds');
  const eventIds = snapshotIds(rawEventIds as Digest[], 'eventIds');
  validateWindow(issuedAt as number, expiresAt as number);
  if (keyringRoot !== undefined)
    validateDigest(keyringRoot as Digest, 'keyringRoot');
  return {
    version: 1,
    kind: 'sync-response',
    requestRoot: requestRoot as Digest,
    responder,
    summary,
    relation: relation as KnowledgeSyncRelationV1,
    objectIds,
    eventIds,
    algorithm,
    ...(keyId !== undefined ? { keyId } : {}),
    ...(keyringRoot !== undefined
      ? { keyringRoot: keyringRoot as Digest }
      : {}),
    issuedAt: issuedAt as number,
    expiresAt: expiresAt as number,
    signature,
  };
}

function snapshotSummary(summary: unknown): KnowledgeSyncSummaryV1 {
  if (!isPlainObject(summary)) throw malformed('summary', SUMMARY);
  const badSum = (): Error => malformed('summary', SUMMARY);
  const version = readOwnFieldOrThrow(summary, 'version', badSum);
  const sequence = readOwnFieldOrThrow(summary, 'sequence', badSum);
  const rawParents = readOwnFieldOrThrow(summary, 'parents', badSum);
  const stateRoot = readOwnFieldOrThrow(summary, 'stateRoot', badSum);
  const commitDigest = readOwnFieldOrThrow(summary, 'commitDigest', badSum);
  const objectRoot = readOwnFieldOrThrow(summary, 'objectRoot', badSum);
  const eventRoot = readOwnFieldOrThrow(summary, 'eventRoot', badSum);
  const summaryRoot = readOwnFieldOrThrow(summary, 'summaryRoot', badSum);
  const keyringRoot = readOwnFieldOrThrow(summary, 'keyringRoot', badSum);
  let parentsIsArray = false;
  try {
    parentsIsArray = ARRAY_IS_ARRAY(rawParents);
  } catch {
    parentsIsArray = false;
  }
  if (
    version !== 1 ||
    !isNonNegativeSafeInt(sequence) ||
    sequence < 1 ||
    !parentsIsArray
  )
    throw malformed('summary', SUMMARY);
  const parents: Digest[] = [];
  try {
    validateDigest(stateRoot as Digest);
    validateDigest(commitDigest as Digest);
    validateDigest(objectRoot as Digest);
    validateDigest(eventRoot as Digest);
    validateDigest(summaryRoot as Digest);
    if (keyringRoot !== undefined) validateDigest(keyringRoot as Digest);
    const parentArr = rawParents as unknown[];
    const parentCount = parentArr.length;
    if (!isNonNegativeSafeInt(parentCount))
      throw new Error('Malformed V5 sync summary parents.');
    const seenParents = new Set<string>();
    for (let index = 0; index < parentCount; index += 1) {
      const parentRead = readOwnProperty(parentArr, String(index));
      if (!parentRead.ok || !parentRead.present)
        throw new Error('Sparse V5 sync summary parents.');
      const parent = parentRead.value as Digest;
      validateDigest(parent);
      if (seenParents.has(parent))
        throw new Error('Duplicate V5 sync summary parent.');
      seenParents.add(parent);
      parents.push(parent);
    }
  } catch {
    throw malformed('summary', SUMMARY);
  }
  const snap: KnowledgeSyncSummaryV1 = {
    version: 1,
    sequence,
    parents,
    stateRoot: stateRoot as Digest,
    commitDigest: commitDigest as Digest,
    objectRoot: objectRoot as Digest,
    eventRoot: eventRoot as Digest,
    summaryRoot: summaryRoot as Digest,
    ...(keyringRoot !== undefined
      ? { keyringRoot: keyringRoot as Digest }
      : {}),
  };
  if (syncSummaryRootV1(snap) !== summaryRoot)
    throw malformed(
      'summary',
      'Its summaryRoot does not fit the other fields.'
    );
  return snap;
}

function snapshotIds(ids: Digest[], name: string): Digest[] {
  const invalid = (reason: string): Error =>
    new Error(`Invalid V5 sync digest list. ${name}${reason}`);
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(ids);
  } catch {
    isArr = false;
  }
  if (!isArr) throw invalid(' must be an array.');
  let length: unknown;
  try {
    length = ids.length;
  } catch {
    throw invalid(' must be an array.');
  }
  if (!isNonNegativeSafeInt(length)) throw invalid(' must be an array.');
  const copied: Digest[] = [];
  for (let index = 0; index < length; index += 1) {
    const itemRead = readOwnProperty(ids, String(index));
    if (!itemRead.ok) throw invalid(`[${index}] could not be read.`);
    if (!itemRead.present) throw invalid(`[${index}] is missing.`);
    const item = itemRead.value as Digest;
    try {
      validateDigest(item);
    } catch {
      throw invalid(`[${index}] must be ${DIGEST}`);
    }
    if (index > 0) {
      const order = compareUtf8(copied[index - 1]!, item);
      if (order === 0)
        throw invalid(`[${index}] is the same as the one before it.`);
      if (order > 0)
        throw invalid(
          ` must be sorted: entry ${index} must come before entry ${index - 1}.`
        );
    }
    copied.push(item);
  }
  return copied;
}

function validateDigest(digest: Digest, name?: string): void {
  try {
    // digestBytes calls String() on a wrong value for its own message.
    if (typeof digest !== 'string') throw new Error('Not a string.');
    digestBytes(digest);
  } catch {
    throw new Error(
      `Invalid V5 sync digest.${name === undefined ? '' : ` ${name} must be ${DIGEST}`}`
    );
  }
}

function expectedRequestId(request: KnowledgeSyncRequestV1): Digest {
  return digestDomain(
    'sync-request-id',
    canonicalCbor({
      expiresAt: request.expiresAt,
      issuedAt: request.issuedAt,
      nonce: request.nonce,
      sender: request.sender,
      summaryRoot: request.summary.summaryRoot,
      wantEventIds: request.wantEventIds,
      wantObjectIds: request.wantObjectIds,
      version: 1,
    } as unknown as CborValue)
  );
}

function validateWindow(issuedAt: number, expiresAt: number): void {
  const invalid = (reason: string): Error =>
    new Error(`Invalid V5 sync message window. ${reason}`);
  if (!isNonNegativeSafeInt(issuedAt))
    throw invalid(`issuedAt must be ${TIME}`);
  if (!isNonNegativeSafeInt(expiresAt))
    throw invalid(`expiresAt must be ${TIME}`);
  if (issuedAt >= expiresAt)
    throw invalid('expiresAt must be later than issuedAt.');
}

function validateMessageTime(
  issuedAt: number,
  expiresAt: number,
  now: number
): void {
  const outside = (reason: string): Error =>
    new Error(`V5 sync message is outside its validity window. ${reason}`);
  if (!isNonNegativeSafeInt(now)) throw outside(`now must be ${TIME}`);
  if (issuedAt > now || now >= expiresAt)
    throw outside(
      `It was issued at ${issuedAt} and expires at ${expiresAt}, and now is ${now}.`
    );
}

function compareUtf8(left: string, right: string): number {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i]! - b[i]!;
  return a.length - b.length;
}
