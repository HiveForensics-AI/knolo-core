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
  snapshotPlan(plan);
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
  if (!isPlainObject(options)) throw new Error('Malformed V5 merge options.');
  const rawPlan = ownProp(options, 'plan');
  const rawResolution = ownProp(options, 'resolution');
  const authorize = ownProp(options, 'authorize');
  const actor = ownProp(options, 'actor');
  if (typeof authorize !== 'function') throw new Error('V5 merge authorize must be a function.');
  if (actor !== undefined && typeof actor !== 'string') throw new Error('V5 merge actor must be a string.');

  const localImage = normalizeImage(localInput);
  const remoteImage = normalizeImage(remoteInput);
  const ancestorImage = normalizeImage(ancestorInput);
  const verifiedPlan = snapshotPlan(rawPlan);
  const expectedPlan = planKnowledgeSyncMergeV5(localImage, remoteImage, ancestorImage, localKeyringRoot, remoteKeyringRoot, ancestorKeyringRoot);
  if (expectedPlan.planRoot !== verifiedPlan.planRoot) throw new Error(`V5 merge plan does not match the supplied images. ${planMismatch(verifiedPlan, expectedPlan)}`);
  const resolution = normalizeResolution(expectedPlan, rawResolution);
  if (!authorize(clonePlan(expectedPlan), cloneResolution(resolution))) throw new Error('V5 merge authorization rejected.');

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
    .map((object) => ({ kind: object.kind, bytes: new Uint8Array(object.bytes), meta: structuredClone(object.meta) }));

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
  return { image: mountKnowledgeImageV5(merged.bytes), plan: clonePlan(expectedPlan), resolution: cloneResolution(resolution) };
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

/** What has changed since the plan was made, using the already-verified snapshot. */
function planMismatch(plan: KnowledgeMergePlanV1, expected: KnowledgeMergePlanV1): string {
  for (const side of ['ancestor', 'local', 'remote'] as const) {
    if (plan[side].commitDigest !== expected[side].commitDigest) return `The ${side} image is not the one that was planned: make a new plan.`;
    if (plan[side].keyringRoot !== expected[side].keyringRoot) return `The ${side} keyring root is not the one that was planned.`;
  }
  return 'Make a new plan with planKnowledgeSyncMergeV5().';
}

