import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeEventV1,
  type KnowledgeImageV5,
  type KnowledgeObjectInput,
} from './knowledge_image_v5.js';
import {
  createKnowledgeSyncSummaryV1,
  syncSummaryRootV1,
  type KnowledgeSyncSummaryV1,
} from './knowledge_sync_v5.js';

export type KnowledgeMergeConflictV1 = {
  kind: 'event-target' | 'commit-field' | 'view';
  key: string;
  ancestor: Digest | null;
  local: Digest[];
  remote: Digest[];
};

export type KnowledgeMergePlanV1 = {
  version: 1;
  relation: 'diverged';
  ancestor: KnowledgeSyncSummaryV1;
  local: KnowledgeSyncSummaryV1;
  remote: KnowledgeSyncSummaryV1;
  localOnlyObjectIds: Digest[];
  remoteOnlyObjectIds: Digest[];
  localOnlyEventIds: Digest[];
  remoteOnlyEventIds: Digest[];
  conflicts: KnowledgeMergeConflictV1[];
  planRoot: Digest;
};

export type KnowledgeMergeDecisionV1 = {
  kind: KnowledgeMergeConflictV1['kind'];
  key: string;
  choice: 'local' | 'remote';
};

export type KnowledgeMergeResolutionV1 = {
  decisions: KnowledgeMergeDecisionV1[];
};

export type KnowledgeMergeApplyOptionsV1 = {
  plan: KnowledgeMergePlanV1;
  resolution: KnowledgeMergeResolutionV1;
  authorize: (plan: KnowledgeMergePlanV1, resolution: KnowledgeMergeResolutionV1) => boolean;
  actor?: string;
};

export type KnowledgeMergeResultV1 = {
  image: KnowledgeImageV5;
  plan: KnowledgeMergePlanV1;
  resolution: KnowledgeMergeResolutionV1;
};

/**
 * Produce a deterministic, read-only merge plan for two direct child branches.
 * No object/event is copied and no branch is mutated.
 */
export function planKnowledgeSyncMergeV5(
  localInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  remoteInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  ancestorInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  localKeyringRoot?: Digest,
  remoteKeyringRoot?: Digest,
  ancestorKeyringRoot?: Digest,
): KnowledgeMergePlanV1 {
  const localImage = normalizeImage(localInput);
  const remoteImage = normalizeImage(remoteInput);
  const ancestorImage = normalizeImage(ancestorInput);
  const local = createKnowledgeSyncSummaryV1(localImage, localKeyringRoot);
  const remote = createKnowledgeSyncSummaryV1(remoteImage, remoteKeyringRoot);
  const ancestor = createKnowledgeSyncSummaryV1(ancestorImage, ancestorKeyringRoot);
  if (local.commitDigest === remote.commitDigest || local.stateRoot === remote.stateRoot) throw new Error('V5 merge planning requires divergent images.');
  if (!local.parents.includes(ancestor.commitDigest) || !remote.parents.includes(ancestor.commitDigest) || local.sequence <= ancestor.sequence || remote.sequence <= ancestor.sequence) throw new Error(`V5 merge planning requires both images to directly descend from the supplied ancestor. ${descentProblem(local, remote, ancestor)}`);
  if (local.keyringRoot !== remote.keyringRoot || local.keyringRoot !== ancestor.keyringRoot) throw new Error('V5 merge planning requires matching keyring roots. Pass the same keyring root for the local, the remote and the ancestor image, or none.');

  const ancestorObjectIds = new Set(ancestorImage.objects.map((object) => object.id));
  const ancestorEventIds = new Set(ancestorImage.events.map((event) => event.id));
  const localOnlyObjectIds = onlyIds(localImage.objects.map((object) => object.id), ancestorObjectIds);
  const remoteOnlyObjectIds = onlyIds(remoteImage.objects.map((object) => object.id), ancestorObjectIds);
  const localOnlyEventIds = onlyIds(localImage.events.map((event) => event.id), ancestorEventIds);
  const remoteOnlyEventIds = onlyIds(remoteImage.events.map((event) => event.id), ancestorEventIds);
  const conflicts = [...eventTargetConflicts(localImage, remoteImage, ancestorEventIds), ...commitFieldConflicts(localImage, remoteImage, ancestorImage), ...viewConflicts(localImage, remoteImage, ancestorImage)]
    .sort((left, right) => compareUtf8(`${left.kind}\0${left.key}`, `${right.kind}\0${right.key}`));
  const body = {
    version: 1 as const,
    relation: 'diverged' as const,
    ancestor,
    local,
    remote,
    localOnlyObjectIds,
    remoteOnlyObjectIds,
    localOnlyEventIds,
    remoteOnlyEventIds,
    conflicts,
  };
  return { ...body, planRoot: digestDomain('merge-plan', canonicalCbor(body as unknown as CborValue)) };
}

