import { isPromiseAnswer } from './utils/promise_answer.js';
import {
  decodeKnowledgeSyncResponseV1,
  encodeKnowledgeSyncRequestV1,
} from './knowledge_sync_wire_v5.js';
import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestBytes,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type KnowledgeImageV5,
  type Digest,
} from './knowledge_image_v5.js';
import { verifyKnowledgeSyncSummaryV5 } from './knowledge_sync_v5.js';
import {
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncRequestV5Async,
  verifyKnowledgeSyncResponseV5,
  verifyKnowledgeSyncResponseV5Async,
  type KnowledgeSyncMessageAsyncVerificationOptionsV1,
  type KnowledgeSyncMessageVerificationOptionsV1,
  type KnowledgeSyncRequestV1,
  type KnowledgeSyncResponseV1,
} from './knowledge_sync_protocol_v5.js';

// String() throws for a null-prototype object; keep the intended error.
function describeValue(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

export type KnowledgeSyncReplayCacheOptionsV1 = {
  maxEntries?: number;
  /** Must have saved the state when it returns; a Promise is refused. */
  onChange?: (state: KnowledgeSyncReplayStateV1) => void;
};

export type KnowledgeSyncReplayEntryV1 = {
  requestId: Digest;
  expiresAt: number;
};
export type KnowledgeSyncReplayStateV1 = {
  version: 1;
  maxEntries: number;
  entries: KnowledgeSyncReplayEntryV1[];
  cacheRoot: Digest;
};

/**
 * A bounded request replay cache. Entries are admitted only after the signed
 * request and its response have both been verified by an exchange helper.
 */
export class KnowledgeSyncReplayCacheV1 {
  private readonly maxEntries: number;
  private readonly onChange?: (state: KnowledgeSyncReplayStateV1) => void;
  private readonly entries = new Map<Digest, number>();

  constructor(
    options: KnowledgeSyncReplayCacheOptionsV1 = {},
    initialEntries: KnowledgeSyncReplayEntryV1[] = []
  ) {
    if (!isRecord(options))
      throw new Error('Malformed V5 sync replay cache options.');
    const rawMax = ownField(
      options,
      'maxEntries',
      'Malformed V5 sync replay cache options.'
    );
    const maxEntries = rawMax === undefined ? 1024 : rawMax;
    if (
      typeof maxEntries !== 'number' ||
      !Number.isSafeInteger(maxEntries) ||
      maxEntries < 1
    )
      throw new Error(
        'V5 sync replay cache capacity must be a positive safe integer.'
      );
    const rawOnChange = ownField(
      options,
      'onChange',
      'Malformed V5 sync replay cache options.'
    );
    if (rawOnChange !== undefined && typeof rawOnChange !== 'function')
      throw new Error('V5 sync replay cache onChange must be a function.');
    this.maxEntries = maxEntries;
    this.onChange = rawOnChange as
      ((state: KnowledgeSyncReplayStateV1) => void) | undefined;
    if (!safeIsArray(initialEntries))
      throw new Error('Malformed V5 sync replay state entries.');
    const entryCount = readDenseArrayLength(
      initialEntries,
      'Malformed V5 sync replay state entries.',
      maxEntries
    );
    const seen = new Set<string>();
    for (let i = 0; i < entryCount; i += 1) {
      let entry: unknown;
      try {
        if (
          !Object.is(initialEntries.length, entryCount) ||
          !hasOwn(initialEntries, i)
        ) {
          throw new Error('Malformed V5 sync replay state entries.');
        }
        entry = initialEntries[i];
        if (!Object.is(initialEntries.length, entryCount)) {
          throw new Error('Malformed V5 sync replay state entries.');
        }
      } catch {
        throw new Error('Malformed V5 sync replay state entries.');
      }
      if (!isRecord(entry))
        throw new Error('Malformed V5 sync replay state entries.');
      const requestId = ownField(
        entry,
        'requestId',
        'Malformed V5 sync replay state entries.'
      );
      const expiresAt = ownField(
        entry,
        'expiresAt',
        'Malformed V5 sync replay state entries.'
      );
      if (
        !isDigest(requestId) ||
        !isNonNegativeSafeInteger(expiresAt) ||
        seen.has(requestId)
      )
        throw new Error('Malformed V5 sync replay state entries.');
      seen.add(requestId);
      this.entries.set(requestId, expiresAt);
    }
    try {
      if (!Object.is(initialEntries.length, entryCount)) {
        throw new Error('Malformed V5 sync replay state entries.');
      }
    } catch {
      throw new Error('Malformed V5 sync replay state entries.');
    }
  }

  static fromState(
    state: KnowledgeSyncReplayStateV1,
    options: Omit<KnowledgeSyncReplayCacheOptionsV1, 'maxEntries'> = {}
  ): KnowledgeSyncReplayCacheV1 {
    if (!isRecord(options))
      throw new Error('Malformed V5 sync replay cache options.');
    const snapped = validateReplayState(state);
    const onChange = ownField(
      options,
      'onChange',
      'Malformed V5 sync replay cache options.'
    );
    return new KnowledgeSyncReplayCacheV1(
      {
        ...(onChange === undefined
          ? {}
          : {
              onChange: onChange as (state: KnowledgeSyncReplayStateV1) => void,
            }),
        maxEntries: snapped.maxEntries,
      },
      snapped.entries
    );
  }

  get size(): number {
    return this.entries.size;
  }

  has(requestId: Digest, now: number): boolean {
    validateNow(now);
    validateDigest(requestId);
    const next = this.entriesAt(now);
    if (next.size !== this.entries.size) this.commit(next);
    return next.has(requestId);
  }

  /** Record a request only after its authenticated exchange has succeeded. */
  acceptVerifiedRequest(
    request: Pick<KnowledgeSyncRequestV1, 'requestId' | 'expiresAt'>,
    now: number
  ): void {
    validateNow(now);
    if (!isRecord(request)) throw new Error('Malformed V5 sync request.');
    const requestId = ownField(
      request,
      'requestId',
      'Malformed V5 sync request.'
    );
    const expiresAt = ownField(
      request,
      'expiresAt',
      'Malformed V5 sync request.'
    );
    if (!isDigest(requestId))
      throw new Error(`Invalid digest: ${describeValue(requestId)}`);
    if (!isNonNegativeSafeInteger(expiresAt) || now >= expiresAt)
      throw new Error('V5 sync request is outside its validity window.');
    const next = this.entriesAt(now);
    if (next.has(requestId))
      throw new Error('V5 sync request replay detected.');
    if (next.size >= this.maxEntries)
      throw new Error('V5 sync replay cache capacity exhausted.');
    next.set(requestId, expiresAt);
    this.commit(next);
  }

  clear(): void {
    this.commit(new Map());
  }

  snapshot(): KnowledgeSyncReplayStateV1 {
    return replayState(this.maxEntries, this.entries);
  }

  private entriesAt(now: number): Map<Digest, number> {
    const next = new Map<Digest, number>();
    for (const [requestId, expiresAt] of this.entries)
      if (expiresAt > now) next.set(requestId, expiresAt);
    return next;
  }

  private commit(next: Map<Digest, number>): void {
    if (this.onChange) {
      const answer: unknown = this.onChange(replayState(this.maxEntries, next));
      if (isPromiseAnswer(answer)) throw new Error('V5 sync replay cache onChange returned a Promise. It must save the entries before it returns; the cache keeps its old entries.');
    }
    this.entries.clear();
    for (const [requestId, expiresAt] of next)
      this.entries.set(requestId, expiresAt);
  }
}

export function serializeKnowledgeSyncReplayStateV1(
  state: KnowledgeSyncReplayStateV1
): Uint8Array {
  const snapped = validateReplayState(state);
  return encodeReplayStateSnapshot(snapped);
}

/**
 * Internal, for the durable replay store: `state` comes from a KnowledgeSyncReplayCacheV1, which makes a new object for
 * each entry. So only the slow test for built-in objects is left out. Every value, the order, and the root are checked.
 */
export function serializeCachedKnowledgeSyncReplayStateV1(
  state: KnowledgeSyncReplayStateV1
): Uint8Array {
  return encodeReplayStateSnapshot(validateReplayState(state, isObject));
}

export function deserializeKnowledgeSyncReplayStateV1(
  bytes: Uint8Array
): KnowledgeSyncReplayStateV1 {
  const rawBytes = asUint8ArrayBytes(bytes);
  const record = asRecord(decodeCanonicalCbor(rawBytes));
  const rawEntries = ownField(
    record,
    'entries',
    'Malformed V5 sync replay state entries.'
  );
  if (!safeIsArray(rawEntries))
    throw new Error('Malformed V5 sync replay state entries.');
  const rawLen = readDenseArrayLength(
    rawEntries,
    'Malformed V5 sync replay state entries.'
  );
  const entries: KnowledgeSyncReplayEntryV1[] = [];
  for (let i = 0; i < rawLen; i += 1) {
    let rawItem: unknown;
    try {
      if (!Object.is(rawEntries.length, rawLen) || !hasOwn(rawEntries, i)) {
        throw new Error('Malformed V5 sync replay state entries.');
      }
      rawItem = rawEntries[i];
      if (!Object.is(rawEntries.length, rawLen)) {
        throw new Error('Malformed V5 sync replay state entries.');
      }
    } catch {
      throw new Error('Malformed V5 sync replay state entries.');
    }
    const item = asRecord(rawItem as CborValue);
    entries.push({
      requestId: asDigest(
        ownField(
          item,
          'requestId',
          'Malformed V5 sync replay state entries.'
        ) as CborValue | undefined
      ),
      expiresAt: asNumber(
        ownField(
          item,
          'expiresAt',
          'Malformed V5 sync replay state entries.'
        ) as CborValue | undefined
      ),
    });
  }
  try {
    if (!Object.is(rawEntries.length, rawLen)) {
      throw new Error('Malformed V5 sync replay state entries.');
    }
  } catch {
    throw new Error('Malformed V5 sync replay state entries.');
  }
  const state: KnowledgeSyncReplayStateV1 = {
    version: asNumber(
      ownField(record, 'version', 'Malformed V5 sync replay state.') as
        CborValue | undefined
    ) as 1,
    maxEntries: asNumber(
      ownField(record, 'maxEntries', 'Malformed V5 sync replay state.') as
        CborValue | undefined
    ),
    entries,
    cacheRoot: asDigest(
      ownField(record, 'cacheRoot', 'Malformed V5 sync replay state.') as
        CborValue | undefined
    ),
  };
  const snapped = validateReplayState(state);
  if (!bytesEqual(encodeReplayStateSnapshot(snapped), rawBytes))
    throw new Error('Non-canonical V5 sync replay state.');
  return snapped;
}

export type KnowledgeSyncExchangeVerificationOptionsV1 =
  KnowledgeSyncMessageVerificationOptionsV1 & {
    replayCache: KnowledgeSyncReplayCacheV1;
  };

export type KnowledgeSyncExchangeAsyncVerificationOptionsV1 =
  KnowledgeSyncMessageAsyncVerificationOptionsV1 & {
    replayCache: KnowledgeSyncReplayCacheV1;
  };

export type KnowledgeSyncTransportV1 = {
  request: (
    requestBytes: Uint8Array
  ) => ArrayBufferLike | Uint8Array | Promise<ArrayBufferLike | Uint8Array>;
};

export type KnowledgeSyncTransportExchangeOptionsV1 =
  KnowledgeSyncExchangeAsyncVerificationOptionsV1 & {
    transport: KnowledgeSyncTransportV1;
  };

export type KnowledgeSyncTransportExchangeResultV1 = {
  request: KnowledgeSyncRequestV1;
  response: KnowledgeSyncResponseV1;
  requestBytes: Uint8Array;
  responseBytes: Uint8Array;
};

export type KnowledgeSyncImageTransportV1 = {
  requestImage: (requestBytes: Uint8Array) =>
    | {
        responseBytes: ArrayBufferLike | Uint8Array;
        imageBytes: ArrayBufferLike | Uint8Array;
      }
    | Promise<{
        responseBytes: ArrayBufferLike | Uint8Array;
        imageBytes: ArrayBufferLike | Uint8Array;
      }>;
};

export type KnowledgeSyncImageTransportExchangeOptionsV1 =
  KnowledgeSyncExchangeAsyncVerificationOptionsV1 & {
    transport: KnowledgeSyncImageTransportV1;
  };

export type KnowledgeSyncImageTransportExchangeResultV1 =
  KnowledgeSyncTransportExchangeResultV1 & {
    image: KnowledgeImageV5;
    imageBytes: Uint8Array;
  };

/** Verify both signed messages, then atomically admit the request to replay protection. */
export function verifyKnowledgeSyncExchangeV5(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  options: KnowledgeSyncExchangeVerificationOptionsV1
): void {
  const { replayCache, verificationOptions } = snapshotExchangeOptions(options);
  const boundRequest = snapshotSyncRequest(request);
  verifyKnowledgeSyncRequestV5(boundRequest, verificationOptions);
  verifyKnowledgeSyncResponseV5(boundRequest, response, verificationOptions);
  replayCache.acceptVerifiedRequest(boundRequest, verificationOptions.now);
}

/** Async counterpart for WebCrypto and other asynchronous signature providers. */
export async function verifyKnowledgeSyncExchangeV5Async(
  request: KnowledgeSyncRequestV1,
  response: KnowledgeSyncResponseV1,
  options: KnowledgeSyncExchangeAsyncVerificationOptionsV1
): Promise<void> {
  const { replayCache, verificationOptions } = snapshotExchangeOptions(options);
  const boundRequest = snapshotSyncRequest(request);
  await verifyKnowledgeSyncRequestV5Async(boundRequest, verificationOptions);
  await verifyKnowledgeSyncResponseV5Async(
    boundRequest,
    response,
    verificationOptions
  );
  replayCache.acceptVerifiedRequest(boundRequest, verificationOptions.now);
}

/**
 * Carry one signed exchange over a host-provided byte transport. The adapter
 * verifies the outbound request before sending and admits replay state only
 * after the returned response has passed all checks.
 */
export async function exchangeKnowledgeSyncOverTransportV5(
  request: KnowledgeSyncRequestV1,
  options: KnowledgeSyncTransportExchangeOptionsV1
): Promise<KnowledgeSyncTransportExchangeResultV1> {
  const { replayCache, verificationOptions } = snapshotExchangeOptions(options);
  const transport = ownField(
    options as unknown as Record<string, unknown>,
    'transport',
    'Malformed V5 sync transport.'
  );
  const requestFn = isRecord(transport)
    ? ownField(transport, 'request', 'Malformed V5 sync transport.')
    : undefined;
  if (!isRecord(transport) || typeof requestFn !== 'function') {
    throw new Error('Malformed V5 sync transport.');
  }
  const boundRequest = snapshotSyncRequest(request);
  const requestBytes = encodeKnowledgeSyncRequestV1(boundRequest);
  await verifyKnowledgeSyncRequestV5Async(boundRequest, verificationOptions);
  if (replayCache.has(boundRequest.requestId, verificationOptions.now))
    throw new Error('V5 sync request replay detected.');
  const responseBytes = asTransportBytes(
    await (requestFn as KnowledgeSyncTransportV1['request']).call(
      transport,
      requestBytes.slice()
    )
  );
  const response = decodeKnowledgeSyncResponseV1(responseBytes);
  await verifyKnowledgeSyncResponseV5Async(
    boundRequest,
    response,
    verificationOptions
  );
  replayCache.acceptVerifiedRequest(boundRequest, verificationOptions.now);
  return { request: boundRequest, response, requestBytes, responseBytes };
}

/** Exchange signed metadata and a complete verified Knowledge Image over a host transport. */
export async function exchangeKnowledgeSyncImageOverTransportV5(
  request: KnowledgeSyncRequestV1,
  options: KnowledgeSyncImageTransportExchangeOptionsV1
): Promise<KnowledgeSyncImageTransportExchangeResultV1> {
  const { replayCache, verificationOptions } = snapshotExchangeOptions(options);
  const transport = ownField(
    options as unknown as Record<string, unknown>,
    'transport',
    'Malformed V5 sync image transport.'
  );
  const requestImageFn = isRecord(transport)
    ? ownField(transport, 'requestImage', 'Malformed V5 sync image transport.')
    : undefined;
  if (!isRecord(transport) || typeof requestImageFn !== 'function') {
    throw new Error('Malformed V5 sync image transport.');
  }
  const boundRequest = snapshotSyncRequest(request);
  const requestBytes = encodeKnowledgeSyncRequestV1(boundRequest);
  await verifyKnowledgeSyncRequestV5Async(boundRequest, verificationOptions);
  if (replayCache.has(boundRequest.requestId, verificationOptions.now))
    throw new Error('V5 sync request replay detected.');
  const transfer = await (
    requestImageFn as KnowledgeSyncImageTransportV1['requestImage']
  ).call(transport, requestBytes.slice());
  if (!isRecord(transfer))
    throw new Error('Malformed V5 sync transfer payload.');
  const responseBytes = asTransportBytes(
    ownField(transfer, 'responseBytes', 'Malformed V5 sync transfer payload.')
  );
  const imageBytes = asTransportBytes(
    ownField(transfer, 'imageBytes', 'Malformed V5 sync transfer payload.')
  );
  const response = decodeKnowledgeSyncResponseV1(responseBytes);
  await verifyKnowledgeSyncResponseV5Async(
    boundRequest,
    response,
    verificationOptions
  );
  const image = mountKnowledgeImageV5(imageBytes);
  if (image.stateRoot !== response.summary.stateRoot)
    throw new Error('V5 sync transfer image state root mismatch.');
  verifyKnowledgeSyncSummaryV5(image, response.summary);
  if (
    response.objectIds.some(
      (id) => !image.objects.some((object) => object.id === id)
    ) ||
    response.eventIds.some(
      (id) => !image.events.some((event) => event.id === id)
    )
  )
    throw new Error(
      'V5 sync transfer response references missing image records.'
    );
  replayCache.acceptVerifiedRequest(boundRequest, verificationOptions.now);
  return {
    request: boundRequest,
    response,
    requestBytes,
    responseBytes,
    image,
    imageBytes,
  };
}

type HostTypeCheck = (v: unknown) => boolean;
type BrandProbe = [Function | undefined, unknown[]];

const MAX_ARRAY_LENGTH = 0xffff_ffff;
const DENSE_SCAN_THRESHOLD = 256;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin as
  Function | undefined;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const OBJECT_TO_STRING = Object.prototype.toString;
const PROMISE_THEN = Promise.prototype.then;
const NOOP = (): void => {};
const WEAK_PROBE_KEY: object = {};
const WEAK_SET_HAS_CACHE = WeakSet.prototype.has;
const WEAK_SET_ADD_CACHE = WeakSet.prototype.add;
const CLEARED_NON_EXOTIC_OBJECTS = new WeakSet<object>();

const NODE_UTIL_TYPES: Record<string, HostTypeCheck> | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (
            id: string
          ) =>
            | Record<string, HostTypeCheck>
            | { types?: Record<string, HostTypeCheck> }
            | undefined;
        };
      }
    ).process;
    const direct = proc?.getBuiltinModule?.('node:util/types') as
      Record<string, HostTypeCheck> | undefined;
    if (direct && typeof direct.isDate === 'function') return direct;
    const utilMod = proc?.getBuiltinModule?.('node:util') as
      { types?: Record<string, HostTypeCheck> } | undefined;
    if (utilMod?.types && typeof utilMod.types.isDate === 'function') {
      return utilMod.types;
    }
  } catch {
    // Non-Node host
  }
  return undefined;
})();

