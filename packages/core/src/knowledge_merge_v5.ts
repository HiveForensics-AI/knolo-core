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
  authorize: (
    plan: KnowledgeMergePlanV1,
    resolution: KnowledgeMergeResolutionV1
  ) => boolean;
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
  ancestorKeyringRoot?: Digest
): KnowledgeMergePlanV1 {
  const localImage = normalizeImage(localInput);
  const remoteImage = normalizeImage(remoteInput);
  const ancestorImage = normalizeImage(ancestorInput);
  const local = createKnowledgeSyncSummaryV1(localImage, localKeyringRoot);
  const remote = createKnowledgeSyncSummaryV1(remoteImage, remoteKeyringRoot);
  const ancestor = createKnowledgeSyncSummaryV1(
    ancestorImage,
    ancestorKeyringRoot
  );
  if (
    local.commitDigest === remote.commitDigest ||
    local.stateRoot === remote.stateRoot
  )
    throw new Error('V5 merge planning requires divergent images.');
  if (
    !local.parents.includes(ancestor.commitDigest) ||
    !remote.parents.includes(ancestor.commitDigest) ||
    local.sequence <= ancestor.sequence ||
    remote.sequence <= ancestor.sequence
  )
    throw new Error(
      'V5 merge planning requires both images to directly descend from the supplied ancestor.'
    );
  if (
    local.keyringRoot !== remote.keyringRoot ||
    local.keyringRoot !== ancestor.keyringRoot
  )
    throw new Error('V5 merge planning requires matching keyring roots.');

  const ancestorObjectIds = new Set(
    ancestorImage.objects.map((object) => object.id)
  );
  const ancestorEventIds = new Set(
    ancestorImage.events.map((event) => event.id)
  );
  const localOnlyObjectIds = onlyIds(
    localImage.objects.map((object) => object.id),
    ancestorObjectIds
  );
  const remoteOnlyObjectIds = onlyIds(
    remoteImage.objects.map((object) => object.id),
    ancestorObjectIds
  );
  const localOnlyEventIds = onlyIds(
    localImage.events.map((event) => event.id),
    ancestorEventIds
  );
  const remoteOnlyEventIds = onlyIds(
    remoteImage.events.map((event) => event.id),
    ancestorEventIds
  );
  const conflicts = [
    ...eventTargetConflicts(localImage, remoteImage, ancestorEventIds),
    ...commitFieldConflicts(localImage, remoteImage, ancestorImage),
    ...viewConflicts(localImage, remoteImage, ancestorImage),
  ].sort((left, right) =>
    compareUtf8(`${left.kind}\0${left.key}`, `${right.kind}\0${right.key}`)
  );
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
  return {
    ...body,
    planRoot: digestDomain(
      'merge-plan',
      canonicalCbor(body as unknown as CborValue)
    ),
  };
}

export function verifyKnowledgeMergePlanV5(plan: KnowledgeMergePlanV1): void {
  snapshotAndVerifyPlan(plan);
}

