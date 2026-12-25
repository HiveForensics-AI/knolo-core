import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  type Digest,
  type KnowledgeImageV5,
} from '@knolo/core';
import {
  REFLEX_SCHEMA_VERSIONS,
  type ReflexAtomV1,
  type ReflexBundleV1,
  type ReflexManifestV1,
  validateReflexAtomV1,
  validateReflexBundleV1,
} from './index.js';

export type ReflexSourceInput = {
  bytes: Uint8Array;
  meta?: Record<string, unknown>;
};

export type ReflexBundleBuildInput = Omit<
  ReflexBundleV1,
  'requiredAtomIds' | 'triggerAtomIds' | 'atomIds' | 'optionalAtomIds'
> & {
  requiredAtomIds?: string[];
  triggerAtomIds?: string[];
  atomIds?: string[];
  optionalAtomIds?: string[];
  requiredAtomKeys?: string[];
  triggerAtomKeys?: string[];
  atomKeys?: string[];
  optionalAtomKeys?: string[];
};

export type ReflexBuildInput = {
  namespace: string;
  atoms: ReflexAtomV1[];
  bundles: ReflexBundleBuildInput[];
  sources?: ReflexSourceInput[];
  actor?: string;
};

export type ReflexBuildResult = {
  image: KnowledgeImageV5;
  behaviorRoot: Digest;
  manifest: ReflexManifestV1;
};

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function snapshotSourceBytes(value: unknown): Uint8Array {
  if (
    !value ||
    typeof value !== 'object' ||
    !ArrayBuffer.isView(value) ||
    !TYPED_ARRAY_TAG_GETTER
  ) {
    throw new Error('Reflex build source bytes must be a Uint8Array.');
  }
  try {
    if (TYPED_ARRAY_TAG_GETTER.call(value) !== 'Uint8Array') {
      throw new Error('Reflex build source bytes must be a Uint8Array.');
    }
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? (TYPED_ARRAY_BUFFER_GETTER.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(value))
      : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(value))
      : (value as Uint8Array).byteLength;
    let isShared = false;
    if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER) {
      try {
        SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(backing);
        isShared = true;
      } catch {
        // Not a SharedArrayBuffer.
      }
    }
    if (!isShared) {
      if (ARRAY_BUFFER_DETACHED_GETTER?.call(backing) === true) {
        throw new Error('Reflex build source bytes must be a Uint8Array.');
      }
      const backingLength = Number(
        ARRAY_BUFFER_BYTE_LENGTH_GETTER!.call(backing)
      );
      if (byteOffset + byteLength > backingLength) {
        throw new Error('Reflex build source bytes must be a Uint8Array.');
      }
    }
    const slice = new Uint8Array(backing, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(slice);
    return copy;
  } catch {
    throw new Error('Reflex build source bytes must be a Uint8Array.');
  }
}