const HOST_BRAND_CHECK_NAMES = [
  'isNativeError',
  'isDate',
  'isRegExp',
  'isMap',
  'isSet',
  'isWeakMap',
  'isWeakSet',
  'isPromise',
  'isBoxedPrimitive',
  'isAnyArrayBuffer',
  'isArrayBufferView',
  'isArgumentsObject',
  'isGeneratorObject',
  'isMapIterator',
  'isSetIterator',
  'isModuleNamespaceObject',
  'isExternal',
  'isAsyncFunction',
  'isDataView',
  'isTypedArray',
  'isKeyObject',
  'isCryptoKey',
] as const;

const HOST_BRAND_CHECKS: HostTypeCheck[] = NODE_UTIL_TYPES
  ? HOST_BRAND_CHECK_NAMES.map((name) => NODE_UTIL_TYPES[name]).filter(
      (fn): fn is HostTypeCheck => typeof fn === 'function'
    )
  : [];
const HOST_IS_PROMISE =
  typeof NODE_UTIL_TYPES?.isPromise === 'function'
    ? NODE_UTIL_TYPES.isPromise
    : undefined;
const HOST_IS_PROXY =
  typeof NODE_UTIL_TYPES?.isProxy === 'function'
    ? NODE_UTIL_TYPES.isProxy
    : undefined;