function normalizeResolution(plan: KnowledgeMergePlanV1, rawResolution: unknown): KnowledgeMergeResolutionV1 {
  if (!isPlainObject(rawResolution)) throw new Error('Malformed V5 merge resolution. decisions must be an array.');
  const rawDecisions = ownProp(rawResolution, 'decisions');
  if (!Array.isArray(rawDecisions)) throw new Error('Malformed V5 merge resolution. decisions must be an array.');
  const keys = plan.conflicts.map((conflict) => `${conflict.kind}\0${conflict.key}`);
  const expected = new Set(keys);
  const seen = new Set<string>();
  const decisions: KnowledgeMergeDecisionV1[] = [];
  for (let index = 0; index < rawDecisions.length; index++) {
    if (!hasOwn(rawDecisions, index)) {
      throw new Error(`V5 merge resolution must decide every conflict exactly once. decisions[${index}] is not about a conflict of the plan. Take kind and key from plan.conflicts.`);
    }
    const decision = rawDecisions[index];
    if (!isPlainObject(decision)) {
      throw new Error(`V5 merge resolution must decide every conflict exactly once. decisions[${index}] is not about a conflict of the plan. Take kind and key from plan.conflicts.`);
    }
    const kind = ownProp(decision, 'kind');
    const key = ownProp(decision, 'key');
    const choice = ownProp(decision, 'choice');
    const compoundKey = (kind === 'event-target' || kind === 'commit-field' || kind === 'view') && typeof key === 'string' ? `${kind}\0${key}` : '';
    const reason = !expected.has(compoundKey)
      ? 'is not about a conflict of the plan. Take kind and key from plan.conflicts.'
      : seen.has(compoundKey)
        ? 'is about the same conflict as an earlier decision.'
        : choice !== 'local' && choice !== 'remote'
          ? 'must have the choice "local" or "remote".'
          : undefined;
    if (reason !== undefined) throw new Error(`V5 merge resolution must decide every conflict exactly once. decisions[${index}] ${reason}`);
    seen.add(compoundKey);
    decisions.push({ kind: kind as KnowledgeMergeConflictV1['kind'], key: key as string, choice: choice as 'local' | 'remote' });
  }
  if (seen.size !== expected.size) {
    const missing = expected.size - seen.size;
    const first = keys.findIndex((key) => !seen.has(key));
    throw new Error(`V5 merge resolution has unresolved conflicts. ${missing} of ${expected.size} ${missing === 1 ? 'has' : 'have'} no decision, the first is plan.conflicts[${first}] with the kind "${keys[first].split('\0')[0]}".`);
  }
  decisions.sort((left, right) => compareUtf8(`${left.kind}\0${left.key}`, `${right.kind}\0${right.key}`));
  return { decisions };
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

function snapshotPlan(plan: unknown): KnowledgeMergePlanV1 {
  if (!isPlainObject(plan)) throw new Error('V5 merge plan root mismatch.');
  const version = ownProp(plan, 'version');
  const relation = ownProp(plan, 'relation');
  const planRoot = ownProp(plan, 'planRoot');
  if (version !== 1 || relation !== 'diverged' || !isDigest(planRoot)) {
    throw new Error('V5 merge plan root mismatch.');
  }
  const ancestor = snapshotSummary(ownProp(plan, 'ancestor'));
  const local = snapshotSummary(ownProp(plan, 'local'));
  const remote = snapshotSummary(ownProp(plan, 'remote'));
  const localOnlyObjectIds = snapshotSortedDigestList(ownProp(plan, 'localOnlyObjectIds'));
  const remoteOnlyObjectIds = snapshotSortedDigestList(ownProp(plan, 'remoteOnlyObjectIds'));
  const localOnlyEventIds = snapshotSortedDigestList(ownProp(plan, 'localOnlyEventIds'));
  const remoteOnlyEventIds = snapshotSortedDigestList(ownProp(plan, 'remoteOnlyEventIds'));
  const conflicts = snapshotConflicts(ownProp(plan, 'conflicts'));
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
  const expectedRoot = digestDomain('merge-plan', canonicalCbor(body as unknown as CborValue));
  if (planRoot !== expectedRoot) throw new Error('V5 merge plan root mismatch.');
  return { ...body, planRoot };
}

function snapshotSummary(summary: unknown): KnowledgeSyncSummaryV1 {
  if (!isPlainObject(summary)) throw new Error('Malformed V5 merge summary.');
  const version = ownProp(summary, 'version');
  const stateRoot = ownProp(summary, 'stateRoot');
  const commitDigest = ownProp(summary, 'commitDigest');
  const sequence = ownProp(summary, 'sequence');
  const rawParents = ownProp(summary, 'parents');
  const objectRoot = ownProp(summary, 'objectRoot');
  const eventRoot = ownProp(summary, 'eventRoot');
  const summaryRoot = ownProp(summary, 'summaryRoot');
  const hasOwnKeyringRoot = hasOwn(summary, 'keyringRoot');
  const keyringRoot = hasOwnKeyringRoot ? summary.keyringRoot : undefined;
  if (!hasOwnKeyringRoot && 'keyringRoot' in summary && summary.keyringRoot !== undefined) {
    throw new Error('Malformed V5 merge summary.');
  }
  if (
    version !== 1 ||
    !isDigest(stateRoot) ||
    !isDigest(commitDigest) ||
    !isDigest(objectRoot) ||
    !isDigest(eventRoot) ||
    !isDigest(summaryRoot) ||
    typeof sequence !== 'number' ||
    !Number.isSafeInteger(sequence) ||
    sequence < 0 ||
    !Array.isArray(rawParents) ||
    (keyringRoot !== undefined && !isDigest(keyringRoot))
  ) {
    throw new Error('Malformed V5 merge summary.');
  }
  const parents: Digest[] = [];
  for (let index = 0; index < rawParents.length; index++) {
    if (!hasOwn(rawParents, index)) throw new Error('Malformed V5 merge summary.');
    const parent = rawParents[index];
    if (!isDigest(parent)) throw new Error('Malformed V5 merge summary.');
    parents.push(parent);
  }
  const snapshot: KnowledgeSyncSummaryV1 = {
    version: 1,
    stateRoot,
    commitDigest,
    sequence,
    parents,
    objectRoot,
    eventRoot,
    ...(keyringRoot === undefined ? {} : { keyringRoot }),
    summaryRoot,
  };
  if (syncSummaryRootV1(snapshot) !== summaryRoot) throw new Error('Malformed V5 merge summary.');
  return snapshot;
}

function snapshotSortedDigestList(ids: unknown): Digest[] {
  if (!Array.isArray(ids)) throw new Error('Invalid V5 merge digest list.');
  const result: Digest[] = [];
  for (let index = 0; index < ids.length; index++) {
    if (!hasOwn(ids, index)) throw new Error('Invalid V5 merge digest list.');
    const id = ids[index];
    if (!isDigest(id)) throw new Error('Invalid V5 merge digest list.');
    if (index > 0 && compareUtf8(result[index - 1], id) >= 0) {
      throw new Error('Invalid V5 merge digest list.');
    }
    result.push(id);
  }
  return result;
}

function snapshotConflicts(rawConflicts: unknown): KnowledgeMergeConflictV1[] {
  if (!Array.isArray(rawConflicts)) throw new Error('V5 merge plan root mismatch.');
  const result: KnowledgeMergeConflictV1[] = [];
  for (let index = 0; index < rawConflicts.length; index++) {
    if (!hasOwn(rawConflicts, index)) throw new Error('Malformed V5 merge conflict.');
    const conflict = rawConflicts[index];
    if (!isPlainObject(conflict)) throw new Error('Malformed V5 merge conflict.');
    const kind = ownProp(conflict, 'kind');
    const key = ownProp(conflict, 'key');
    const ancestor = ownProp(conflict, 'ancestor');
    const rawLocal = ownProp(conflict, 'local');
    const rawRemote = ownProp(conflict, 'remote');
    if (
      (kind !== 'event-target' && kind !== 'commit-field' && kind !== 'view') ||
      typeof key !== 'string' ||
      !key ||
      (ancestor !== null && !isDigest(ancestor)) ||
      !Array.isArray(rawLocal) ||
      !Array.isArray(rawRemote)
    ) {
      throw new Error('Malformed V5 merge conflict.');
    }
    const validSides =
      kind === 'view'
        ? (rawLocal.length > 0 && rawRemote.length > 0) ||
          (ancestor !== null && (rawLocal.length > 0) !== (rawRemote.length > 0))
        : rawLocal.length > 0 && rawRemote.length > 0;
    if (!validSides) {
      throw new Error('Malformed V5 merge conflict.');
    }
    const local = snapshotSortedDigestList(rawLocal);
    const remote = snapshotSortedDigestList(rawRemote);
    if (index > 0) {
      const prev = result[index - 1];
      if (compareUtf8(`${prev.kind}\0${prev.key}`, `${kind}\0${key}`) >= 0) {
        throw new Error('Malformed V5 merge conflict.');
      }
    }
    result.push({ kind, key, ancestor, local, remote });
  }
  return result;
}

function cloneSummary(summary: KnowledgeSyncSummaryV1): KnowledgeSyncSummaryV1 {
  return {
    ...summary,
    parents: [...summary.parents],
  };
}

function clonePlan(plan: KnowledgeMergePlanV1): KnowledgeMergePlanV1 {
  return {
    version: plan.version,
    relation: plan.relation,
    ancestor: cloneSummary(plan.ancestor),
    local: cloneSummary(plan.local),
    remote: cloneSummary(plan.remote),
    localOnlyObjectIds: [...plan.localOnlyObjectIds],
    remoteOnlyObjectIds: [...plan.remoteOnlyObjectIds],
    localOnlyEventIds: [...plan.localOnlyEventIds],
    remoteOnlyEventIds: [...plan.remoteOnlyEventIds],
    conflicts: plan.conflicts.map((conflict) => ({
      kind: conflict.kind,
      key: conflict.key,
      ancestor: conflict.ancestor,
      local: [...conflict.local],
      remote: [...conflict.remote],
    })),
    planRoot: plan.planRoot,
  };
}

function cloneResolution(resolution: KnowledgeMergeResolutionV1): KnowledgeMergeResolutionV1 {
  return {
    decisions: resolution.decisions.map((decision) => ({
      kind: decision.kind,
      key: decision.key,
      choice: decision.choice,
    })),
  };
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

type NodeUtilTypes = {
  isNativeError?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process;
    if (typeof proc?.getBuiltinModule !== 'function') return undefined;
    const util = proc.getBuiltinModule('node:util') as { types?: NodeUtilTypes } | undefined;
    return util?.types;
  } catch {
    return undefined;
  }
})();

