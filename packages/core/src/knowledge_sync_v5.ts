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

export type KnowledgeSyncRelationV1 = 'equal' | 'local-ahead' | 'remote-ahead' | 'diverged';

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

export function syncSummaryRootV1(summary: Omit<KnowledgeSyncSummaryV1, 'summaryRoot'>): Digest {
  return digestDomain('sync-summary', canonicalCbor({
    commitDigest: summary.commitDigest,
    eventRoot: summary.eventRoot,
    keyringRoot: summary.keyringRoot ?? null,
    objectRoot: summary.objectRoot,
    parents: summary.parents,
    sequence: summary.sequence,
    stateRoot: summary.stateRoot,
    version: summary.version,
  } as unknown as CborValue));
}

const SHA256_DIGEST = /^sha256-[0-9a-f]{64}$/;

export function createKnowledgeSyncSummaryV1(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array, keyringRoot?: Digest): KnowledgeSyncSummaryV1 {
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

export function verifyKnowledgeSyncSummaryV5(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array, summary: KnowledgeSyncSummaryV1): void {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    throw new Error('V5 sync summary root mismatch.');
  }
  const hasOwnKeyringRoot = Object.prototype.hasOwnProperty.call(summary, 'keyringRoot');
  const keyringRoot = hasOwnKeyringRoot ? (summary as Record<string, unknown>).keyringRoot : undefined;
  if (hasOwnKeyringRoot && keyringRoot !== undefined && !isValidDigest(keyringRoot)) {
    throw new Error('Malformed V5 sync keyring root.');
  }
  if (!hasOwnKeyringRoot && 'keyringRoot' in summary && summary.keyringRoot !== undefined) {
    throw new Error('V5 sync summary root mismatch.');
  }
  const parents = ownProp(summary, 'parents');
  if (!Array.isArray(parents)) {
    throw new Error('V5 sync summary root mismatch.');
  }
  const expected = createKnowledgeSyncSummaryV1(input, keyringRoot as Digest | undefined);
  if (
    ownProp(summary, 'version') !== 1
    || ownProp(summary, 'summaryRoot') !== expected.summaryRoot
    || ownProp(summary, 'stateRoot') !== expected.stateRoot
    || ownProp(summary, 'commitDigest') !== expected.commitDigest
    || ownProp(summary, 'sequence') !== expected.sequence
    || !sameStrings(parents, expected.parents)
    || ownProp(summary, 'objectRoot') !== expected.objectRoot
    || ownProp(summary, 'eventRoot') !== expected.eventRoot
  ) {
    throw new Error('V5 sync summary root mismatch.');
  }
}

export function compareKnowledgeSyncImagesV5(
  localInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  remoteInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  localKeyringRoot?: Digest,
  remoteKeyringRoot?: Digest,
): KnowledgeSyncPlanV1 {
  const localImage = isKnowledgeImage(localInput) ? localInput : mountKnowledgeImageV5(localInput);
  const remoteImage = isKnowledgeImage(remoteInput) ? remoteInput : mountKnowledgeImageV5(remoteInput);
  const local = createKnowledgeSyncSummaryV1(localImage, localKeyringRoot);
  const remote = createKnowledgeSyncSummaryV1(remoteImage, remoteKeyringRoot);
  let relation: KnowledgeSyncRelationV1 = 'diverged';
  let commonAncestor: Digest | undefined;
  if (local.commitDigest === remote.commitDigest && local.stateRoot === remote.stateRoot) relation = 'equal';
  else if (remote.parents.includes(local.commitDigest) && remote.sequence > local.sequence) { relation = 'remote-ahead'; commonAncestor = local.commitDigest; }
  else if (local.parents.includes(remote.commitDigest) && local.sequence > remote.sequence) { relation = 'local-ahead'; commonAncestor = remote.commitDigest; }
  const localObjectIds = new Set(localImage.objects.map((object) => object.id));
  const localEventIds = new Set(localImage.events.map((event) => event.id));
  const pullObjectIds = relation === 'remote-ahead' ? remoteImage.objects.map((object) => object.id).filter((id) => !localObjectIds.has(id)).sort(compareUtf8) : [];
  const pullEventIds = relation === 'remote-ahead' ? remoteImage.events.map((event) => event.id).filter((id) => !localEventIds.has(id)).sort(compareUtf8) : [];
  const planBody = { version: 1 as const, relation, local, remote, ...(commonAncestor === undefined ? {} : { commonAncestor }), pullObjectIds, pullEventIds };
  return { ...planBody, planRoot: digestDomain('sync-plan', canonicalCbor(planBody as unknown as CborValue)) };
}