function getterOf(
  proto: object | undefined,
  key: string
): Function | undefined {
  if (!proto) return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

const ARR_ITER_NEXT = [][Symbol.iterator]().next as Function | undefined;
const STR_ITER_NEXT = ''[Symbol.iterator]().next as Function | undefined;
const RE_STR_ITER_NEXT = ''.matchAll(/a/g).next as Function | undefined;
const MAP_ITER_NEXT = new Map()[Symbol.iterator]().next as Function | undefined;
const SET_ITER_NEXT = new Set()[Symbol.iterator]().next as Function | undefined;
const GEN_RETURN = (function* () {})().return as Function | undefined;

const WELL_KNOWN_SYMBOLS = new Set<symbol>(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((entry): entry is symbol => typeof entry === 'symbol')
);

const DOM_EXCEPTION_GETTER: Function | undefined = (() => {
  if (typeof DOMException !== 'function') return undefined;
  let sampleNull: object;
  let sampleObj: object;
  try {
    sampleNull = Object.setPrototypeOf(new DOMException(''), null);
    sampleObj = Object.setPrototypeOf(new DOMException(''), Object.prototype);
  } catch {
    return undefined;
  }
  for (const key of ['name', 'message', 'code'] as const) {
    const getter = getterOf(DOMException.prototype, key);
    if (typeof getter !== 'function') continue;
    let rejectsPlain = false;
    try {
      Reflect.apply(getter, {}, []);
    } catch {
      rejectsPlain = true;
    }
    if (!rejectsPlain) continue;
    let rejectsPlainFields = false;
    try {
      Reflect.apply(getter, { name: 'x', message: 'y', code: 1 }, []);
    } catch {
      rejectsPlainFields = true;
    }
    if (!rejectsPlainFields) continue;
    try {
      Reflect.apply(getter, sampleNull, []);
      Reflect.apply(getter, sampleObj, []);
      return getter;
    } catch {
      // try next DOMException getter
    }
  }
  return undefined;
})();

const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => Symbol.keyFor(sym) === undefined && !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

const EVENT_TARGET_BRAND_SYMBOL: symbol | undefined = (() => {
  try {
    if (typeof EventTarget === 'function') {
      return Object.getOwnPropertySymbols(new EventTarget())[0];
    }
  } catch {
    // Host without EventTarget
  }
  return undefined;
})();

const ALWAYS_PROBES: BrandProbe[] = [
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [WEAK_PROBE_KEY],
  ],
  [typeof URL === 'function' ? getterOf(URL.prototype, 'href') : undefined, []],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortController === 'function'
      ? getterOf(AbortController.prototype, 'signal')
      : undefined,
    [],
  ],
  [
    typeof AbortSignal === 'function'
      ? getterOf(AbortSignal.prototype, 'aborted')
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function' ? getterOf(Blob.prototype, 'size') : undefined,
    [],
  ],
  [
    typeof EventTarget === 'function'
      ? EventTarget.prototype.removeEventListener
      : undefined,
    ['', null],
  ],
  [
    typeof Event === 'function' ? getterOf(Event.prototype, 'type') : undefined,
    [],
  ],
  [
    typeof ReadableStream === 'function'
      ? getterOf(ReadableStream.prototype, 'locked')
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.DateTimeFormat === 'function'
      ? Intl.DateTimeFormat.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.NumberFormat === 'function'
      ? Intl.NumberFormat.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.Collator === 'function'
      ? Intl.Collator.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? getterOf(TextEncoder.prototype, 'encoding')
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? getterOf(TextDecoder.prototype, 'encoding')
      : undefined,
    [],
  ],
  [Boolean.prototype.valueOf, []],
  [DOM_EXCEPTION_GETTER, []],
  [ARR_ITER_NEXT, []],
  [STR_ITER_NEXT, []],
  [RE_STR_ITER_NEXT, []],
];