export function verifyKnowledgeMergePlanV5(plan: KnowledgeMergePlanV1): void {
  if (!isPlainRecord(plan)) throw new Error('V5 merge plan root mismatch.');
  if (plan.version !== 1 || plan.relation !== 'diverged' || !plan.ancestor || !plan.local || !plan.remote || !Array.isArray(plan.conflicts) || plan.planRoot !== digestDomain('merge-plan', canonicalCbor({
    version: 1,
    relation: 'diverged',
    ancestor: plan.ancestor,
    local: plan.local,
    remote: plan.remote,
    localOnlyObjectIds: plan.localOnlyObjectIds,
    remoteOnlyObjectIds: plan.remoteOnlyObjectIds,
    localOnlyEventIds: plan.localOnlyEventIds,
    remoteOnlyEventIds: plan.remoteOnlyEventIds,
    conflicts: plan.conflicts,
  } as unknown as CborValue))) throw new Error('V5 merge plan root mismatch.');
  validateSummary(plan.ancestor);
  validateSummary(plan.local);
  validateSummary(plan.remote);
  validateIds(plan.localOnlyObjectIds);
  validateIds(plan.remoteOnlyObjectIds);
  validateIds(plan.localOnlyEventIds);
  validateIds(plan.remoteOnlyEventIds);
  for (const conflict of plan.conflicts) {
    const validSides =
      conflict.kind === 'view'
        ? (conflict.local.length > 0 && conflict.remote.length > 0) ||
          (conflict.ancestor !== null && (conflict.local.length > 0) !== (conflict.remote.length > 0))
        : conflict.local.length > 0 && conflict.remote.length > 0;
    if (!['event-target', 'commit-field', 'view'].includes(conflict.kind) || !conflict.key || !validSides || (conflict.ancestor !== null && !isDigest(conflict.ancestor))) throw new Error('Malformed V5 merge conflict.');
    validateIds(conflict.local);
    validateIds(conflict.remote);
  }
}

/**
 * Apply an explicitly authorized resolution as a new two-parent image.
 * Verification and authorization happen before image construction; the input
 * branches are never mutated.
 */
