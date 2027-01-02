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
  const image = mountVerifiedSyncImage(input);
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
  let hasOwnKeyringRoot: boolean;
  let keyringRoot: unknown;
  let parents: unknown;
  let version: unknown;
  let summaryRoot: unknown;
  let stateRoot: unknown;
  let commitDigest: unknown;
  let sequence: unknown;
  let objectRoot: unknown;
  let eventRoot: unknown;
  try {
    if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
      throw new Error('V5 sync summary root mismatch.');
    }
    hasOwnKeyringRoot = Object.prototype.hasOwnProperty.call(summary, 'keyringRoot');
    keyringRoot = hasOwnKeyringRoot ? (summary as Record<string, unknown>).keyringRoot : undefined;
    if (!hasOwnKeyringRoot && 'keyringRoot' in summary && summary.keyringRoot !== undefined) {
      throw new Error('V5 sync summary root mismatch.');
    }
    parents = ownProp(summary, 'parents');
    if (!Array.isArray(parents)) {
      throw new Error('V5 sync summary root mismatch.');
    }
    version = ownProp(summary, 'version');
    summaryRoot = ownProp(summary, 'summaryRoot');
    stateRoot = ownProp(summary, 'stateRoot');
    commitDigest = ownProp(summary, 'commitDigest');
    sequence = ownProp(summary, 'sequence');
    objectRoot = ownProp(summary, 'objectRoot');
    eventRoot = ownProp(summary, 'eventRoot');
  } catch {
    throw new Error('V5 sync summary root mismatch.');
  }
  if (hasOwnKeyringRoot && keyringRoot !== undefined && !isValidDigest(keyringRoot)) {
    throw new Error('Malformed V5 sync keyring root.');
  }
  const expected = createKnowledgeSyncSummaryV1(input, keyringRoot as Digest | undefined);
  let parentsMatch = false;
  try {
    parentsMatch = sameStrings(parents, expected.parents);
  } catch {
    parentsMatch = false;
  }
  if (
    version !== 1
    || summaryRoot !== expected.summaryRoot
    || stateRoot !== expected.stateRoot
    || commitDigest !== expected.commitDigest
    || sequence !== expected.sequence
    || !parentsMatch
    || objectRoot !== expected.objectRoot
    || eventRoot !== expected.eventRoot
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
  const localImage = mountVerifiedSyncImage(localInput);
  const remoteImage = mountVerifiedSyncImage(remoteInput);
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
  const localImage = mountVerifiedSyncImage(localInput);
  const remoteImage = mountVerifiedSyncImage(remoteInput);
  const plan = compareKnowledgeSyncImagesV5(localImage, remoteImage, localKeyringRoot, remoteKeyringRoot);
  if (plan.relation !== 'remote-ahead') throw new Error(`V5 fast-forward requires a direct remote-ahead state, received ${plan.relation}.`);
  return { image: remoteImage, plan };
}

function mountVerifiedSyncImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): KnowledgeImageV5 {
  if (isKnowledgeImage(input)) {
    let bytes: unknown;
    let stateRoot: unknown;
    let commitDigest: unknown;
    try {
      bytes = ownProp(input, 'bytes');
      stateRoot = ownProp(input, 'stateRoot');
      commitDigest = ownProp(input, 'commitDigest');
    } catch {
      throw new Error('Malformed V5 sync knowledge image.');
    }
    let isBinary = false;
    try {
      isBinary =
        bytes instanceof Uint8Array ||
        bytes instanceof ArrayBuffer ||
        (typeof SharedArrayBuffer !== 'undefined' &&
          bytes instanceof SharedArrayBuffer);
    } catch {
      isBinary = false;
    }
    if (!isBinary) {
      throw new Error('Malformed V5 remote knowledge image bytes.');
    }
    const mounted = mountKnowledgeImageV5(
      bytes as Uint8Array | ArrayBufferLike
    );
    if (mounted.stateRoot !== stateRoot || mounted.commitDigest !== commitDigest) {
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
function isKnowledgeImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): input is KnowledgeImageV5 {
  if (typeof input !== 'object' || input === null) return false;
  try {
    return 'stateRoot' in input && 'objects' in input;
  } catch {
    return false;
  }
}
function isValidDigest(value: unknown): value is Digest { return typeof value === 'string' && SHA256_DIGEST.test(value); }
function ownProp<T extends object>(record: T, key: string): unknown { return Object.prototype.hasOwnProperty.call(record, key) ? (record as Record<string, unknown>)[key] : undefined; }