function snapshotAndVerifyPlan(rawPlan: unknown): KnowledgeMergePlanV1 {
  if (!isPlainRecord(rawPlan)) {
    throw new Error('V5 merge plan root mismatch.');
  }
  const version = ownField(rawPlan, 'version');
  const relation = ownField(rawPlan, 'relation');
  const rawAncestor = ownField(rawPlan, 'ancestor');
  const rawLocal = ownField(rawPlan, 'local');
  const rawRemote = ownField(rawPlan, 'remote');
  const rawLocalOnlyObjectIds = ownField(rawPlan, 'localOnlyObjectIds');
  const rawRemoteOnlyObjectIds = ownField(rawPlan, 'remoteOnlyObjectIds');
  const rawLocalOnlyEventIds = ownField(rawPlan, 'localOnlyEventIds');
  const rawRemoteOnlyEventIds = ownField(rawPlan, 'remoteOnlyEventIds');
  const rawConflicts = ownField(rawPlan, 'conflicts');
  const planRoot = ownField(rawPlan, 'planRoot');

  if (
    version !== 1 ||
    relation !== 'diverged' ||
    !isPlainRecord(rawAncestor) ||
    !isPlainRecord(rawLocal) ||
    !isPlainRecord(rawRemote) ||
    !Array.isArray(rawConflicts) ||
    typeof planRoot !== 'string'
  ) {
    throw new Error('V5 merge plan root mismatch.');
  }

  const ancestor = snapshotSummary(rawAncestor);
  const local = snapshotSummary(rawLocal);
  const remote = snapshotSummary(rawRemote);
  const localOnlyObjectIds = snapshotDigestList(rawLocalOnlyObjectIds);
  const remoteOnlyObjectIds = snapshotDigestList(rawRemoteOnlyObjectIds);
  const localOnlyEventIds = snapshotDigestList(rawLocalOnlyEventIds);
  const remoteOnlyEventIds = snapshotDigestList(rawRemoteOnlyEventIds);
  const conflicts = snapshotConflicts(rawConflicts);

  const expectedRoot = digestDomain(
    'merge-plan',
    canonicalCbor({
      version: 1,
      relation: 'diverged',
      ancestor,
      local,
      remote,
      localOnlyObjectIds,
      remoteOnlyObjectIds,
      localOnlyEventIds,
      remoteOnlyEventIds,
      conflicts,
    } as unknown as CborValue)
  );
  if (planRoot !== expectedRoot) {
    throw new Error('V5 merge plan root mismatch.');
  }
  return {
    version: 1,
    relation: 'diverged',
    ancestor,
    local,
    remote,
    localOnlyObjectIds,
    remoteOnlyObjectIds,
    localOnlyEventIds,
    remoteOnlyEventIds,
    conflicts,
    planRoot,
  };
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
  ancestorKeyringRoot?: Digest
): KnowledgeMergeResultV1 {
  if (!isPlainRecord(options)) {
    throw new Error('Malformed V5 merge apply options.');
  }
  const rawPlan = ownField(options, 'plan');
  const rawResolution = ownField(options, 'resolution');
  const authorize = ownField(options, 'authorize');
  const rawActor = ownField(options, 'actor');
  if (typeof authorize !== 'function') {
    throw new Error('V5 merge apply options require an authorize function.');
  }
  let actor = 'knolo-merge';
  if (rawActor !== undefined) {
    if (typeof rawActor !== 'string' || !rawActor.trim()) {
      throw new Error('V5 merge actor must be a non-empty string.');
    }
    actor = rawActor;
  }

  const localImage = normalizeImage(localInput);
  const remoteImage = normalizeImage(remoteInput);
  const ancestorImage = normalizeImage(ancestorInput);
  const verifiedPlan = snapshotAndVerifyPlan(rawPlan);
  const expectedPlan = planKnowledgeSyncMergeV5(
    localImage,
    remoteImage,
    ancestorImage,
    localKeyringRoot,
    remoteKeyringRoot,
    ancestorKeyringRoot
  );
  if (expectedPlan.planRoot !== verifiedPlan.planRoot)
    throw new Error('V5 merge plan does not match the supplied images.');
  const resolution = normalizeResolution(verifiedPlan, rawResolution);
  const authorized = (
    authorize as (
      plan: KnowledgeMergePlanV1,
      resolution: KnowledgeMergeResolutionV1
    ) => unknown
  )(clonePlan(verifiedPlan), cloneResolution(resolution));
  if (authorized !== true) throw new Error('V5 merge authorization rejected.');

  const decisions = new Map(
    resolution.decisions.map((decision) => [
      `${decision.kind}\0${decision.key}`,
      decision.choice,
    ])
  );
  const conflictingLocalEventIds = new Set(
    verifiedPlan.conflicts
      .filter(
        (conflict) =>
          conflict.kind === 'event-target' &&
          decisions.get(`event-target\0${conflict.key}`) === 'remote'
      )
      .flatMap((conflict) => conflict.local)
  );
  const conflictingRemoteEventIds = new Set(
    verifiedPlan.conflicts
      .filter(
        (conflict) =>
          conflict.kind === 'event-target' &&
          decisions.get(`event-target\0${conflict.key}`) === 'local'
      )
      .flatMap((conflict) => conflict.remote)
  );
  const localOnlyEventIds = new Set(verifiedPlan.localOnlyEventIds);
  const remoteOnlyEventIds = new Set(verifiedPlan.remoteOnlyEventIds);
  const seenEventIds = new Set<Digest>();
  const preservedEvents = [
    ...localImage.events.filter(
      (event) =>
        localOnlyEventIds.has(event.id) &&
        !conflictingLocalEventIds.has(event.id)
    ),
    ...remoteImage.events.filter(
      (event) =>
        remoteOnlyEventIds.has(event.id) &&
        !conflictingRemoteEventIds.has(event.id)
    ),
  ].filter((event) => {
    if (seenEventIds.has(event.id)) return false;
    seenEventIds.add(event.id);
    return true;
  });
  const localOnlyObjectIds = new Set(verifiedPlan.localOnlyObjectIds);
  const remoteOnlyObjectIds = new Set(verifiedPlan.remoteOnlyObjectIds);
  const seenObjectIds = new Set<Digest>();
  const objects: KnowledgeObjectInput[] = [
    ...localImage.objects,
    ...remoteImage.objects,
  ]
    .filter((object) => {
      if (
        !localOnlyObjectIds.has(object.id) &&
        !remoteOnlyObjectIds.has(object.id)
      )
        return false;
      if (seenObjectIds.has(object.id)) return false;
      seenObjectIds.add(object.id);
      return true;
    })
    .map((object) => ({
      id: object.id,
      kind: object.kind,
      bytes: new Uint8Array(object.bytes),
      meta: { ...object.meta },
    }));
  const views = resolveViews(localImage, remoteImage, ancestorImage, decisions);
  const commitOverrides = {
    views,
    schemaRoot: resolveCommitField(
      'schemaRoot',
      localImage,
      remoteImage,
      ancestorImage,
      decisions
    ),
    policyRoot: resolveCommitField(
      'policyRoot',
      localImage,
      remoteImage,
      ancestorImage,
      decisions
    ),
    runtimeContract: resolveCommitField(
      'runtimeContract',
      localImage,
      remoteImage,
      ancestorImage,
      decisions
    ),
  };
  const merged = createKnowledgeImageV5({
    baseImage: ancestorImage,
    parents: [localImage.commitDigest, remoteImage.commitDigest],
    sequence:
      Math.max(localImage.commit.sequence, remoteImage.commit.sequence) + 1,
    objects,
    events: [],
    preservedEvents,
    actor,
    commitOverrides,
  });
  return {
    image: mountKnowledgeImageV5(merged.bytes),
    plan: clonePlan(verifiedPlan),
    resolution: cloneResolution(resolution),
  };
}