export function applyKnowledgeSyncMergeV5(
  localInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  remoteInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  ancestorInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  options: KnowledgeMergeApplyOptionsV1,
  localKeyringRoot?: Digest,
  remoteKeyringRoot?: Digest,
  ancestorKeyringRoot?: Digest,
): KnowledgeMergeResultV1 {
  if (!isPlainRecord(options)) throw new Error('Malformed V5 merge apply options.');
  const suppliedPlan = ownField(options, 'plan') as KnowledgeMergePlanV1;
  const suppliedResolution = ownField(options, 'resolution') as KnowledgeMergeResolutionV1;
  const authorize = ownField(options, 'authorize') as KnowledgeMergeApplyOptionsV1['authorize'];
  const actor = ownField(options, 'actor') as string | undefined;
  if (typeof authorize !== 'function') throw new Error('V5 merge authorization rejected.');
  const localImage = normalizeImage(localInput);
  const remoteImage = normalizeImage(remoteInput);
  const ancestorImage = normalizeImage(ancestorInput);
  verifyKnowledgeMergePlanV5(suppliedPlan);
  const expectedPlan = planKnowledgeSyncMergeV5(localImage, remoteImage, ancestorImage, localKeyringRoot, remoteKeyringRoot, ancestorKeyringRoot);
  if (expectedPlan.planRoot !== suppliedPlan.planRoot) throw new Error(`V5 merge plan does not match the supplied images. ${planMismatch({ ...options, plan: suppliedPlan }, expectedPlan)}`);
  const resolution = normalizeResolution(expectedPlan, suppliedResolution);
  if (authorize(expectedPlan, resolution) !== true) throw new Error('V5 merge authorization rejected.');

  const decisions = new Map(resolution.decisions.map((decision) => [`${decision.kind}\0${decision.key}`, decision.choice]));
  const conflictingLocalEventIds = new Set(expectedPlan.conflicts.filter((conflict) => conflict.kind === 'event-target' && decisions.get(`event-target\0${conflict.key}`) === 'remote').flatMap((conflict) => conflict.local));
  const conflictingRemoteEventIds = new Set(expectedPlan.conflicts.filter((conflict) => conflict.kind === 'event-target' && decisions.get(`event-target\0${conflict.key}`) === 'local').flatMap((conflict) => conflict.remote));
  const localOnlyEventIds = new Set(expectedPlan.localOnlyEventIds);
  const remoteOnlyEventIds = new Set(expectedPlan.remoteOnlyEventIds);
  const seenEventIds = new Set<Digest>();
  const preservedEvents = [
    ...localImage.events.filter((event) => localOnlyEventIds.has(event.id) && !conflictingLocalEventIds.has(event.id)),
    ...remoteImage.events.filter((event) => remoteOnlyEventIds.has(event.id) && !conflictingRemoteEventIds.has(event.id)),
  ].filter((event) => {
    if (seenEventIds.has(event.id)) return false;
    seenEventIds.add(event.id);
    return true;
  });
  const localOnlyObjectIds = new Set(expectedPlan.localOnlyObjectIds);
  const remoteOnlyObjectIds = new Set(expectedPlan.remoteOnlyObjectIds);
  const seenObjectIds = new Set<Digest>();
  const objects: KnowledgeObjectInput[] = [...localImage.objects, ...remoteImage.objects]
    .filter((object) => {
      if (!localOnlyObjectIds.has(object.id) && !remoteOnlyObjectIds.has(object.id)) return false;
      if (seenObjectIds.has(object.id)) return false;
      seenObjectIds.add(object.id);
      return true;
    })
    .map((object) => ({ id: object.id, kind: object.kind, bytes: new Uint8Array(object.bytes), meta: { ...object.meta } }));
  const views = resolveViews(localImage, remoteImage, ancestorImage, decisions);
  const commitOverrides = {
    views,
    schemaRoot: resolveCommitField('schemaRoot', localImage, remoteImage, ancestorImage, decisions),
    policyRoot: resolveCommitField('policyRoot', localImage, remoteImage, ancestorImage, decisions),
    runtimeContract: resolveCommitField('runtimeContract', localImage, remoteImage, ancestorImage, decisions),
  };
  const merged = createKnowledgeImageV5({
    baseImage: ancestorImage,
    parents: [localImage.commitDigest, remoteImage.commitDigest],
    sequence: Math.max(localImage.commit.sequence, remoteImage.commit.sequence) + 1,
    objects,
    events: [],
    preservedEvents,
    actor: actor ?? 'knolo-merge',
    commitOverrides,
  });
  return { image: mountKnowledgeImageV5(merged.bytes), plan: expectedPlan, resolution };
}

