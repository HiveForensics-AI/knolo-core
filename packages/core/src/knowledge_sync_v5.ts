import {
  canonicalCbor,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';

export type KnowledgeSyncSummaryV1 = {
  version: 1;
  stateRoot: Digest;
  commitDigest: Digest;
  sequence: number;
  parents: Digest[];
  objectRoot: Digest;
  eventRoot: Digest;
  keyringRoot?: Digest;
  summaryRoot: Digest;
};

export type KnowledgeSyncRelationV1 =
  'equal' | 'local-ahead' | 'remote-ahead' | 'diverged';

export type KnowledgeSyncPlanV1 = {
  version: 1;
  relation: KnowledgeSyncRelationV1;
  local: KnowledgeSyncSummaryV1;
  remote: KnowledgeSyncSummaryV1;
  commonAncestor?: Digest;
  pullObjectIds: Digest[];
  pullEventIds: Digest[];
  planRoot: Digest;
};

export type KnowledgeFastForwardResultV1 = {
  image: KnowledgeImageV5;
  plan: KnowledgeSyncPlanV1;
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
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
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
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
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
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

function copyBinaryBytesStrict(input: unknown): Uint8Array {
  if (!input || typeof input !== 'object') {
    throw new Error('Malformed V5 remote knowledge image bytes.');
  }
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH
  ) {
    let tag: unknown;
    try {
      tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, input, []);
    } catch {
      throw new Error('Malformed V5 remote knowledge image bytes.');
    }
    if (tag === 'Uint8Array') {
      try {
        const buffer = REFLECT_APPLY(
          TYPED_ARRAY_BUFFER,
          input,
          []
        ) as ArrayBufferLike;
        if (isDetachedArrayBuffer(buffer)) {
          throw new Error('Malformed V5 remote knowledge image bytes.');
        }
        const offset = REFLECT_APPLY(
          TYPED_ARRAY_BYTE_OFFSET,
          input,
          []
        ) as number;
        const byteLength = REFLECT_APPLY(
          TYPED_ARRAY_BYTE_LENGTH,
          input,
          []
        ) as number;
        return new Uint8Array(buffer, offset, byteLength).slice();
      } catch {
        throw new Error('Malformed V5 remote knowledge image bytes.');
      }
    }
    if (tag !== undefined) {
      throw new Error('Malformed V5 remote knowledge image bytes.');
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    let isAb = false;
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, input, []);
      isAb = true;
    } catch {
      isAb = false;
    }
    if (isAb) {
      if (isDetachedArrayBuffer(input as ArrayBuffer)) {
        throw new Error('Malformed V5 remote knowledge image bytes.');
      }
      return new Uint8Array(input as ArrayBuffer).slice();
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, input, []);
      return new Uint8Array(input as SharedArrayBuffer).slice();
    } catch {
      // fall through
    }
  }
  throw new Error('Malformed V5 remote knowledge image bytes.');
}

function readDenseDigestList(value: unknown, errorMessage: string): Digest[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    isArr = false;
  }
  if (!isArr) throw new Error(errorMessage);
  const arr = value as unknown[];
  const len = arr.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    Object.keys(arr).length < len
  ) {
    throw new Error(errorMessage);
  }
  const out: Digest[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!REFLECT_APPLY(HAS_OWN, arr, [i])) throw new Error(errorMessage);
    const entry = arr[i];
    if (arr.length !== len) throw new Error(errorMessage);
    if (!isValidDigest(entry)) throw new Error(errorMessage);
    out.push(entry);
  }
  return out;
}