function eventTargetConflicts(
  local: KnowledgeImageV5,
  remote: KnowledgeImageV5,
  ancestorEventIds: Set<Digest>
): KnowledgeMergeConflictV1[] {
  const localByTarget = groupEventIds(local, ancestorEventIds);
  const remoteByTarget = groupEventIds(remote, ancestorEventIds);
  const targets = [
    ...new Set([...localByTarget.keys(), ...remoteByTarget.keys()]),
  ].sort(compareUtf8);
  return targets.flatMap((target) => {
    const left = localByTarget.get(target) ?? [];
    const right = remoteByTarget.get(target) ?? [];
    if (!left.length || !right.length || sameIds(left, right)) return [];
    return [
      {
        kind: 'event-target' as const,
        key: target,
        ancestor: null,
        local: left,
        remote: right,
      },
    ];
  });
}

function commitFieldConflicts(
  local: KnowledgeImageV5,
  remote: KnowledgeImageV5,
  ancestor: KnowledgeImageV5
): KnowledgeMergeConflictV1[] {
  const fields: Array<keyof KnowledgeImageV5['commit']> = [
    'schemaRoot',
    'policyRoot',
    'runtimeContract',
  ];
  return fields.flatMap((field) => {
    const base = ancestor.commit[field] as Digest;
    const left = local.commit[field] as Digest;
    const right = remote.commit[field] as Digest;
    return left !== base && right !== base && left !== right
      ? [
          {
            kind: 'commit-field' as const,
            key: field,
            ancestor: base,
            local: [left],
            remote: [right],
          },
        ]
      : [];
  });
}

function viewConflicts(
  local: KnowledgeImageV5,
  remote: KnowledgeImageV5,
  ancestor: KnowledgeImageV5
): KnowledgeMergeConflictV1[] {
  const keys = [
    ...new Set([
      ...Object.keys(ancestor.commit.views),
      ...Object.keys(local.commit.views),
      ...Object.keys(remote.commit.views),
    ]),
  ].sort(compareUtf8);
  return keys.flatMap((key) => {
    const base = ownView(ancestor.commit.views, key);
    const left = ownView(local.commit.views, key);
    const right = ownView(remote.commit.views, key);
    if (
      left === undefined ||
      right === undefined ||
      left === base ||
      right === base ||
      left === right
    )
      return [];
    return [
      {
        kind: 'view' as const,
        key,
        ancestor: base ?? null,
        local: [left],
        remote: [right],
      },
    ];
  });
}