function eventTargetConflicts(local: KnowledgeImageV5, remote: KnowledgeImageV5, ancestorEventIds: Set<Digest>): KnowledgeMergeConflictV1[] {
  const localByTarget = groupEventIds(local, ancestorEventIds);
  const remoteByTarget = groupEventIds(remote, ancestorEventIds);
  const targets = [...new Set([...localByTarget.keys(), ...remoteByTarget.keys()])].sort(compareUtf8);
  return targets.flatMap((target) => {
    const left = localByTarget.get(target) ?? [];
    const right = remoteByTarget.get(target) ?? [];
    if (!left.length || !right.length || sameIds(left, right)) return [];
    return [{ kind: 'event-target' as const, key: target, ancestor: null, local: left, remote: right }];
  });
}

function commitFieldConflicts(local: KnowledgeImageV5, remote: KnowledgeImageV5, ancestor: KnowledgeImageV5): KnowledgeMergeConflictV1[] {
  const fields: Array<keyof KnowledgeImageV5['commit']> = ['schemaRoot', 'policyRoot', 'runtimeContract'];
  return fields.flatMap((field) => {
    const base = ancestor.commit[field] as Digest;
    const left = local.commit[field] as Digest;
    const right = remote.commit[field] as Digest;
    return left !== base && right !== base && left !== right ? [{ kind: 'commit-field' as const, key: field, ancestor: base, local: [left], remote: [right] }] : [];
  });
}

function ownView(views: Record<string, Digest>, key: string): Digest | undefined {
  return Object.prototype.hasOwnProperty.call(views, key) ? views[key] : undefined;
}

function viewConflicts(local: KnowledgeImageV5, remote: KnowledgeImageV5, ancestor: KnowledgeImageV5): KnowledgeMergeConflictV1[] {
  const keys = [...new Set([...Object.keys(ancestor.commit.views), ...Object.keys(local.commit.views), ...Object.keys(remote.commit.views)])].sort(compareUtf8);
  return keys.flatMap((key) => {
    const base = ownView(ancestor.commit.views, key);
    const left = ownView(local.commit.views, key);
    const right = ownView(remote.commit.views, key);
    if (left === base || right === base || left === right) return [];
    return [{ kind: 'view' as const, key, ancestor: base ?? null, local: left === undefined ? [] : [left], remote: right === undefined ? [] : [right] }];
  });
}

function groupEventIds(image: KnowledgeImageV5, ancestorEventIds: Set<Digest>): Map<Digest, Digest[]> {
  const grouped = new Map<Digest, Digest[]>();
  for (const event of image.events) {
    if (ancestorEventIds.has(event.id)) continue;
    const ids = grouped.get(event.target) ?? [];
    ids.push(event.id);
    grouped.set(event.target, ids);
  }
  for (const ids of grouped.values()) ids.sort(compareUtf8);
  return grouped;
}

/** A merge joins the first commit of each side after the ancestor. */
function descentProblem(local: KnowledgeSyncSummaryV1, remote: KnowledgeSyncSummaryV1, ancestor: KnowledgeSyncSummaryV1): string {
  for (const [name, side] of [['local', local], ['remote', remote]] as const) {
    if (side.commitDigest === ancestor.commitDigest) return `The ${name} image is the ancestor itself, so there is nothing to merge.`;
    if (!side.parents.includes(ancestor.commitDigest)) return `The ancestor is not a parent of the ${name} image. Only the first commit of each side after the ancestor can be merged.`;
    if (side.sequence <= ancestor.sequence) return `The sequence of the ${name} image is not above the one of the ancestor.`;
  }
  return '';
}

/** What has changed since the plan was made. The plan is read again for that, so this is guarded. */
function planMismatch(options: KnowledgeMergeApplyOptionsV1, expected: KnowledgeMergePlanV1): string {
  try {
    const plan = options.plan;
    for (const side of ['ancestor', 'local', 'remote'] as const) {
      if (plan[side].commitDigest !== expected[side].commitDigest) return `The ${side} image is not the one that was planned: make a new plan.`;
      if (plan[side].keyringRoot !== expected[side].keyringRoot) return `The ${side} keyring root is not the one that was planned.`;
    }
  } catch {
    // The plan cannot be read again.
  }
  return 'Make a new plan with planKnowledgeSyncMergeV5().';
}