export function syncSummaryRootV1(
  summary: Omit<KnowledgeSyncSummaryV1, 'summaryRoot'>
): Digest {
  if (!isPlainRecord(summary)) {
    throw new Error('Malformed V5 sync summary.');
  }
  const version = ownProp(summary, 'version');
  const stateRoot = ownProp(summary, 'stateRoot');
  const commitDigest = ownProp(summary, 'commitDigest');
  const sequence = ownProp(summary, 'sequence');
  const parents = readDenseDigestList(
    ownProp(summary, 'parents'),
    'Malformed V5 sync summary.'
  );
  const objectRoot = ownProp(summary, 'objectRoot');
  const eventRoot = ownProp(summary, 'eventRoot');
  const keyringRoot = ownProp(summary, 'keyringRoot');
  if (
    version !== 1 ||
    !isValidDigest(stateRoot) ||
    !isValidDigest(commitDigest) ||
    typeof sequence !== 'number' ||
    !Number.isSafeInteger(sequence) ||
    Object.is(sequence, -0) ||
    sequence < 0 ||
    !isValidDigest(objectRoot) ||
    !isValidDigest(eventRoot) ||
    (keyringRoot !== undefined && !isValidDigest(keyringRoot))
  ) {
    throw new Error('Malformed V5 sync summary.');
  }
  return digestDomain(
    'sync-summary',
    canonicalCbor({
      commitDigest,
      eventRoot,
      keyringRoot: keyringRoot ?? null,
      objectRoot,
      parents,
      sequence,
      stateRoot,
      version,
    } as unknown as CborValue)
  );
}

const SHA256_DIGEST = /^sha256-[0-9a-f]{64}$/;

export function createKnowledgeSyncSummaryV1(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  keyringRoot?: Digest
): KnowledgeSyncSummaryV1 {
  if (keyringRoot !== undefined && !isValidDigest(keyringRoot)) {
    throw new Error('Malformed V5 sync keyring root.');
  }
  const image = isKnowledgeImage(input) ? input : mountKnowledgeImageV5(input);
  const summary = {
    version: 1 as const,
    stateRoot: image.stateRoot,
    commitDigest: image.commitDigest,
    sequence: image.commit.sequence,
    parents: [...image.commit.parents],
    objectRoot: image.commit.objectRoot,
    eventRoot: image.commit.eventRoot,
    ...(keyringRoot === undefined ? {} : { keyringRoot }),
  };
  return { ...summary, summaryRoot: syncSummaryRootV1(summary) };
}

export function verifyKnowledgeSyncSummaryV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  summary: KnowledgeSyncSummaryV1
): void {
  if (!isPlainRecord(summary)) {
    throw new Error('V5 sync summary root mismatch.');
  }
  const hasOwnKeyringRoot = REFLECT_APPLY(HAS_OWN, summary, ['keyringRoot']);
  const keyringRoot = hasOwnKeyringRoot
    ? (summary as Record<string, unknown>).keyringRoot
    : undefined;
  if (
    hasOwnKeyringRoot &&
    keyringRoot !== undefined &&
    !isValidDigest(keyringRoot)
  ) {
    throw new Error('Malformed V5 sync keyring root.');
  }
  if (
    !hasOwnKeyringRoot &&
    'keyringRoot' in summary &&
    summary.keyringRoot !== undefined
  ) {
    throw new Error('V5 sync summary root mismatch.');
  }
  const parents = readDenseDigestList(
    ownProp(summary, 'parents'),
    'V5 sync summary root mismatch.'
  );
  const version = ownProp(summary, 'version');
  const summaryRoot = ownProp(summary, 'summaryRoot');
  const stateRoot = ownProp(summary, 'stateRoot');
  const commitDigest = ownProp(summary, 'commitDigest');
  const sequence = ownProp(summary, 'sequence');
  const objectRoot = ownProp(summary, 'objectRoot');
  const eventRoot = ownProp(summary, 'eventRoot');
  if (typeof sequence === 'number' && Object.is(sequence, -0)) {
    throw new Error('V5 sync summary root mismatch.');
  }
  const expected = createKnowledgeSyncSummaryV1(
    input,
    keyringRoot as Digest | undefined
  );
  if (
    version !== 1 ||
    summaryRoot !== expected.summaryRoot ||
    stateRoot !== expected.stateRoot ||
    commitDigest !== expected.commitDigest ||
    sequence !== expected.sequence ||
    !sameStrings(parents, expected.parents) ||
    objectRoot !== expected.objectRoot ||
    eventRoot !== expected.eventRoot
  ) {
    throw new Error('V5 sync summary root mismatch.');
  }
}