function groupEventIds(
  image: KnowledgeImageV5,
  ancestorEventIds: Set<Digest>
): Map<Digest, Digest[]> {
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

function normalizeResolution(
  plan: KnowledgeMergePlanV1,
  resolution: unknown
): KnowledgeMergeResolutionV1 {
  if (!isPlainRecord(resolution))
    throw new Error('Malformed V5 merge resolution.');
  const rawDecisions = ownField(resolution, 'decisions');
  if (!Array.isArray(rawDecisions))
    throw new Error('Malformed V5 merge resolution.');
  const expected = new Set(
    plan.conflicts.map((conflict) => `${conflict.kind}\0${conflict.key}`)
  );
  const seen = new Set<string>();
  const len = rawDecisions.length;
  const snapped: KnowledgeMergeDecisionV1[] = [];
  for (let i = 0; i < len; i += 1) {
    if (rawDecisions.length !== len || !hasOwn(rawDecisions, i)) {
      throw new Error('Malformed V5 merge resolution.');
    }
    const rawDecision = rawDecisions[i];
    if (!isPlainRecord(rawDecision)) {
      throw new Error(
        'V5 merge resolution must decide every conflict exactly once.'
      );
    }
    const kind = ownField(rawDecision, 'kind');
    const decisionKey = ownField(rawDecision, 'key');
    const choice = ownField(rawDecision, 'choice');
    if (typeof kind !== 'string' || typeof decisionKey !== 'string') {
      throw new Error(
        'V5 merge resolution must decide every conflict exactly once.'
      );
    }
    const key = `${kind}\0${decisionKey}`;
    if (
      !expected.has(key) ||
      seen.has(key) ||
      (choice !== 'local' && choice !== 'remote')
    ) {
      throw new Error(
        'V5 merge resolution must decide every conflict exactly once.'
      );
    }
    seen.add(key);
    snapped.push({
      kind: kind as KnowledgeMergeConflictV1['kind'],
      key: decisionKey,
      choice,
    });
  }
  if (rawDecisions.length !== len)
    throw new Error('Malformed V5 merge resolution.');
  if (seen.size !== expected.size)
    throw new Error('V5 merge resolution has unresolved conflicts.');
  snapped.sort((left, right) =>
    compareUtf8(`${left.kind}\0${left.key}`, `${right.kind}\0${right.key}`)
  );
  return { decisions: snapped };
}

function resolveCommitField(
  field: 'schemaRoot' | 'policyRoot' | 'runtimeContract',
  local: KnowledgeImageV5,
  remote: KnowledgeImageV5,
  ancestor: KnowledgeImageV5,
  decisions: Map<string, 'local' | 'remote'>
): Digest {
  const localValue = local.commit[field];
  const remoteValue = remote.commit[field];
  const ancestorValue = ancestor.commit[field];
  if (localValue === remoteValue) return localValue;
  if (localValue === ancestorValue) return remoteValue;
  if (remoteValue === ancestorValue) return localValue;
  return decisions.get(`commit-field\0${field}`) === 'remote'
    ? remoteValue
    : localValue;
}

function resolveViews(
  local: KnowledgeImageV5,
  remote: KnowledgeImageV5,
  ancestor: KnowledgeImageV5,
  decisions: Map<string, 'local' | 'remote'>
): Record<string, Digest> {
  const keys = [
    ...new Set([
      ...Object.keys(local.commit.views),
      ...Object.keys(remote.commit.views),
      ...Object.keys(ancestor.commit.views),
    ]),
  ].sort(compareUtf8);
  const views: Record<string, Digest> = {};
  for (const key of keys) {
    const localValue = ownView(local.commit.views, key);
    const remoteValue = ownView(remote.commit.views, key);
    const ancestorValue = ownView(ancestor.commit.views, key);
    let selected = localValue;
    if (localValue === undefined) selected = remoteValue;
    else if (remoteValue === undefined) selected = localValue;
    else if (localValue === ancestorValue) selected = remoteValue;
    else if (remoteValue === ancestorValue || localValue === remoteValue)
      selected = localValue;
    else if (decisions.get(`view\0${key}`) === 'remote') selected = remoteValue;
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

function ownView(
  views: Record<string, Digest>,
  key: string
): Digest | undefined {
  return Object.prototype.hasOwnProperty.call(views, key)
    ? views[key]
    : undefined;
}

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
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
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function hasOwn(obj: object, key: PropertyKey): boolean {
  return HAS_OWN.call(obj, key);
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return hasOwn(obj, key) ? obj[key] : undefined;
}

function hasBuiltinBrand(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(TYPED_ARRAY_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
  } catch {
    return false;
  }
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value))
    return false;
  if (value instanceof Error) return false;
  try {
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (Reflect.apply(ARRAY_BUFFER_DETACHED, buffer, []) === true)
        return true;
    } catch {
      // SharedArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyIntrinsicBufferBytes(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  if (TYPED_ARRAY_TAG) {
    try {
      if (Reflect.apply(TYPED_ARRAY_TAG, value, []) === 'Uint8Array') {
        const buffer = TYPED_ARRAY_BUFFER
          ? (Reflect.apply(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
          : (value as Uint8Array).buffer;
        if (isDetachedArrayBuffer(buffer)) {
          throw new Error('V5 merge image buffer is detached.');
        }
        const byteOffset = TYPED_ARRAY_BYTE_OFFSET
          ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET, value, []))
          : (value as Uint8Array).byteOffset;
        const byteLength = TYPED_ARRAY_BYTE_LENGTH
          ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []))
          : (value as Uint8Array).byteLength;
        const copy = new Uint8Array(byteLength);
        copy.set(new Uint8Array(buffer, byteOffset, byteLength));
        return copy;
      }
    } catch (err) {
      if (err instanceof Error && /detached/i.test(err.message)) throw err;
    }
  }
  if (hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) {
    const ab = value as ArrayBuffer;
    if (isDetachedArrayBuffer(ab)) {
      throw new Error('V5 merge image buffer is detached.');
    }
    const len = Number(Reflect.apply(ARRAY_BUFFER_BYTE_LENGTH!, ab, []));
    const copy = new Uint8Array(len);
    copy.set(new Uint8Array(ab, 0, len));
    return copy;
  }
  if (hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) {
    const sab = value as SharedArrayBuffer;
    const len = Number(
      Reflect.apply(SHARED_ARRAY_BUFFER_BYTE_LENGTH!, sab, [])
    );
    const copy = new Uint8Array(len);
    copy.set(new Uint8Array(sab, 0, len));
    return copy;
  }
  return null;
}