export function buildReflexImageV1(input: ReflexBuildInput): ReflexBuildResult {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    !own(input, 'namespace') ||
    typeof input.namespace !== 'string' ||
    !input.namespace.trim()
  ) {
    throw new Error('Reflex build namespace is required.');
  }
  if (
    !own(input, 'atoms') ||
    !Array.isArray(input.atoms) ||
    !own(input, 'bundles') ||
    !Array.isArray(input.bundles)
  ) {
    throw new Error('Reflex build atoms and bundles are required.');
  }
  const actor = own(input, 'actor') ? input.actor : undefined;
  if (actor !== undefined && (typeof actor !== 'string' || !actor.trim())) {
    throw new Error('Reflex build actor must be a non-empty string.');
  }
  for (let i = 0; i < input.atoms.length; i += 1) {
    if (!own(input.atoms, i)) {
      throw new Error('Reflex build atoms must not be sparse.');
    }
    validateReflexAtomV1(input.atoms[i]);
  }
  for (let i = 0; i < input.bundles.length; i += 1) {
    if (!own(input.bundles, i)) {
      throw new Error('Reflex build bundles must not be sparse.');
    }
  }
  const rawSources = own(input, 'sources') ? input.sources : undefined;
  const snapshottedSources: Array<{
    bytes: Uint8Array;
    meta: Record<string, unknown> | undefined;
  }> = [];
  if (rawSources !== undefined) {
    if (!Array.isArray(rawSources)) {
      throw new Error('Reflex build sources must be an array.');
    }
    for (let i = 0; i < rawSources.length; i += 1) {
      if (!own(rawSources, i)) {
        throw new Error('Reflex build sources must not be sparse.');
      }
      const source = rawSources[i];
      if (
        !source ||
        typeof source !== 'object' ||
        Array.isArray(source) ||
        !own(source, 'bytes')
      ) {
        throw new Error('Reflex build source bytes must be a Uint8Array.');
      }
      const bytes = snapshotSourceBytes(source.bytes);
      const sourceMeta = own(source, 'meta') ? source.meta : undefined;
      if (
        sourceMeta !== undefined &&
        (!sourceMeta ||
          typeof sourceMeta !== 'object' ||
          Array.isArray(sourceMeta))
      ) {
        throw new Error('Reflex build source meta must be an object.');
      }
      snapshottedSources.push({
        bytes,
        meta: sourceMeta as Record<string, unknown> | undefined,
      });
    }
  }

  const atoms = uniqueByKey(input.atoms, 'atom');
  const sourceObjects = snapshottedSources.map((source) => {
    return {
      kind: 'source' as const,
      bytes: source.bytes,
      meta: {
        ...(source.meta ?? {}),
        reflex_namespace: input.namespace,
        reflex_role: 'evidence',
      },
    };
  });
  const sourceIds = sourceObjects.map((source) =>
    objectId(source.kind, source.bytes, source.meta)
  );
  const sourceSet = new Set(sourceIds);
  if (sourceSet.size !== sourceIds.length) {
    throw new Error('Duplicate Reflex source in build input.');
  }

  for (const atom of atoms) {
    if (atom.scope.namespace !== input.namespace)
      throw new Error(`Atom outside build namespace: ${atom.key}`);
    for (const sourceId of atom.sourceIds) {
      if (!sourceSet.has(sourceId))
        throw new Error(`Atom references missing source: ${atom.key}`);
    }
  }

  const atomObjects = atoms.map((atom) => {
    const bytes = canonicalCbor(atom as never);
    const meta = {
      reflex_namespace: input.namespace,
      reflex_role: 'atom',
      reflex_schema: REFLEX_SCHEMA_VERSIONS.atom,
      reflex_type: atom.type,
    };
    return { atom, bytes, meta, id: objectId('metadata', bytes, meta) };
  });
  const atomIds = new Set(atomObjects.map((object) => object.id));
  validateAtomReferences(atoms, atomObjects, atomIds);
  const bundles = uniqueByKey(
    input.bundles.map((bundle) => normalizeBundle(bundle, atomObjects)),
    'bundle'
  );
  for (const bundle of bundles) {
    if (bundle.namespace !== input.namespace)
      throw new Error(`Bundle outside build namespace: ${bundle.key}`);
  }

  const bundleObjects = bundles.map((bundle) => {
    const bytes = canonicalCbor(bundle as never);
    const meta = {
      reflex_namespace: input.namespace,
      reflex_role: 'bundle',
      reflex_schema: REFLEX_SCHEMA_VERSIONS.bundle,
    };
    return { bundle, bytes, meta, id: objectId('metadata', bytes, meta) };
  });
  for (const { bundle } of bundleObjects) {
    for (const atomId of [
      ...(bundle.requiredAtomIds ?? []),
      ...(bundle.triggerAtomIds ?? []),
      ...(bundle.optionalAtomIds ?? []),
    ]) {
      if (!atomIds.has(atomId))
        throw new Error(`Bundle references missing atom: ${bundle.key}`);
    }
  }

  const projectionObjects = atomObjects.map(({ atom, id: atomId }) => {
    const bytes = new TextEncoder().encode(projectionText(atom));
    const meta = {
      reflex_atom: atomId,
      reflex_namespace: input.namespace,
      reflex_role: 'projection',
    };
    return {
      kind: 'chunk' as const,
      bytes,
      meta,
      id: objectId('chunk', bytes, meta),
    };
  });
  const manifest: ReflexManifestV1 = {
    schema: REFLEX_SCHEMA_VERSIONS.manifest,
    atomIds: atomObjects.map(({ id }) => id),
    bundleIds: bundleObjects.map(({ id }) => id),
    projectionIds: projectionObjects.map(({ id }) => id),
    sourceIds,
    profileIds: [],
    evaluationIds: [],
    behaviorRoot: '',
  };
  manifest.behaviorRoot = computeReflexBehaviorRootV1(manifest);
  const manifestBytes = canonicalCbor(manifest as never);
  const manifestMeta = {
    reflex_namespace: input.namespace,
    reflex_role: 'manifest',
    reflex_schema: REFLEX_SCHEMA_VERSIONS.manifest,
  };
  const objects = [
    ...sourceObjects,
    ...atomObjects.map(({ bytes, meta }) => ({
      kind: 'metadata' as const,
      bytes,
      meta,
    })),
    ...bundleObjects.map(({ bytes, meta }) => ({
      kind: 'metadata' as const,
      bytes,
      meta,
    })),
    ...projectionObjects.map(({ bytes, meta }) => ({
      kind: 'chunk' as const,
      bytes,
      meta,
    })),
    { kind: 'metadata' as const, bytes: manifestBytes, meta: manifestMeta },
  ];
  const image = createKnowledgeImageV5({
    actor: actor ?? 'knolo-reflex-compiler-v1',
    objects,
  });
  return { image, behaviorRoot: manifest.behaviorRoot, manifest };
}