export function fastForwardKnowledgeImageV5(
  localInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  remoteInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  localKeyringRoot?: Digest,
  remoteKeyringRoot?: Digest,
): KnowledgeFastForwardResultV1 {
  if ((localKeyringRoot !== undefined || remoteKeyringRoot !== undefined) && localKeyringRoot !== remoteKeyringRoot) throw new Error('V5 fast-forward keyring roots do not match.');
  const remoteImage = mountVerifiedRemoteImage(remoteInput);
  const plan = compareKnowledgeSyncImagesV5(localInput, remoteImage, localKeyringRoot, remoteKeyringRoot);
  if (plan.relation !== 'remote-ahead') throw new Error(`V5 fast-forward requires a direct remote-ahead state, received ${plan.relation}.`);
  return { image: remoteImage, plan };
}

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype) as object;
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get as ((this: unknown) => string | undefined) | undefined;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get as ((this: unknown) => number) | undefined;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer === 'function'
    ? (Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get as ((this: unknown) => number) | undefined)
    : undefined;

function isBinaryBytes(value: unknown): value is Uint8Array | ArrayBufferLike {
  if (!value || typeof value !== 'object') return false;
  if (typedArrayTagGetter) {
    try {
      if (typedArrayTagGetter.call(value) === 'Uint8Array') return true;
    } catch {
      // Not a TypedArray.
    }
  }
  if (arrayBufferByteLengthGetter) {
    try {
      arrayBufferByteLengthGetter.call(value);
      return true;
    } catch {
      // Not an ArrayBuffer.
    }
  }
  if (sharedArrayBufferByteLengthGetter) {
    try {
      sharedArrayBufferByteLengthGetter.call(value);
      return true;
    } catch {
      // Not a SharedArrayBuffer.
    }
  }
  return false;
}

function ownDataValue(
  record: object,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    return { ok: false };
  }
  if (descriptor === undefined) return { ok: true, value: undefined };
  if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { ok: true, value: descriptor.value };
  }
  if (typeof descriptor.get === 'function') {
    try {
      return { ok: true, value: descriptor.get.call(record) };
    } catch {
      return { ok: false };
    }
  }
  return { ok: false };
}

function mountVerifiedRemoteImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): KnowledgeImageV5 {
  if (isKnowledgeImage(input)) {
    const bytes = ownDataValue(input, 'bytes');
    const stateRoot = ownDataValue(input, 'stateRoot');
    const commitDigest = ownDataValue(input, 'commitDigest');
    if (
      !bytes.ok ||
      !stateRoot.ok ||
      !commitDigest.ok ||
      !isBinaryBytes(bytes.value)
    ) {
      throw new Error('Malformed V5 remote knowledge image bytes.');
    }
    const mounted = mountKnowledgeImageV5(bytes.value);
    if (mounted.stateRoot !== stateRoot.value || mounted.commitDigest !== commitDigest.value) {
      throw new Error('V5 fast-forward remote image does not match its bytes.');
    }
    return mounted;
  }
  return mountKnowledgeImageV5(input);
}

function sameStrings(left: unknown[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index++) {
    if (!Object.prototype.hasOwnProperty.call(left, index) || left[index] !== right[index]) return false;
  }
  return true;
}
function compareUtf8(left: string, right: string): number { const a = new TextEncoder().encode(left); const b = new TextEncoder().encode(right); for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; }
function isKnowledgeImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): input is KnowledgeImageV5 { return typeof input === 'object' && input !== null && 'stateRoot' in input && 'objects' in input; }
function isValidDigest(value: unknown): value is Digest { return typeof value === 'string' && SHA256_DIGEST.test(value); }
function ownProp<T extends object>(record: T, key: string): unknown { return Object.prototype.hasOwnProperty.call(record, key) ? (record as Record<string, unknown>)[key] : undefined; }