function normalizeResolution(plan: KnowledgeMergePlanV1, resolution: KnowledgeMergeResolutionV1): KnowledgeMergeResolutionV1 {
  if (!isPlainRecord(resolution)) throw new Error('Malformed V5 merge resolution. decisions must be an array.');
  const rawDecisions = ownField(resolution, 'decisions');
  if (!Array.isArray(rawDecisions)) throw new Error('Malformed V5 merge resolution. decisions must be an array.');
  const keys = plan.conflicts.map((conflict) => `${conflict.kind}\0${conflict.key}`);
  const expected = new Set(keys);
  const seen = new Set<string>();
  const snappedDecisions: KnowledgeMergeDecisionV1[] = [];
  const len = rawDecisions.length;
  for (let i = 0; i < len; i += 1) {
    if (!hasOwn(rawDecisions, i)) throw new Error('Malformed V5 merge resolution. decisions must be an array.');
    const entry = rawDecisions[i];
    if (!isPlainRecord(entry)) throw new Error(`V5 merge resolution must decide every conflict exactly once. decisions[${i}] is not a plain object.`);
    const kind = ownField(entry, 'kind');
    const keyVal = ownField(entry, 'key');
    const choice = ownField(entry, 'choice');
    const key = `${typeof kind === 'string' ? kind : ''}\0${typeof keyVal === 'string' ? keyVal : ''}`;
    const reason =
      typeof kind !== 'string' || typeof keyVal !== 'string' || !expected.has(key)
        ? 'is not about a conflict of the plan. Take kind and key from plan.conflicts.'
        : seen.has(key)
          ? 'is about the same conflict as an earlier decision.'
          : choice !== 'local' && choice !== 'remote'
            ? 'must have the choice "local" or "remote".'
            : undefined;
    if (reason !== undefined) throw new Error(`V5 merge resolution must decide every conflict exactly once. decisions[${i}] ${reason}`);
    seen.add(key);
    snappedDecisions.push({
      kind: kind as KnowledgeMergeConflictV1['kind'],
      key: keyVal as string,
      choice: choice as 'local' | 'remote',
    });
  }
  if (seen.size !== expected.size) {
    const missing = expected.size - seen.size;
    const first = keys.findIndex((key) => !seen.has(key));
    throw new Error(`V5 merge resolution has unresolved conflicts. ${missing} of ${expected.size} ${missing === 1 ? 'has' : 'have'} no decision, the first is plan.conflicts[${first}] with the kind "${keys[first].split('\0')[0]}".`);
  }
  return { decisions: snappedDecisions.sort((left, right) => compareUtf8(`${left.kind}\0${left.key}`, `${right.kind}\0${right.key}`)) };
}

function resolveCommitField(field: 'schemaRoot' | 'policyRoot' | 'runtimeContract', local: KnowledgeImageV5, remote: KnowledgeImageV5, ancestor: KnowledgeImageV5, decisions: Map<string, 'local' | 'remote'>): Digest {
  const localValue = local.commit[field];
  const remoteValue = remote.commit[field];
  const ancestorValue = ancestor.commit[field];
  if (localValue === remoteValue) return localValue;
  if (localValue === ancestorValue) return remoteValue;
  if (remoteValue === ancestorValue) return localValue;
  return decisions.get(`commit-field\0${field}`) === 'remote' ? remoteValue : localValue;
}