export const REFLEX_COMPILER_CONTRACT_V1 = 'knolo-reflex-compiler-v1' as const;

function denseStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array of strings.`);
  }
  const result: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!own(value, i) || typeof value[i] !== 'string') {
      throw new Error(`${label} must be an array of strings.`);
    }
    result.push(value[i]);
  }
  return result;
}

export function computeReflexBehaviorRootV1(
  manifest: Pick<
    ReflexManifestV1,
    'atomIds' | 'bundleIds' | 'projectionIds' | 'sourceIds'
  >
): Digest {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Reflex manifest must be an object.');
  }
  const atomIds = denseStringArray(
    own(manifest, 'atomIds') ? manifest.atomIds : undefined,
    'Reflex manifest atomIds'
  );
  const bundleIds = denseStringArray(
    own(manifest, 'bundleIds') ? manifest.bundleIds : undefined,
    'Reflex manifest bundleIds'
  );
  const projectionIds = denseStringArray(
    own(manifest, 'projectionIds') ? manifest.projectionIds : undefined,
    'Reflex manifest projectionIds'
  );
  const sourceIds = denseStringArray(
    own(manifest, 'sourceIds') ? manifest.sourceIds : undefined,
    'Reflex manifest sourceIds'
  );
  return digestDomain(
    'reflex-behavior',
    canonicalCbor({
      version: 1,
      atomIds: atomIds.slice().sort(),
      bundleIds: bundleIds.slice().sort(),
      projectionIds: projectionIds.slice().sort(),
      sourceIds: sourceIds.slice().sort(),
      compiler: REFLEX_COMPILER_CONTRACT_V1,
    } as never)
  );
}

function normalizeBundle(
  input: ReflexBundleBuildInput,
  atomObjects: Array<{ atom: ReflexAtomV1; id: Digest }>
): ReflexBundleV1 {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Reflex bundle must be an object.');
  }
  const ownOptStrings = (
    key: keyof ReflexBundleBuildInput
  ): string[] | undefined => {
    if (!own(input, key)) return undefined;
    const raw = input[key];
    if (raw === undefined) return undefined;
    return denseStringArray(raw, `Reflex bundle ${String(key)}`);
  };
  const idByKey = new Map(atomObjects.map(({ atom, id }) => [atom.key, id]));
  const resolve = (
    ids: string[] | undefined,
    keys: string[] | undefined,
    label: string
  ): string[] => {
    const resolved = [...(ids ?? [])];
    for (const key of keys ?? []) {
      const id = idByKey.get(key);
      if (!id)
        throw new Error(`Bundle references missing atom ${label}: ${key}`);
      resolved.push(id);
    }
    return [...new Set(resolved)];
  };
  const requiredIdsInput = ownOptStrings('requiredAtomIds');
  const legacyIdsInput = ownOptStrings('atomIds');
  if (
    requiredIdsInput !== undefined &&
    legacyIdsInput !== undefined &&
    (requiredIdsInput.length !== legacyIdsInput.length ||
      requiredIdsInput.some((id, idx) => id !== legacyIdsInput[idx]))
  ) {
    throw new Error('Reflex bundle requiredAtomIds and atomIds disagree.');
  }
  const requiredKeysInput = ownOptStrings('requiredAtomKeys');
  const legacyKeysInput = ownOptStrings('atomKeys');
  if (
    requiredKeysInput !== undefined &&
    legacyKeysInput !== undefined &&
    (requiredKeysInput.length !== legacyKeysInput.length ||
      requiredKeysInput.some((key, idx) => key !== legacyKeysInput[idx]))
  ) {
    throw new Error('Reflex bundle requiredAtomKeys and atomKeys disagree.');
  }
  const hasTriggerMode =
    own(input, 'triggerMode') && input.triggerMode !== undefined;
  const bundle: ReflexBundleV1 = {
    schema: (own(input, 'schema')
      ? input.schema
      : undefined) as ReflexBundleV1['schema'],
    key: (own(input, 'key') ? input.key : undefined) as string,
    namespace: (own(input, 'namespace')
      ? input.namespace
      : undefined) as string,
    requiredAtomIds: resolve(
      requiredIdsInput ?? legacyIdsInput,
      requiredKeysInput ?? legacyKeysInput,
      'key'
    ),
    outputSchema: (own(input, 'outputSchema')
      ? input.outputSchema
      : undefined) as ReflexBundleV1['outputSchema'],
    renderer: (own(input, 'renderer')
      ? input.renderer
      : undefined) as ReflexBundleV1['renderer'],
    ...(hasTriggerMode ? { triggerMode: input.triggerMode } : {}),
    triggerAtomIds: [],
  };
  const triggerIdsInput = ownOptStrings('triggerAtomIds');
  const triggerKeysInput = ownOptStrings('triggerAtomKeys');
  const triggerWasSpecified =
    triggerIdsInput !== undefined || triggerKeysInput !== undefined;
  const triggerAtomIds = resolve(
    triggerIdsInput,
    triggerKeysInput,
    'trigger key'
  );
  bundle.triggerAtomIds = triggerWasSpecified
    ? triggerAtomIds
    : (bundle.requiredAtomIds ?? []).slice();
  const optionalAtomIds = resolve(
    ownOptStrings('optionalAtomIds'),
    ownOptStrings('optionalAtomKeys'),
    'optional key'
  );
  if (optionalAtomIds.length) bundle.optionalAtomIds = optionalAtomIds;
  validateReflexBundleV1(bundle);
  if (
    bundle.optionalAtomIds?.some((id) =>
      (bundle.requiredAtomIds ?? []).includes(id)
    )
  ) {
    throw new Error(
      `Reflex bundle optional atom is also required: ${bundle.key}`
    );
  }
  return bundle;
}

function objectId(
  kind: string,
  bytes: Uint8Array,
  meta: Record<string, unknown>
): Digest {
  return digestDomain('object', canonicalCbor({ kind, bytes, meta } as never));
}

function uniqueByKey<T extends { key: string }>(
  values: T[],
  label: string
): T[] {
  const keys = new Set<string>();
  for (const value of values) {
    if (keys.has(value.key))
      throw new Error(`Duplicate Reflex ${label} key: ${value.key}`);
    keys.add(value.key);
  }
  return values.slice();
}

function validateAtomReferences(
  _atoms: ReflexAtomV1[],
  atomObjects: Array<{ atom: ReflexAtomV1; id: Digest }>,
  atomIds: Set<Digest>
): void {
  const idByKey = new Map(
    atomObjects.map(({ atom, id }) => [atom.key, id] as const)
  );
  const resolveRelation = (relation: string, owner: ReflexAtomV1): Digest => {
    if (isDigest(relation)) {
      if (!atomIds.has(relation))
        throw new Error(`Atom references missing relation: ${owner.key}`);
      return relation;
    }
    const id = idByKey.get(relation);
    if (!id)
      throw new Error(
        `Atom ${owner.key} references missing atom key: ${relation}`
      );
    return id;
  };
  const graph = new Map<Digest, Digest[]>();
  for (const { atom, id } of atomObjects) {
    const requiredSet = new Set<Digest>();
    const dependencies: Digest[] = [];
    for (const dependency of atom.requires) {
      const targetId = resolveRelation(dependency, atom);
      if (requiredSet.has(targetId)) {
        throw new Error(`Duplicate Reflex atom dependency: ${atom.key}`);
      }
      requiredSet.add(targetId);
      dependencies.push(targetId);
    }
    graph.set(id, dependencies);
    const conflictSet = new Set<Digest>();
    for (const conflict of atom.conflicts) {
      const targetId = resolveRelation(conflict, atom);
      if (conflictSet.has(targetId)) {
        throw new Error(`Duplicate Reflex atom conflict: ${atom.key}`);
      }
      conflictSet.add(targetId);
    }
  }
  const state = new Map<Digest, 1 | 2>();
  for (const { id: startId } of atomObjects) {
    if (state.get(startId) === 2) continue;
    const stack: Array<{ id: Digest; index: number }> = [
      { id: startId, index: 0 },
    ];
    state.set(startId, 1);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const deps = graph.get(frame.id) ?? [];
      if (frame.index < deps.length) {
        const nextId = deps[frame.index];
        frame.index += 1;
        const nextState = state.get(nextId);
        if (nextState === 1) throw new Error('Reflex atom dependency cycle.');
        if (nextState === undefined) {
          state.set(nextId, 1);
          stack.push({ id: nextId, index: 0 });
        }
      } else {
        state.set(frame.id, 2);
        stack.pop();
      }
    }
  }
}

function isDigest(value: string): value is Digest {
  return /^sha256-[0-9a-f]{64}$/.test(value);
}

function projectionText(atom: ReflexAtomV1): string {
  return [
    atom.key,
    atom.type,
    atom.scope.namespace,
    atom.scope.productVersion ?? '',
    atom.scope.locale ?? '',
    stableStringify(atom.body),
  ].join('\n');
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