export function compareKnowledgeSyncImagesV5(
  localInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  remoteInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  localKeyringRoot?: Digest,
  remoteKeyringRoot?: Digest
): KnowledgeSyncPlanV1 {
  const localImage = isKnowledgeImage(localInput)
    ? localInput
    : mountKnowledgeImageV5(localInput);
  const remoteImage = isKnowledgeImage(remoteInput)
    ? remoteInput
    : mountKnowledgeImageV5(remoteInput);
  const local = createKnowledgeSyncSummaryV1(localImage, localKeyringRoot);
  const remote = createKnowledgeSyncSummaryV1(remoteImage, remoteKeyringRoot);
  let relation: KnowledgeSyncRelationV1 = 'diverged';
  let commonAncestor: Digest | undefined;
  if (
    local.commitDigest === remote.commitDigest &&
    local.stateRoot === remote.stateRoot
  )
    relation = 'equal';
  else if (
    remote.parents.includes(local.commitDigest) &&
    remote.sequence > local.sequence
  ) {
    relation = 'remote-ahead';
    commonAncestor = local.commitDigest;
  } else if (
    local.parents.includes(remote.commitDigest) &&
    local.sequence > remote.sequence
  ) {
    relation = 'local-ahead';
    commonAncestor = remote.commitDigest;
  }
  const localObjectIds = new Set(localImage.objects.map((object) => object.id));
  const localEventIds = new Set(localImage.events.map((event) => event.id));
  const pullObjectIds =
    relation === 'remote-ahead'
      ? remoteImage.objects
          .map((object) => object.id)
          .filter((id) => !localObjectIds.has(id))
          .sort(compareUtf8)
      : [];
  const pullEventIds =
    relation === 'remote-ahead'
      ? remoteImage.events
          .map((event) => event.id)
          .filter((id) => !localEventIds.has(id))
          .sort(compareUtf8)
      : [];
  const planBody = {
    version: 1 as const,
    relation,
    local,
    remote,
    ...(commonAncestor === undefined ? {} : { commonAncestor }),
    pullObjectIds,
    pullEventIds,
  };
  return {
    ...planBody,
    planRoot: digestDomain(
      'sync-plan',
      canonicalCbor(planBody as unknown as CborValue)
    ),
  };
}

export function fastForwardKnowledgeImageV5(
  localInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  remoteInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  localKeyringRoot?: Digest,
  remoteKeyringRoot?: Digest
): KnowledgeFastForwardResultV1 {
  if (
    (localKeyringRoot !== undefined || remoteKeyringRoot !== undefined) &&
    localKeyringRoot !== remoteKeyringRoot
  )
    throw new Error('V5 fast-forward keyring roots do not match.');
  const remoteImage = mountVerifiedRemoteImage(remoteInput);
  const plan = compareKnowledgeSyncImagesV5(
    localInput,
    remoteImage,
    localKeyringRoot,
    remoteKeyringRoot
  );
  if (plan.relation !== 'remote-ahead')
    throw new Error(
      `V5 fast-forward requires a direct remote-ahead state, received ${plan.relation}.`
    );
  return { image: remoteImage, plan };
}

function mountVerifiedRemoteImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  if (isKnowledgeImage(input)) {
    if (!isPlainRecord(input)) {
      throw new Error('Malformed V5 remote knowledge image bytes.');
    }
    const bytes = copyBinaryBytesStrict(ownProp(input, 'bytes'));
    const stateRoot = ownProp(input, 'stateRoot');
    const commitDigest = ownProp(input, 'commitDigest');
    const mounted = mountKnowledgeImageV5(bytes);
    if (
      mounted.stateRoot !== stateRoot ||
      mounted.commitDigest !== commitDigest
    ) {
      throw new Error('V5 fast-forward remote image does not match its bytes.');
    }
    return mounted;
  }
  return mountKnowledgeImageV5(copyBinaryBytesStrict(input));
}

function sameStrings(left: string[], right: string[]): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}
function compareUtf8(left: string, right: string): number {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}
function isKnowledgeImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): input is KnowledgeImageV5 {
  return (
    typeof input === 'object' &&
    input !== null &&
    'stateRoot' in input &&
    'objects' in input
  );
}
function isValidDigest(value: unknown): value is Digest {
  return typeof value === 'string' && SHA256_DIGEST.test(value);
}
function ownProp<T extends object>(record: T, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? (record as Record<string, unknown>)[key]
    : undefined;
}
