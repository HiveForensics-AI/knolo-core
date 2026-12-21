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

export function syncSummaryRootV1(
  summary: Omit<KnowledgeSyncSummaryV1, 'summaryRoot'>
): Digest {
  if (!isPlainObject(summary)) {
    throw new Error('Malformed V5 sync summary.');
  }
  const version = ownProp(summary, 'version');
  const stateRoot = ownProp(summary, 'stateRoot');
  const commitDigest = ownProp(summary, 'commitDigest');
  const sequence = ownProp(summary, 'sequence');
  const parents = ownProp(summary, 'parents');
  const objectRoot = ownProp(summary, 'objectRoot');
  const eventRoot = ownProp(summary, 'eventRoot');
  const keyringRoot = ownProp(summary, 'keyringRoot');
  if (typeof sequence === 'number' && Object.is(sequence, -0)) {
    throw new Error('Malformed V5 sync summary.');
  }
  if (!Array.isArray(parents)) {
    throw new Error('Malformed V5 sync summary.');
  }
  const snappedParents: unknown[] = [];
  for (let i = 0; i < parents.length; i += 1) {
    if (!hasOwn(parents, i)) {
      throw new Error('Malformed V5 sync summary.');
    }
    snappedParents.push(parents[i]);
  }
  return digestDomain(
    'sync-summary',
    canonicalCbor({
      commitDigest,
      eventRoot,
      keyringRoot: keyringRoot ?? null,
      objectRoot,
      parents: snappedParents,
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
  if (!isPlainObject(summary)) {
    throw new Error('V5 sync summary root mismatch.');
  }
  const hasOwnKeyringRoot = Object.prototype.hasOwnProperty.call(
    summary,
    'keyringRoot'
  );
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
  const parents = ownProp(summary, 'parents');
  if (!Array.isArray(parents)) {
    throw new Error('V5 sync summary root mismatch.');
  }
  const snappedParents: string[] = [];
  for (let i = 0; i < parents.length; i += 1) {
    if (!hasOwn(parents, i) || typeof parents[i] !== 'string') {
      throw new Error('V5 sync summary root mismatch.');
    }
    snappedParents.push(parents[i]);
  }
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
    !sameStrings(snappedParents, expected.parents) ||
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
    const bytes = ownProp(input, 'bytes');
    const stateRoot = ownProp(input, 'stateRoot');
    const commitDigest = ownProp(input, 'commitDigest');
    const copied = copyBinaryBytes(bytes);
    if (!copied) {
      throw new Error('Malformed V5 remote knowledge image bytes.');
    }
    const mounted = mountKnowledgeImageV5(copied);
    if (
      mounted.stateRoot !== stateRoot ||
      mounted.commitDigest !== commitDigest
    ) {
      throw new Error('V5 fast-forward remote image does not match its bytes.');
    }
    return mounted;
  }
  return mountKnowledgeImageV5(input);
}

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
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_SLICE = ArrayBuffer.prototype.slice;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function isUint8ArrayBrand(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value))
    return false;
  try {
    return TYPED_ARRAY_TAG
      ? TYPED_ARRAY_TAG.call(value) === 'Uint8Array'
      : value instanceof Uint8Array;
  } catch {
    return false;
  }
}

function isArrayBufferBrand(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  if (!ARRAY_BUFFER_BYTE_LENGTH) return value instanceof ArrayBuffer;
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {
    return false;
  }
}

function isSharedArrayBufferBrand(value: unknown): value is SharedArrayBuffer {
  if (!value || typeof value !== 'object' || !SHARED_ARRAY_BUFFER_BYTE_LENGTH)
    return false;
  try {
    SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {
    return false;
  }
}

function copyBinaryBytes(value: unknown): Uint8Array | null {
  if (isUint8ArrayBrand(value)) {
    try {
      const buffer = TYPED_ARRAY_BUFFER
        ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
        : value.buffer;
      if (isArrayBufferBrand(buffer)) {
        ARRAY_BUFFER_SLICE.call(buffer, 0, 0);
      } else if (!isSharedArrayBufferBrand(buffer)) {
        return null;
      }
      const byteOffset = TYPED_ARRAY_BYTE_OFFSET
        ? Number(TYPED_ARRAY_BYTE_OFFSET.call(value))
        : value.byteOffset;
      const byteLength = TYPED_ARRAY_BYTE_LENGTH
        ? Number(TYPED_ARRAY_BYTE_LENGTH.call(value))
        : value.byteLength;
      const view = new Uint8Array(buffer, byteOffset, byteLength);
      const copy = new Uint8Array(byteLength);
      copy.set(view);
      return copy;
    } catch {
      return null;
    }
  }
  if (isArrayBufferBrand(value)) {
    try {
      ARRAY_BUFFER_SLICE.call(value, 0, 0);
      const view = new Uint8Array(value);
      const copy = new Uint8Array(view.byteLength);
      copy.set(view);
      return copy;
    } catch {
      return null;
    }
  }
  if (isSharedArrayBufferBrand(value)) {
    const view = new Uint8Array(value);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  return null;
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (ArrayBuffer.isView(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
    isPlainObject(input) &&
    hasOwn(input, 'stateRoot') &&
    hasOwn(input, 'objects')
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