function snapshotDigestList(raw: unknown): Digest[] {
  if (!Array.isArray(raw)) throw new Error('Invalid V5 merge digest list.');
  const len = raw.length;
  const out: Digest[] = [];
  for (let i = 0; i < len; i += 1) {
    if (raw.length !== len || !hasOwn(raw, i))
      throw new Error('Invalid V5 merge digest list.');
    const id = raw[i];
    if (!isDigest(id)) throw new Error('Invalid V5 merge digest list.');
    if (i > 0 && compareUtf8(out[i - 1], id) >= 0)
      throw new Error('Invalid V5 merge digest list.');
    out.push(id);
  }
  if (raw.length !== len) throw new Error('Invalid V5 merge digest list.');
  return out;
}

function snapshotSummary(raw: Record<string, unknown>): KnowledgeSyncSummaryV1 {
  const version = ownField(raw, 'version');
  const stateRoot = ownField(raw, 'stateRoot');
  const commitDigest = ownField(raw, 'commitDigest');
  const objectRoot = ownField(raw, 'objectRoot');
  const eventRoot = ownField(raw, 'eventRoot');
  const summaryRoot = ownField(raw, 'summaryRoot');
  const sequence = ownField(raw, 'sequence');
  const rawParents = ownField(raw, 'parents');
  const keyringRoot = ownField(raw, 'keyringRoot');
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
    Object.is(sequence, -0) ||
    !Array.isArray(rawParents) ||
    (keyringRoot !== undefined && !isDigest(keyringRoot))
  ) {
    throw new Error('Malformed V5 merge summary.');
  }
  const parentsLen = rawParents.length;
  const parents: Digest[] = [];
  for (let i = 0; i < parentsLen; i += 1) {
    if (rawParents.length !== parentsLen || !hasOwn(rawParents, i)) {
      throw new Error('Malformed V5 merge summary.');
    }
    const p = rawParents[i];
    if (!isDigest(p)) throw new Error('Malformed V5 merge summary.');
    parents.push(p);
  }
  if (rawParents.length !== parentsLen)
    throw new Error('Malformed V5 merge summary.');
  const summary: KnowledgeSyncSummaryV1 = {
    version: 1,
    stateRoot,
    commitDigest,
    objectRoot,
    eventRoot,
    sequence,
    parents,
    ...(keyringRoot !== undefined ? { keyringRoot } : {}),
    summaryRoot,
  };
  if (syncSummaryRootV1(summary) !== summaryRoot) {
    throw new Error('Malformed V5 merge summary.');
  }
  return summary;
}