const FALLBACK_ITER_PROBES: BrandProbe[] = [
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [GEN_RETURN, []],
];

const FALLBACK_PROBES: BrandProbe[] = [
  [getterOf(DataView.prototype, 'byteLength'), []],
  [ARRAY_BUFFER_BYTE_LENGTH, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH, []],
  [getterOf(Map.prototype, 'size'), []],
  [getterOf(Set.prototype, 'size'), []],
  [Date.prototype.valueOf, []],
  [getterOf(RegExp.prototype, 'source'), []],
  [Number.prototype.valueOf, []],
  [String.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [WeakMap.prototype.has, [WEAK_PROBE_KEY]],
  [WeakSet.prototype.has, [WEAK_PROBE_KEY]],
  [PROMISE_THEN, [NOOP, NOOP]],
];

function matchesProbeList(
  value: object,
  probes: readonly BrandProbe[]
): boolean {
  for (const [fn, args] of probes) {
    if (!fn) continue;
    try {
      const res = Reflect.apply(fn, value, args) as
        { catch?: (cb: () => void) => unknown } | undefined;
      if (fn === PROMISE_THEN && res && typeof res.catch === 'function') {
        res.catch(NOOP);
      }
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  return false;
}

function withSuppressedStackTrace(fn: () => boolean): boolean {
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  if (!desc?.writable) return fn();
  const target = Error as { stackTraceLimit?: unknown };
  const prev = desc.value;
  target.stackTraceLimit = 0;
  try {
    return fn();
  } finally {
    target.stackTraceLimit = prev;
  }
}

function isBuiltInExotic(value: object): boolean {
  if (typeof DOMException === 'function' && value === DOMException.prototype) {
    return true;
  }
  if (ArrayBuffer.isView(value)) return true;
  if (Symbol.toStringTag in value) return true;
  if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  const canCache = Boolean(HOST_IS_PROXY && !HOST_IS_PROXY(value));
  if (canCache && WEAK_SET_HAS_CACHE.call(CLEARED_NON_EXOTIC_OBJECTS, value)) {
    return false;
  }
  if (HOST_BRAND_CHECKS.length > 0) {
    for (const check of HOST_BRAND_CHECKS) {
      if (check(value)) {
        if (HOST_IS_PROMISE && HOST_IS_PROMISE(value)) {
          try {
            const derived = Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]) as
              { catch?: (cb: () => void) => unknown } | undefined;
            if (derived && typeof derived.catch === 'function') {
              derived.catch(NOOP);
            }
          } catch {
            // Ignore hostile constructor getter
          }
        }
        return true;
      }
    }
  }
  if (
    EVENT_TARGET_BRAND_SYMBOL !== undefined &&
    hasOwn(value, EVENT_TARGET_BRAND_SYMBOL)
  ) {
    return true;
  }
  if (DOM_EXCEPTION_BRAND_SYMBOLS.length > 0) {
    for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
      if (hasOwn(value, sym)) return true;
    }
  }
  const matchedProbe = withSuppressedStackTrace(() => {
    if (HOST_BRAND_CHECKS.length === 0) {
      if (value instanceof Error) return true;
      if (matchesProbeList(value, FALLBACK_PROBES)) return true;
      if (matchesProbeList(value, FALLBACK_ITER_PROBES)) return true;
    }
    return matchesProbeList(value, ALWAYS_PROBES);
  });
  if (matchedProbe) return true;
  if (canCache) {
    WEAK_SET_ADD_CACHE.call(CLEARED_NON_EXOTIC_OBJECTS, value);
  }
  return false;
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readDenseArrayLength(
  arr: unknown[],
  errorMessage: string,
  maxLength?: number
): number {
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new Error(errorMessage);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    len > MAX_ARRAY_LENGTH ||
    Object.is(len, -0) ||
    (maxLength !== undefined && len > maxLength)
  ) {
    throw new Error(errorMessage);
  }
  if (len === 0) return 0;
  try {
    if (!hasOwn(arr, 0) || !hasOwn(arr, len - 1)) {
      throw new Error(errorMessage);
    }
    if (
      len > DENSE_SCAN_THRESHOLD &&
      Object.getOwnPropertyNames(arr).length < len + 1
    ) {
      throw new Error(errorMessage);
    }
  } catch {
    throw new Error(errorMessage);
  }
  return len;
}

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (!buffer || typeof buffer !== 'object') return false;
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Reflect.apply(ARRAY_BUFFER_DETACHED, buffer, []) === true;
    } catch {
      // Non-ArrayBuffer (e.g. SharedArrayBuffer); fall through to view probe.
    }
  }
  try {
    new Uint8Array(buffer as ArrayBufferLike, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function isIntrinsicUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  try {
    if (!ArrayBuffer.isView(value)) return false;
    if (TYPED_ARRAY_TAG) {
      return TYPED_ARRAY_TAG.call(value) === 'Uint8Array';
    }
    return value instanceof Uint8Array;
  } catch {
    return false;
  }
}

function copyValidatedUint8Array(
  value: Uint8Array,
  errorMessage: string
): Uint8Array {
  try {
    if (TYPED_ARRAY_COPY_WITHIN) {
      Reflect.apply(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    }
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : value.buffer;
    if (isDetachedArrayBuffer(buffer)) throw new Error(errorMessage);
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? TYPED_ARRAY_BYTE_OFFSET.call(value)
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? TYPED_ARRAY_BYTE_LENGTH.call(value)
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
      throw new Error(errorMessage);
    }
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buffer, byteOffset, byteLength));
    return copy;
  } catch {
    throw new Error(errorMessage);
  }
}