function resolveViews(local: KnowledgeImageV5, remote: KnowledgeImageV5, ancestor: KnowledgeImageV5, decisions: Map<string, 'local' | 'remote'>): Record<string, Digest> {
  const keys = [...new Set([...Object.keys(local.commit.views), ...Object.keys(remote.commit.views), ...Object.keys(ancestor.commit.views)])].sort(compareUtf8);
  const views: Record<string, Digest> = {};
  for (const key of keys) {
    const localValue = ownView(local.commit.views, key);
    const remoteValue = ownView(remote.commit.views, key);
    const ancestorValue = ownView(ancestor.commit.views, key);
    let selected: Digest | undefined;
    if (localValue === remoteValue) selected = localValue;
    else if (localValue === ancestorValue) selected = remoteValue;
    else if (remoteValue === ancestorValue) selected = localValue;
    else selected = decisions.get(`view\0${key}`) === 'remote' ? remoteValue : localValue;
    if (selected !== undefined) {
      Object.defineProperty(views, key, {
        configurable: true,
        enumerable: true,
        value: selected,
        writable: true,
      });
    }
  }
  return views;
}

function onlyIds(ids: Digest[], excluded: Set<Digest>): Digest[] { return [...new Set(ids.filter((id) => !excluded.has(id)))].sort(compareUtf8); }
function sameIds(left: Digest[], right: Digest[]): boolean { return left.length === right.length && left.every((id, index) => id === right[index]); }
function validateIds(ids: Digest[]): void { if (!Array.isArray(ids) || ids.some((id) => !isDigest(id)) || ids.some((id, index) => index > 0 && compareUtf8(ids[index - 1], id) >= 0)) throw new Error('Invalid V5 merge digest list.'); }
function validateSummary(summary: KnowledgeSyncSummaryV1): void {
  if (!summary || summary.version !== 1 || !isDigest(summary.stateRoot) || !isDigest(summary.commitDigest) || !isDigest(summary.objectRoot) || !isDigest(summary.eventRoot) || !isDigest(summary.summaryRoot) || !Number.isSafeInteger(summary.sequence) || !Array.isArray(summary.parents) || summary.parents.some((parent) => !isDigest(parent)) || (summary.keyringRoot !== undefined && !isDigest(summary.keyringRoot)) || syncSummaryRootV1(summary) !== summary.summaryRoot) throw new Error('Malformed V5 merge summary.');
}
function isDigest(value: unknown): value is Digest { if (typeof value !== 'string') return false; try { digestBytes(value); return true; } catch { return false; } }
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH = typeof SharedArrayBuffer === 'function' ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK = Object.getOwnPropertyDescriptor(Error.prototype, 'stack')?.get;
function hasIntrinsicSlot(fn: Function | undefined, value: unknown, ...args: unknown[]): boolean { if (!fn) return false; try { Reflect.apply(fn, value, args); return true; } catch { return false; } }
function hasOwn(value: object, key: string | number): boolean { return Object.prototype.hasOwnProperty.call(value, key); }
function ownField(value: object, key: string | number): unknown { return hasOwn(value, key) ? (value as Record<string | number, unknown>)[key] : undefined; }
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (ArrayBuffer.isView(value) || hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) || hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) || hasIntrinsicSlot(DATE_VALUE_OF, value) || hasIntrinsicSlot(REGEXP_SOURCE, value) || hasIntrinsicSlot(MAP_SIZE, value) || hasIntrinsicSlot(SET_SIZE, value) || hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) || hasIntrinsicSlot(WEAK_SET_HAS, value, {}) || hasIntrinsicSlot(STRING_VALUE_OF, value) || hasIntrinsicSlot(NUMBER_VALUE_OF, value) || hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) || hasIntrinsicSlot(BIGINT_VALUE_OF, value) || hasIntrinsicSlot(SYMBOL_VALUE_OF, value) || hasIntrinsicSlot(PROMISE_THEN, value) || hasIntrinsicSlot(ERROR_STACK, value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
function normalizeImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): KnowledgeImageV5 { return isImage(input) ? mountKnowledgeImageV5(input.bytes) : mountKnowledgeImageV5(input); }
function isImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): input is KnowledgeImageV5 { return isPlainRecord(input) && hasOwn(input, 'bytes') && hasOwn(input, 'commit'); }
function compareUtf8(left: string, right: string): number { const a = new TextEncoder().encode(left); const b = new TextEncoder().encode(right); for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; }