function snapshotConflicts(
  rawConflicts: unknown[]
): KnowledgeMergeConflictV1[] {
  const len = rawConflicts.length;
  const out: KnowledgeMergeConflictV1[] = [];
  for (let i = 0; i < len; i += 1) {
    if (rawConflicts.length !== len || !hasOwn(rawConflicts, i)) {
      throw new Error('Malformed V5 merge conflict.');
    }
    const rawConflict = rawConflicts[i];
    if (!isPlainRecord(rawConflict))
      throw new Error('Malformed V5 merge conflict.');
    const kind = ownField(rawConflict, 'kind');
    const key = ownField(rawConflict, 'key');
    const ancestor = ownField(rawConflict, 'ancestor');
    const rawLocal = ownField(rawConflict, 'local');
    const rawRemote = ownField(rawConflict, 'remote');
    if (
      (kind !== 'event-target' && kind !== 'commit-field' && kind !== 'view') ||
      typeof key !== 'string' ||
      !key ||
      (ancestor !== null && !isDigest(ancestor))
    ) {
      throw new Error('Malformed V5 merge conflict.');
    }
    const local = snapshotDigestList(rawLocal);
    const remote = snapshotDigestList(rawRemote);
    if (!local.length || !remote.length)
      throw new Error('Malformed V5 merge conflict.');
    out.push({ kind, key, ancestor, local, remote });
  }
  if (rawConflicts.length !== len)
    throw new Error('Malformed V5 merge conflict.');
  return out;
}

function cloneSummary(s: KnowledgeSyncSummaryV1): KnowledgeSyncSummaryV1 {
  return { ...s, parents: [...s.parents] };
}

function clonePlan(plan: KnowledgeMergePlanV1): KnowledgeMergePlanV1 {
  return {
    ...plan,
    ancestor: cloneSummary(plan.ancestor),
    local: cloneSummary(plan.local),
    remote: cloneSummary(plan.remote),
    localOnlyObjectIds: [...plan.localOnlyObjectIds],
    remoteOnlyObjectIds: [...plan.remoteOnlyObjectIds],
    localOnlyEventIds: [...plan.localOnlyEventIds],
    remoteOnlyEventIds: [...plan.remoteOnlyEventIds],
    conflicts: plan.conflicts.map((c) => ({
      ...c,
      local: [...c.local],
      remote: [...c.remote],
    })),
  };
}

function cloneResolution(
  res: KnowledgeMergeResolutionV1
): KnowledgeMergeResolutionV1 {
  return {
    decisions: res.decisions.map((d) => ({
      kind: d.kind,
      key: d.key,
      choice: d.choice,
    })),
  };
}

function onlyIds(ids: Digest[], excluded: Set<Digest>): Digest[] {
  return [...new Set(ids.filter((id) => !excluded.has(id)))].sort(compareUtf8);
}
function sameIds(left: Digest[], right: Digest[]): boolean {
  return (
    left.length === right.length &&
    left.every((id, index) => id === right[index])
  );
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
function normalizeImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  const direct = copyIntrinsicBufferBytes(input);
  if (direct !== null) return mountKnowledgeImageV5(direct);
  if (
    isPlainRecord(input) &&
    hasOwn(input, 'bytes') &&
    hasOwn(input, 'commit')
  ) {
    const nested = copyIntrinsicBufferBytes(input.bytes);
    if (nested !== null) return mountKnowledgeImageV5(nested);
  }
  throw new Error(
    'V5 merge image must be a mounted image, Uint8Array, or ArrayBuffer.'
  );
}
function compareUtf8(left: string, right: string): number {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}