function ownField(
  record: Record<string, unknown>,
  key: string,
  errorMessage = 'Malformed V5 sync replay state.'
): unknown {
  try {
    return hasOwn(record, key) ? record[key] : undefined;
  } catch {
    throw new Error(errorMessage);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    Object.getPrototypeOf(value);
    return !isBuiltInExotic(value);
  } catch {
    return false;
  }
}

function snapshotExchangeOptions<
  T extends
    | KnowledgeSyncExchangeVerificationOptionsV1
    | KnowledgeSyncExchangeAsyncVerificationOptionsV1,
>(
  options: T
): {
  replayCache: KnowledgeSyncReplayCacheV1;
  verificationOptions: Omit<T, 'replayCache'>;
} {
  if (!isRecord(options))
    throw new Error('Malformed V5 sync exchange options.');
  const cache = ownField(
    options,
    'replayCache',
    'Malformed V5 sync exchange options.'
  );
  let validCache = false;
  try {
    validCache =
      Boolean(cache) &&
      typeof cache === 'object' &&
      typeof (cache as KnowledgeSyncReplayCacheV1).acceptVerifiedRequest ===
        'function' &&
      typeof (cache as KnowledgeSyncReplayCacheV1).has === 'function';
  } catch {
    validCache = false;
  }
  if (!validCache) {
    throw new Error('Malformed V5 sync replay cache.');
  }
  const optRecord = options as unknown as Record<string, unknown>;
  const verificationOptions: Record<string, unknown> = {};
  for (const key of [
    'now',
    'resolveKey',
    'verifySignature',
    'expectedKeyringRoot',
  ]) {
    let present = false;
    let val: unknown;
    try {
      present = hasOwn(optRecord, key);
      if (present) val = optRecord[key];
    } catch {
      throw new Error('Malformed V5 sync exchange options.');
    }
    if (present) {
      Object.defineProperty(verificationOptions, key, {
        value: val,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return {
    replayCache: cache as KnowledgeSyncReplayCacheV1,
    verificationOptions: verificationOptions as unknown as Omit<
      T,
      'replayCache'
    >,
  };
}

function copyOwnUint8Array(value: unknown): Uint8Array | undefined {
  if (!isIntrinsicUint8Array(value)) return undefined;
  return copyValidatedUint8Array(value, 'Malformed V5 sync request.');
}

function snapshotDenseArray(value: unknown): unknown {
  if (value && typeof value === 'object') {
    try {
      Object.getPrototypeOf(value);
    } catch {
      throw new Error('Invalid V5 sync digest list.');
    }
  }
  if (!safeIsArray(value)) return value;
  const length = readDenseArrayLength(value, 'Invalid V5 sync digest list.');
  const copied: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    let item: unknown;
    try {
      if (!Object.is(value.length, length) || !hasOwn(value, i)) {
        throw new Error('Invalid V5 sync digest list.');
      }
      item = value[i];
      if (!Object.is(value.length, length)) {
        throw new Error('Invalid V5 sync digest list.');
      }
    } catch {
      throw new Error('Invalid V5 sync digest list.');
    }
    copied.push(item);
  }
  try {
    if (!Object.is(value.length, length)) {
      throw new Error('Invalid V5 sync digest list.');
    }
  } catch {
    throw new Error('Invalid V5 sync digest list.');
  }
  return copied;
}

function snapshotSummaryRecord(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const key of [
    'version',
    'sequence',
    'parents',
    'stateRoot',
    'commitDigest',
    'objectRoot',
    'eventRoot',
    'summaryRoot',
    'keyringRoot',
  ]) {
    let present = false;
    let raw: unknown;
    try {
      present = hasOwn(value, key);
      if (present) raw = value[key];
    } catch {
      throw new Error('Malformed V5 sync request.');
    }
    if (!present) continue;
    const copied = key === 'parents' ? snapshotDenseArray(raw) : raw;
    Object.defineProperty(out, key, {
      value: copied,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

function snapshotSyncRequest(
  request: KnowledgeSyncRequestV1
): KnowledgeSyncRequestV1 {
  if (!isRecord(request)) throw new Error('Malformed V5 sync request.');
  let keys: string[];
  try {
    keys = Object.keys(request);
  } catch {
    throw new Error('Malformed V5 sync request.');
  }
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    let val: unknown;
    try {
      val = (request as unknown as Record<string, unknown>)[key];
    } catch {
      throw new Error('Malformed V5 sync request.');
    }
    let snapped: unknown = val;
    if (key === 'nonce' || key === 'signature') {
      const bytes = copyOwnUint8Array(val);
      if (bytes !== undefined) snapped = bytes;
    } else if (key === 'summary') {
      snapped = snapshotSummaryRecord(val);
    } else if (key === 'wantObjectIds' || key === 'wantEventIds') {
      snapped = snapshotDenseArray(val);
    }
    Object.defineProperty(out, key, {
      value: snapped,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out as unknown as KnowledgeSyncRequestV1;
}

function asUint8ArrayBytes(input: unknown): Uint8Array {
  if (!isIntrinsicUint8Array(input)) {
    throw new Error('Malformed V5 sync replay state bytes.');
  }
  return copyValidatedUint8Array(
    input,
    'Malformed V5 sync replay state bytes.'
  );
}

function encodeReplayStateSnapshot(
  state: KnowledgeSyncReplayStateV1
): Uint8Array {
  return canonicalCbor({
    cacheRoot: state.cacheRoot,
    entries: state.entries,
    maxEntries: state.maxEntries,
    version: state.version,
  } as unknown as CborValue);
}

function validateDigest(value: Digest): void {
  digestBytes(value);
}
function validateNow(now: number): void {
  if (!isNonNegativeSafeInteger(now))
    throw new Error(
      'V5 sync replay cache time must be a non-negative safe integer.'
    );
}
function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
  return true;
}

function asTransportBytes(input: unknown): Uint8Array {
  let isView = false;
  try {
    isView = ArrayBuffer.isView(input);
  } catch {
    throw new Error('Malformed V5 sync transport bytes.');
  }
  if (isView) {
    if (!isIntrinsicUint8Array(input)) {
      throw new Error('Malformed V5 sync transport bytes.');
    }
    return copyValidatedUint8Array(input, 'Malformed V5 sync transport bytes.');
  }
  if (input && typeof input === 'object') {
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      let isAb = false;
      try {
        ARRAY_BUFFER_BYTE_LENGTH.call(input);
        isAb = true;
      } catch {
        isAb = false;
      }
      if (isAb) {
        if (isDetachedArrayBuffer(input)) {
          throw new Error('Malformed V5 sync transport bytes.');
        }
        try {
          const view = new Uint8Array(input as ArrayBuffer);
          const copy = new Uint8Array(view.byteLength);
          copy.set(view);
          return copy;
        } catch {
          throw new Error('Malformed V5 sync transport bytes.');
        }
      }
    } else {
      let isAb = false;
      try {
        isAb = input instanceof ArrayBuffer;
      } catch {
        throw new Error('Malformed V5 sync transport bytes.');
      }
      if (isAb) {
        if (isDetachedArrayBuffer(input)) {
          throw new Error('Malformed V5 sync transport bytes.');
        }
        try {
          const view = new Uint8Array(input as ArrayBuffer);
          const copy = new Uint8Array(view.byteLength);
          copy.set(view);
          return copy;
        } catch {
          throw new Error('Malformed V5 sync transport bytes.');
        }
      }
    }
    if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
      let isSab = false;
      try {
        SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(input);
        isSab = true;
      } catch {
        isSab = false;
      }
      if (isSab) {
        try {
          const view = new Uint8Array(input as SharedArrayBuffer);
          const copy = new Uint8Array(view.byteLength);
          copy.set(view);
          return copy;
        } catch {
          throw new Error('Malformed V5 sync transport bytes.');
        }
      }
    }
  }
  throw new Error('Malformed V5 sync transport bytes.');
}

function replayState(
  maxEntries: number,
  entries: Map<Digest, number>
): KnowledgeSyncReplayStateV1 {
  const ordered = [...entries]
    .map(([requestId, expiresAt]) => ({ requestId, expiresAt }))
    .sort((left, right) => compareUtf8(left.requestId, right.requestId));
  const body = { entries: ordered, maxEntries, version: 1 as const };
  return {
    ...body,
    cacheRoot: digestDomain(
      'sync-replay-cache',
      canonicalCbor(body as unknown as CborValue)
    ),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function validateReplayState(
  state: KnowledgeSyncReplayStateV1,
  isEntry = isRecord
): KnowledgeSyncReplayStateV1 {
  if (!isRecord(state)) throw new Error('Malformed V5 sync replay state.');
  const version = ownField(state, 'version', 'Malformed V5 sync replay state.');
  const maxEntries = ownField(
    state,
    'maxEntries',
    'Malformed V5 sync replay state.'
  );
  const entries = ownField(state, 'entries', 'Malformed V5 sync replay state.');
  const cacheRoot = ownField(
    state,
    'cacheRoot',
    'Malformed V5 sync replay state.'
  );
  if (
    version !== 1 ||
    typeof maxEntries !== 'number' ||
    !Number.isSafeInteger(maxEntries) ||
    maxEntries < 1 ||
    !safeIsArray(entries) ||
    !isDigest(cacheRoot)
  ) {
    throw new Error('Malformed V5 sync replay state.');
  }
  let entryCount: number;
  try {
    entryCount = entries.length;
  } catch {
    throw new Error('Malformed V5 sync replay state.');
  }
  if (
    typeof entryCount !== 'number' ||
    !Number.isSafeInteger(entryCount) ||
    entryCount < 0 ||
    entryCount > MAX_ARRAY_LENGTH ||
    Object.is(entryCount, -0) ||
    entryCount > maxEntries
  ) {
    throw new Error('Malformed V5 sync replay state.');
  }
  if (entryCount > 0) {
    try {
      if (!hasOwn(entries, 0) || !hasOwn(entries, entryCount - 1)) {
        throw new Error('Malformed V5 sync replay state entries.');
      }
      if (
        entryCount > DENSE_SCAN_THRESHOLD &&
        Object.getOwnPropertyNames(entries).length < entryCount + 1
      ) {
        throw new Error('Malformed V5 sync replay state entries.');
      }
    } catch {
      throw new Error('Malformed V5 sync replay state entries.');
    }
  }
  const normalizedEntries: KnowledgeSyncReplayEntryV1[] = [];
  for (let i = 0; i < entryCount; i++) {
    let entry: unknown;
    try {
      if (!Object.is(entries.length, entryCount) || !hasOwn(entries, i)) {
        throw new Error('Malformed V5 sync replay state entries.');
      }
      entry = entries[i];
      if (!Object.is(entries.length, entryCount)) {
        throw new Error('Malformed V5 sync replay state entries.');
      }
    } catch {
      throw new Error('Malformed V5 sync replay state entries.');
    }
    if (!isEntry(entry))
      throw new Error('Malformed V5 sync replay state entries.');
    const requestId = ownField(
      entry,
      'requestId',
      'Malformed V5 sync replay state entries.'
    );
    const expiresAt = ownField(
      entry,
      'expiresAt',
      'Malformed V5 sync replay state entries.'
    );
    if (
      !isDigest(requestId) ||
      !isNonNegativeSafeInteger(expiresAt) ||
      (i > 0 && compareUtf8(normalizedEntries[i - 1].requestId, requestId) >= 0)
    ) {
      throw new Error('Malformed V5 sync replay state entries.');
    }
    normalizedEntries.push({ requestId, expiresAt });
  }
  try {
    if (!Object.is(entries.length, entryCount)) {
      throw new Error('Malformed V5 sync replay state entries.');
    }
  } catch {
    throw new Error('Malformed V5 sync replay state entries.');
  }
  const body = { entries: normalizedEntries, maxEntries, version: 1 as const };
  if (
    digestDomain(
      'sync-replay-cache',
      canonicalCbor(body as unknown as CborValue)
    ) !== cacheRoot
  ) {
    throw new Error('V5 sync replay state root mismatch.');
  }
  return { ...body, cacheRoot };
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
function compareUtf8(left: string, right: string): number {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}
function asRecord(value: CborValue): Record<string, CborValue> {
  if (
    !value ||
    typeof value !== 'object' ||
    safeIsArray(value) ||
    isIntrinsicUint8Array(value)
  ) {
    throw new Error('Malformed V5 sync replay state map.');
  }
  return value as Record<string, CborValue>;
}
function asNumber(value: CborValue | undefined): number {
  const number = typeof value === 'bigint' ? Number(value) : value;
  if (
    typeof number !== 'number' ||
    !Number.isSafeInteger(number) ||
    Object.is(number, -0)
  ) {
    throw new Error('Malformed V5 sync replay state integer.');
  }
  return number;
}
function asDigest(value: CborValue | undefined): Digest {
  if (typeof value !== 'string' || !isDigest(value))
    throw new Error('Malformed V5 sync replay state digest.');
  return value;
}