const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean }).isError;
const DOM_EXCEPTION_NAME_GETTER =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const STRUCTURED_CLONE = typeof structuredClone === 'function' ? structuredClone : undefined;

type SavedAccessor = { target: object; key: PropertyKey; desc: PropertyDescriptor };

function neutralizeAccessors(value: unknown, seen: Set<object>, saved: SavedAccessor[]): boolean {
  if (!value || typeof value !== 'object') return true;
  if (seen.has(value)) return true;
  seen.add(value);
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return true;
  for (const key of Reflect.ownKeys(value)) {
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc) continue;
    if (desc.get !== undefined || desc.set !== undefined) {
      if (!desc.configurable) return false;
      saved.push({ target: value, key, desc });
      Object.defineProperty(value, key, {
        value: undefined,
        enumerable: desc.enumerable === true,
        configurable: true,
        writable: true,
      });
    } else if (!neutralizeAccessors(desc.value, seen, saved)) {
      return false;
    }
  }
  return true;
}

function restoreAccessors(saved: SavedAccessor[]): void {
  for (let index = saved.length - 1; index >= 0; index -= 1) {
    const item = saved[index];
    Object.defineProperty(item.target, item.key, item.desc);
  }
}

function isDomExceptionBrand(value: object): boolean {
  if (typeof DOM_EXCEPTION_NAME_GETTER !== 'function') return false;
  try {
    DOM_EXCEPTION_NAME_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value)) return true;
  if (value instanceof Error) return true;
  if (typeof DOMException === 'function' && value instanceof DOMException) return true;
  if (typeof NODE_UTIL_TYPES?.isNativeError === 'function' && NODE_UTIL_TYPES.isNativeError(value)) return true;
  if (isDomExceptionBrand(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function' || typeof NODE_UTIL_TYPES?.isNativeError === 'function') return false;
  // Fallback for runtimes without Error.isError or node:util types: a
  // prototype-stripped Error can also spoof Symbol.toStringTag, so instanceof
  // and Object.prototype.toString both miss it. structuredClone restores a real
  // Error for that brand. Accessors are replaced from their descriptors without
  // reading them, then restored, so a getter is not observed twice.
  if (!STRUCTURED_CLONE) {
    try {
      return Object.prototype.toString.call(value) === '[object Error]';
    } catch {
      return true;
    }
  }
  const saved: SavedAccessor[] = [];
  try {
    // A non-configurable accessor cannot be replaced. structuredClone still
    // restores an Error brand, and a thrown tag getter is not required for that.
    neutralizeAccessors(value, new Set(), saved);
    return STRUCTURED_CLONE(value) instanceof Error;
  } catch {
    return false;
  } finally {
    restoreAccessors(saved);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  if (typeof NODE_UTIL_TYPES?.isProxy === 'function' && NODE_UTIL_TYPES.isProxy(value)) return false;
  try {
    if (Array.isArray(value)) return false;
    return !hasErrorBrand(value);
  } catch {
    return false;
  }
}

function onlyIds(ids: Digest[], excluded: Set<Digest>): Digest[] { return [...new Set(ids.filter((id) => !excluded.has(id)))].sort(compareUtf8); }
function sameIds(left: Digest[], right: Digest[]): boolean { return left.length === right.length && left.every((id, index) => id === right[index]); }
function isDigest(value: unknown): value is Digest { if (typeof value !== 'string') return false; try { digestBytes(value); return true; } catch { return false; } }
function normalizeImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): KnowledgeImageV5 { return isImage(input) ? mountKnowledgeImageV5(input.bytes) : mountKnowledgeImageV5(input); }
function isImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): input is KnowledgeImageV5 { return isPlainObject(input) && hasOwn(input, 'bytes') && hasOwn(input, 'commit'); }
function compareUtf8(left: string, right: string): number { const a = new TextEncoder().encode(left); const b = new TextEncoder().encode(right); for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; }
