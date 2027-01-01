import {
  inspectKnowledgeImageV5,
  mountKnowledgeImageV5,
  canonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';
import {
  verifyKnowledgeQueryIndexV5,
  type KnowledgeQueryIndexV1,
} from './knowledge_query_index_v5.js';
import {
  verifyKnowledgeQueryHistoryV5,
  type KnowledgeQueryHistoryV1,
} from './knowledge_query_history_v5.js';
import {
  verifyKnowledgeRunV1,
  type KnowledgeRunStatusV1,
  type KnowledgeRunV1,
} from './knowledge_run_v5.js';
import {
  serializeKnowledgeSyncReplayStateV1,
  type KnowledgeSyncReplayStateV1,
} from './knowledge_sync_exchange_v5.js';

export type KnowledgeRuntimeDiagnosticsInputV1 = {
  image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array;
  queryIndex?: KnowledgeQueryIndexV1;
  queryHistory?: KnowledgeQueryHistoryV1;
  run?: KnowledgeRunV1;
  replayState?: KnowledgeSyncReplayStateV1;
};

export type KnowledgeRuntimeDiagnosticsV1 = {
  version: 1;
  valid: true;
  image: {
    stateRoot: Digest;
    commitDigest: Digest;
    sequence: number;
    objectCount: number;
    eventCount: number;
    segmentCount: number;
    activeSuperblock: 'A' | 'B';
  };
  queryIndex?: { stateRoot: Digest; indexRoot: Digest; objectCount: number };
  queryHistory?: { historyRoot: Digest; entryCount: number };
  run?: {
    runId: Digest;
    runRoot: Digest;
    imageStateRoot: Digest;
    status: KnowledgeRunV1['status'];
    sequence: number;
  };
  replay?: { cacheRoot: Digest; entryCount: number; maxEntries: number };
  diagnosticsRoot: Digest;
};

// An artifact under another name would not be checked, and the result would
// still say `valid: true`.
const INPUT_KEYS = [
  'image',
  'queryIndex',
  'queryHistory',
  'run',
  'replayState',
];
const STRICT_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;
const DIAG_REQUIRED_KEYS = new Set([
  'version',
  'valid',
  'image',
  'diagnosticsRoot',
]);
const DIAG_OPTIONAL_KEYS = new Set([
  'queryIndex',
  'queryHistory',
  'run',
  'replay',
]);
const DIAG_IMAGE_KEYS = new Set([
  'stateRoot',
  'commitDigest',
  'sequence',
  'objectCount',
  'eventCount',
  'segmentCount',
  'activeSuperblock',
]);
const DIAG_INDEX_KEYS = new Set(['stateRoot', 'indexRoot', 'objectCount']);
const DIAG_HISTORY_KEYS = new Set(['historyRoot', 'entryCount']);
const DIAG_RUN_KEYS = new Set([
  'runId',
  'runRoot',
  'imageStateRoot',
  'status',
  'sequence',
]);
const DIAG_REPLAY_KEYS = new Set(['cacheRoot', 'entryCount', 'maxEntries']);
const EMPTY_KEYS = new Set<string>();
const RUN_STATUSES = new Set<KnowledgeRunStatusV1>([
  'pending',
  'running',
  'paused',
  'completed',
  'failed',
]);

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
const AB_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const AB_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SAB_BYTE_LENGTH =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

export function inspectKnowledgeRuntimeV5(
  input: KnowledgeRuntimeDiagnosticsInputV1
): KnowledgeRuntimeDiagnosticsV1 {
  if (!isPlainRecord(input) || !hasOwn(input, 'image')) {
    throw new Error('Malformed V5 runtime diagnostics input.');
  }
  let unknown: string | undefined;
  try {
    unknown = Object.keys(input).find((key) => !INPUT_KEYS.includes(key));
  } catch {
    throw new Error('Malformed V5 runtime diagnostics input.');
  }
  if (unknown !== undefined) {
    throw new Error(
      `Malformed V5 runtime diagnostics input. Unknown field ${JSON.stringify(unknown)}. Known fields: ${INPUT_KEYS.join(', ')}.`
    );
  }
  const rawImage = input.image;
  const rawQueryIndex = ownProp(input, 'queryIndex');
  const rawQueryHistory = ownProp(input, 'queryHistory');
  const rawRun = ownProp(input, 'run');
  const rawReplayState = ownProp(input, 'replayState');

  const image = resolveVerifiedImage(rawImage);
  const imageInspection = inspectKnowledgeImageV5(image.bytes);
  const diagnostics: Omit<KnowledgeRuntimeDiagnosticsV1, 'diagnosticsRoot'> = {
    version: 1,
    valid: true,
    image: {
      stateRoot: image.stateRoot,
      commitDigest: image.commitDigest,
      sequence: image.commit.sequence,
      objectCount: image.objects.length,
      eventCount: image.events.length,
      segmentCount: image.segments.length,
      activeSuperblock: imageInspection.activeSuperblock,
    },
  };
  if (rawQueryIndex !== undefined) {
    const queryIndex = snapshotArtifactValue(
      rawQueryIndex
    ) as KnowledgeQueryIndexV1;
    verifyKnowledgeQueryIndexV5(image, queryIndex);
    diagnostics.queryIndex = {
      stateRoot: queryIndex.stateRoot,
      indexRoot: queryIndex.indexRoot,
      objectCount: queryIndex.objectIds.length,
    };
  }
  if (rawQueryHistory !== undefined) {
    const queryHistory = snapshotArtifactValue(
      rawQueryHistory
    ) as KnowledgeQueryHistoryV1;
    verifyKnowledgeQueryHistoryV5(queryHistory);
    diagnostics.queryHistory = {
      historyRoot: queryHistory.historyRoot,
      entryCount: queryHistory.entries.length,
    };
  }
  if (rawRun !== undefined) {
    const run = snapshotArtifactValue(rawRun) as KnowledgeRunV1;
    verifyKnowledgeRunV1(run);
    if (run.imageStateRoot !== image.stateRoot) {
      throw new Error('V5 runtime diagnostic run image root mismatch.');
    }
    diagnostics.run = {
      runId: run.runId,
      runRoot: run.runRoot,
      imageStateRoot: run.imageStateRoot,
      status: run.status,
      sequence: run.sequence,
    };
  }
  if (rawReplayState !== undefined) {
    const replayState = snapshotArtifactValue(
      rawReplayState
    ) as KnowledgeSyncReplayStateV1;
    serializeKnowledgeSyncReplayStateV1(replayState);
    diagnostics.replay = {
      cacheRoot: replayState.cacheRoot,
      entryCount: replayState.entries.length,
      maxEntries: replayState.maxEntries,
    };
  }
  return { ...diagnostics, diagnosticsRoot: diagnosticsRoot(diagnostics) };
}

export function verifyKnowledgeRuntimeDiagnosticsV5(
  input: KnowledgeRuntimeDiagnosticsInputV1,
  diagnostics: KnowledgeRuntimeDiagnosticsV1
): void {
  const snapped = snapshotDiagnostics(diagnostics);
  const expected = inspectKnowledgeRuntimeV5(input);
  let actualRoot: Digest;
  let actualBytes: Uint8Array;
  try {
    actualRoot = diagnosticsRoot(snapped);
    actualBytes = canonicalCbor(snapped as unknown as CborValue);
  } catch {
    throw new Error('Malformed V5 runtime diagnostics.');
  }
  const expectedBytes = canonicalCbor(expected as unknown as CborValue);
  if (
    actualRoot !== snapped.diagnosticsRoot ||
    !bytesEqual(expectedBytes, actualBytes)
  ) {
    throw new Error('V5 runtime diagnostics root mismatch.');
  }
}

function diagnosticsRoot(
  diagnostics:
    | Omit<KnowledgeRuntimeDiagnosticsV1, 'diagnosticsRoot'>
    | KnowledgeRuntimeDiagnosticsV1
): Digest {
  const { diagnosticsRoot: _ignored, ...body } =
    diagnostics as KnowledgeRuntimeDiagnosticsV1;
  return digestDomain(
    'runtime-diagnostics',
    canonicalCbor(body as unknown as CborValue)
  );
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function snapshotDiagnostics(raw: unknown): KnowledgeRuntimeDiagnosticsV1 {
  assertExactEnumerableRecord(raw, DIAG_REQUIRED_KEYS, DIAG_OPTIONAL_KEYS);
  const version = raw.version;
  const valid = raw.valid;
  const rawImage = raw.image;
  const rawRoot = raw.diagnosticsRoot;
  if (
    version !== 1 ||
    valid !== true ||
    typeof rawRoot !== 'string' ||
    !STRICT_DIGEST_RE.test(rawRoot)
  ) {
    throw new Error('Malformed V5 runtime diagnostics.');
  }
  const snapped: KnowledgeRuntimeDiagnosticsV1 = {
    version: 1,
    valid: true,
    image: snapshotDiagnosticsImage(rawImage),
    diagnosticsRoot: rawRoot,
  };
  if (hasOwn(raw, 'queryIndex')) {
    const section = raw.queryIndex;
    assertExactEnumerableRecord(section, DIAG_INDEX_KEYS, EMPTY_KEYS);
    snapped.queryIndex = {
      stateRoot: assertDiagnosticsDigest(section.stateRoot),
      indexRoot: assertDiagnosticsDigest(section.indexRoot),
      objectCount: assertDiagnosticsCount(section.objectCount),
    };
  }
  if (hasOwn(raw, 'queryHistory')) {
    const section = raw.queryHistory;
    assertExactEnumerableRecord(section, DIAG_HISTORY_KEYS, EMPTY_KEYS);
    snapped.queryHistory = {
      historyRoot: assertDiagnosticsDigest(section.historyRoot),
      entryCount: assertDiagnosticsCount(section.entryCount),
    };
  }
  if (hasOwn(raw, 'run')) {
    const section = raw.run;
    assertExactEnumerableRecord(section, DIAG_RUN_KEYS, EMPTY_KEYS);
    const status = section.status;
    if (
      typeof status !== 'string' ||
      !RUN_STATUSES.has(status as KnowledgeRunStatusV1)
    ) {
      throw new Error('Malformed V5 runtime diagnostics.');
    }
    snapped.run = {
      runId: assertDiagnosticsDigest(section.runId),
      runRoot: assertDiagnosticsDigest(section.runRoot),
      imageStateRoot: assertDiagnosticsDigest(section.imageStateRoot),
      status: status as KnowledgeRunStatusV1,
      sequence: assertDiagnosticsCount(section.sequence),
    };
  }
  if (hasOwn(raw, 'replay')) {
    const section = raw.replay;
    assertExactEnumerableRecord(section, DIAG_REPLAY_KEYS, EMPTY_KEYS);
    snapped.replay = {
      cacheRoot: assertDiagnosticsDigest(section.cacheRoot),
      entryCount: assertDiagnosticsCount(section.entryCount),
      maxEntries: assertDiagnosticsCount(section.maxEntries),
    };
  }
  return snapped;
}

function snapshotDiagnosticsImage(
  raw: unknown
): KnowledgeRuntimeDiagnosticsV1['image'] {
  assertExactEnumerableRecord(raw, DIAG_IMAGE_KEYS, EMPTY_KEYS);
  const activeSuperblock = raw.activeSuperblock;
  if (activeSuperblock !== 'A' && activeSuperblock !== 'B') {
    throw new Error('Malformed V5 runtime diagnostics.');
  }
  return {
    stateRoot: assertDiagnosticsDigest(raw.stateRoot),
    commitDigest: assertDiagnosticsDigest(raw.commitDigest),
    sequence: assertDiagnosticsCount(raw.sequence),
    objectCount: assertDiagnosticsCount(raw.objectCount),
    eventCount: assertDiagnosticsCount(raw.eventCount),
    segmentCount: assertDiagnosticsCount(raw.segmentCount),
    activeSuperblock,
  };
}

function assertExactEnumerableRecord(
  value: unknown,
  requiredKeys: Set<string>,
  optionalKeys: Set<string>
): asserts value is Record<string, unknown> {
  if (!isPlainRecord(value))
    throw new Error('Malformed V5 runtime diagnostics.');
  for (const key of Reflect.ownKeys(value)) {
    if (
      typeof key !== 'string' ||
      !Object.prototype.propertyIsEnumerable.call(value, key) ||
      (!requiredKeys.has(key) && !optionalKeys.has(key))
    ) {
      throw new Error('Malformed V5 runtime diagnostics.');
    }
  }
  for (const key of requiredKeys) {
    if (!hasOwn(value, key))
      throw new Error('Malformed V5 runtime diagnostics.');
  }
}

function assertDiagnosticsDigest(value: unknown): Digest {
  if (typeof value !== 'string' || !STRICT_DIGEST_RE.test(value)) {
    throw new Error('Malformed V5 runtime diagnostics.');
  }
  return value;
}

function assertDiagnosticsCount(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    throw new Error('Malformed V5 runtime diagnostics.');
  }
  return value;
}

function snapshotArtifactValue(
  value: unknown,
  seen = new Set<object>()
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (isUint8ArrayLike(value)) {
    return snapshotUint8Array(
      value,
      'Malformed V5 runtime diagnostics input.',
      true
    );
  }
  if (typeof value !== 'object' || seen.has(value)) {
    throw new Error('Malformed V5 runtime diagnostics input.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out = new Array<unknown>(value.length);
      for (let i = 0; i < value.length; i += 1) {
        if (!hasOwn(value, i))
          throw new Error('Malformed V5 runtime diagnostics input.');
        out[i] = snapshotArtifactValue(value[i], seen);
      }
      return out;
    }
    if (!isPlainRecord(value))
      throw new Error('Malformed V5 runtime diagnostics input.');
    const out: Record<string, unknown> =
      Object.getPrototypeOf(value) === null ? Object.create(null) : {};
    for (const key of Object.keys(value)) {
      Object.defineProperty(out, key, {
        value: snapshotArtifactValue(value[key], seen),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function resolveVerifiedImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  const binary = trySnapshotBinaryImage(input);
  if (binary !== null) return mountKnowledgeImageV5(binary);
  if (ArrayBuffer.isView(input) || !isPlainRecord(input)) {
    throw new Error('Malformed V5 runtime diagnostics image.');
  }
  if (
    !hasOwn(input, 'bytes') ||
    !hasOwn(input, 'stateRoot') ||
    !hasOwn(input, 'commitDigest') ||
    !hasOwn(input, 'commit') ||
    !hasOwn(input, 'objects') ||
    !hasOwn(input, 'events') ||
    !hasOwn(input, 'segments')
  ) {
    throw new Error('Malformed V5 runtime diagnostics image.');
  }
  const rawBytes = input.bytes;
  const stateRoot = input.stateRoot;
  const commitDigest = input.commitDigest;
  const rawCommit = input.commit;
  const objects = input.objects;
  const events = input.events;
  const segments = input.segments;
  const hasActiveSuperblock = hasOwn(input, 'activeSuperblock');
  const activeSuperblock = hasActiveSuperblock
    ? input.activeSuperblock
    : undefined;
  if (
    !isUint8ArrayLike(rawBytes) ||
    !isPlainRecord(rawCommit) ||
    !hasOwn(rawCommit, 'sequence')
  ) {
    throw new Error('Malformed V5 runtime diagnostics image.');
  }
  const verified = mountKnowledgeImageV5(
    snapshotUint8Array(
      rawBytes,
      'Malformed V5 runtime diagnostics image.',
      false
    )
  );
  if (
    stateRoot !== verified.stateRoot ||
    commitDigest !== verified.commitDigest ||
    (hasActiveSuperblock &&
      activeSuperblock !== undefined &&
      activeSuperblock !== verified.activeSuperblock) ||
    !Array.isArray(objects) ||
    objects.length !== verified.objects.length ||
    !Array.isArray(events) ||
    events.length !== verified.events.length ||
    !Array.isArray(segments) ||
    segments.length !== verified.segments.length
  ) {
    throw new Error('V5 runtime diagnostics image mismatch.');
  }
  let snappedCommit: unknown;
  let snappedObjects: unknown;
  let snappedEvents: unknown;
  let snappedSegments: unknown;
  try {
    snappedCommit = snapshotArtifactValue(rawCommit);
    snappedObjects = snapshotArtifactValue(objects);
    snappedEvents = snapshotArtifactValue(events);
    snappedSegments = snapshotArtifactValue(segments);
  } catch {
    throw new Error('Malformed V5 runtime diagnostics image.');
  }
  if (
    !sameImageValue(snappedCommit, verified.commit) ||
    !sameImageValue(snappedObjects, verified.objects) ||
    !sameImageValue(snappedEvents, verified.events) ||
    !sameImageValue(snappedSegments, verified.segments)
  ) {
    throw new Error('V5 runtime diagnostics image mismatch.');
  }
  return verified;
}

function sameImageValue(actual: unknown, expected: unknown): boolean {
  if (expected instanceof Uint8Array) {
    return isUint8ArrayLike(actual) && bytesEqual(actual, expected);
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      return false;
    }
    for (let i = 0; i < expected.length; i += 1) {
      if (!hasOwn(actual, i) || !sameImageValue(actual[i], expected[i])) {
        return false;
      }
    }
    return true;
  }
  if (isPlainRecord(expected)) {
    if (!isPlainRecord(actual)) return false;
    const expectedKeys = Object.keys(expected);
    if (Object.keys(actual).length !== expectedKeys.length) return false;
    for (const key of expectedKeys) {
      if (!hasOwn(actual, key) || !sameImageValue(actual[key], expected[key])) {
        return false;
      }
    }
    return true;
  }
  return Object.is(actual, expected);
}

function trySnapshotBinaryImage(input: unknown): Uint8Array | null {
  if (isUint8ArrayLike(input)) {
    return snapshotUint8Array(
      input,
      'Malformed V5 runtime diagnostics image.',
      false
    );
  }
  if (isBufferOfGetter(input, ArrayBuffer, AB_BYTE_LENGTH)) {
    if (isDetachedArrayBuffer(input))
      throw new Error('Malformed V5 runtime diagnostics image.');
    return copyArrayBuffer(input as ArrayBuffer);
  }
  if (
    typeof SharedArrayBuffer !== 'undefined' &&
    isBufferOfGetter(input, SharedArrayBuffer, SAB_BYTE_LENGTH)
  ) {
    return copyArrayBuffer(input as SharedArrayBuffer);
  }
  return null;
}

function copyArrayBuffer(buffer: ArrayBufferLike): Uint8Array {
  const view = new Uint8Array(buffer);
  if (view.byteLength === 0)
    throw new Error('Malformed V5 runtime diagnostics image.');
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy;
}

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (!buffer || typeof buffer !== 'object') return false;
  if (AB_DETACHED) {
    try {
      return AB_DETACHED.call(buffer) === true;
    } catch {
      return false;
    }
  }
  try {
    new DataView(buffer as ArrayBufferLike);
    return false;
  } catch {
    return true;
  }
}

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (!ArrayBuffer.isView(value) || !TYPED_ARRAY_TAG) return false;
  try {
    return TYPED_ARRAY_TAG.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isBufferOfGetter(
  value: unknown,
  _ctor: typeof ArrayBuffer | typeof SharedArrayBuffer,
  getter: ((this: unknown) => unknown) | undefined
): boolean {
  if (!value || typeof value !== 'object') return false;
  if (!getter) return false;
  try {
    getter.call(value);
    return true;
  } catch {
    return false;
  }
}

function snapshotUint8Array(
  value: unknown,
  errorMessage: string,
  allowEmpty: boolean
): Uint8Array {
  if (!isUint8ArrayLike(value)) throw new Error(errorMessage);
  try {
    const backing = TYPED_ARRAY_BUFFER
      ? TYPED_ARRAY_BUFFER.call(value)
      : value.buffer;
    if (isDetachedArrayBuffer(backing)) throw new Error(errorMessage);
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? Number(TYPED_ARRAY_BYTE_OFFSET.call(value))
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? Number(TYPED_ARRAY_BYTE_LENGTH.call(value))
      : value.byteLength;
    if (!allowEmpty && byteLength === 0) throw new Error(errorMessage);
    const copy = new Uint8Array(byteLength);
    copy.set(
      new Uint8Array(backing as ArrayBufferLike, byteOffset, byteLength)
    );
    return copy;
  } catch {
    throw new Error(errorMessage);
  }
}


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER = typeof FinalizationRegistry === 'function' ? FinalizationRegistry.prototype.unregister : undefined;
const SENTINEL_TARGET = {};
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (WEAK_REF_DEREF) { try { WEAK_REF_DEREF.call(value); return true; } catch { /* not WeakRef */ } }
  if (FINALIZATION_REGISTRY_UNREGISTER) { try { FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET); return true; } catch { /* not FinalizationRegistry */ } }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}
