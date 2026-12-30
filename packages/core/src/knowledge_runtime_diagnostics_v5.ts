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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin as
  Function | undefined;
const MAX_ARRAY_LENGTH = 0xffff_ffff;
const DENSE_SCAN_THRESHOLD = 256;
const MAX_ARTIFACT_NODES = 200_000;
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
  if (!isPlainRecord(input)) {
    throw new Error('Malformed V5 runtime diagnostics input.');
  }
  let hasImage = false;
  let unknown: string | undefined;
  try {
    hasImage = hasOwn(input, 'image');
    if (hasImage) {
      unknown = Object.keys(input).find((key) => !INPUT_KEYS.includes(key));
    }
  } catch {
    throw new Error('Malformed V5 runtime diagnostics input.');
  }
  if (!hasImage) {
    throw new Error('Malformed V5 runtime diagnostics input.');
  }
  if (unknown !== undefined) {
    throw new Error(
      `Malformed V5 runtime diagnostics input. Unknown field ${JSON.stringify(unknown)}. Known fields: ${INPUT_KEYS.join(', ')}.`
    );
  }
  const rawImage = ownProp(
    input,
    'image',
    'Malformed V5 runtime diagnostics input.'
  ) as KnowledgeRuntimeDiagnosticsInputV1['image'];
  const rawQueryIndex = ownProp(
    input,
    'queryIndex',
    'Malformed V5 runtime diagnostics input.'
  );
  const rawQueryHistory = ownProp(
    input,
    'queryHistory',
    'Malformed V5 runtime diagnostics input.'
  );
  const rawRun = ownProp(
    input,
    'run',
    'Malformed V5 runtime diagnostics input.'
  );
  const rawReplayState = ownProp(
    input,
    'replayState',
    'Malformed V5 runtime diagnostics input.'
  );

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
  const errMsg = 'Malformed V5 runtime diagnostics.';
  assertExactEnumerableRecord(raw, DIAG_REQUIRED_KEYS, DIAG_OPTIONAL_KEYS);
  const version = ownProp(raw, 'version', errMsg);
  const valid = ownProp(raw, 'valid', errMsg);
  const rawImage = ownProp(raw, 'image', errMsg);
  const rawRoot = ownProp(raw, 'diagnosticsRoot', errMsg);
  if (
    version !== 1 ||
    valid !== true ||
    typeof rawRoot !== 'string' ||
    !STRICT_DIGEST_RE.test(rawRoot)
  ) {
    throw new Error(errMsg);
  }
  const snapped: KnowledgeRuntimeDiagnosticsV1 = {
    version: 1,
    valid: true,
    image: snapshotDiagnosticsImage(rawImage),
    diagnosticsRoot: rawRoot,
  };
  let hasQI = false;
  let hasQH = false;
  let hasRun = false;
  let hasReplay = false;
  try {
    hasQI = hasOwn(raw, 'queryIndex');
    hasQH = hasOwn(raw, 'queryHistory');
    hasRun = hasOwn(raw, 'run');
    hasReplay = hasOwn(raw, 'replay');
  } catch {
    throw new Error(errMsg);
  }
  if (hasQI) {
    const section = ownProp(raw, 'queryIndex', errMsg);
    assertExactEnumerableRecord(section, DIAG_INDEX_KEYS, EMPTY_KEYS);
    snapped.queryIndex = {
      stateRoot: assertDiagnosticsDigest(ownProp(section, 'stateRoot', errMsg)),
      indexRoot: assertDiagnosticsDigest(ownProp(section, 'indexRoot', errMsg)),
      objectCount: assertDiagnosticsCount(
        ownProp(section, 'objectCount', errMsg)
      ),
    };
  }
  if (hasQH) {
    const section = ownProp(raw, 'queryHistory', errMsg);
    assertExactEnumerableRecord(section, DIAG_HISTORY_KEYS, EMPTY_KEYS);
    snapped.queryHistory = {
      historyRoot: assertDiagnosticsDigest(
        ownProp(section, 'historyRoot', errMsg)
      ),
      entryCount: assertDiagnosticsCount(
        ownProp(section, 'entryCount', errMsg)
      ),
    };
  }
  if (hasRun) {
    const section = ownProp(raw, 'run', errMsg);
    assertExactEnumerableRecord(section, DIAG_RUN_KEYS, EMPTY_KEYS);
    const status = ownProp(section, 'status', errMsg);
    if (
      typeof status !== 'string' ||
      !RUN_STATUSES.has(status as KnowledgeRunStatusV1)
    ) {
      throw new Error(errMsg);
    }
    snapped.run = {
      runId: assertDiagnosticsDigest(ownProp(section, 'runId', errMsg)),
      runRoot: assertDiagnosticsDigest(ownProp(section, 'runRoot', errMsg)),
      imageStateRoot: assertDiagnosticsDigest(
        ownProp(section, 'imageStateRoot', errMsg)
      ),
      status: status as KnowledgeRunStatusV1,
      sequence: assertDiagnosticsCount(ownProp(section, 'sequence', errMsg)),
    };
  }
  if (hasReplay) {
    const section = ownProp(raw, 'replay', errMsg);
    assertExactEnumerableRecord(section, DIAG_REPLAY_KEYS, EMPTY_KEYS);
    snapped.replay = {
      cacheRoot: assertDiagnosticsDigest(ownProp(section, 'cacheRoot', errMsg)),
      entryCount: assertDiagnosticsCount(
        ownProp(section, 'entryCount', errMsg)
      ),
      maxEntries: assertDiagnosticsCount(
        ownProp(section, 'maxEntries', errMsg)
      ),
    };
  }
  return snapped;
}

function snapshotDiagnosticsImage(
  raw: unknown
): KnowledgeRuntimeDiagnosticsV1['image'] {
  const errMsg = 'Malformed V5 runtime diagnostics.';
  assertExactEnumerableRecord(raw, DIAG_IMAGE_KEYS, EMPTY_KEYS);
  const activeSuperblock = ownProp(raw, 'activeSuperblock', errMsg);
  if (activeSuperblock !== 'A' && activeSuperblock !== 'B') {
    throw new Error(errMsg);
  }
  return {
    stateRoot: assertDiagnosticsDigest(ownProp(raw, 'stateRoot', errMsg)),
    commitDigest: assertDiagnosticsDigest(ownProp(raw, 'commitDigest', errMsg)),
    sequence: assertDiagnosticsCount(ownProp(raw, 'sequence', errMsg)),
    objectCount: assertDiagnosticsCount(ownProp(raw, 'objectCount', errMsg)),
    eventCount: assertDiagnosticsCount(ownProp(raw, 'eventCount', errMsg)),
    segmentCount: assertDiagnosticsCount(ownProp(raw, 'segmentCount', errMsg)),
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
  let ownKeys: Array<string | symbol>;
  try {
    ownKeys = Reflect.ownKeys(value);
  } catch {
    throw new Error('Malformed V5 runtime diagnostics.');
  }
  for (const key of ownKeys) {
    let isEnum = false;
    try {
      isEnum = Object.prototype.propertyIsEnumerable.call(value, key);
    } catch {
      throw new Error('Malformed V5 runtime diagnostics.');
    }
    if (
      typeof key !== 'string' ||
      !isEnum ||
      (!requiredKeys.has(key) && !optionalKeys.has(key))
    ) {
      throw new Error('Malformed V5 runtime diagnostics.');
    }
  }
  for (const key of requiredKeys) {
    let present = false;
    try {
      present = hasOwn(value, key);
    } catch {
      throw new Error('Malformed V5 runtime diagnostics.');
    }
    if (!present) throw new Error('Malformed V5 runtime diagnostics.');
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

function readDenseArrayLength(
  arr: unknown[],
  errorMessage: string,
  maxLength: number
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
    len > maxLength ||
    Object.is(len, -0)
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

function snapshotArtifactValue(
  value: unknown,
  seen = new Set<object>(),
  budget = { remaining: MAX_ARTIFACT_NODES }
): unknown {
  budget.remaining -= 1;
  if (budget.remaining < 0) {
    throw new Error('Malformed V5 runtime diagnostics input.');
  }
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
    if (safeIsArray(value)) {
      const length = readDenseArrayLength(
        value,
        'Malformed V5 runtime diagnostics input.',
        budget.remaining
      );
      const out: unknown[] = [];
      for (let i = 0; i < length; i += 1) {
        let item: unknown;
        try {
          if (!Object.is(value.length, length) || !hasOwn(value, i)) {
            throw new Error('Malformed V5 runtime diagnostics input.');
          }
          item = value[i];
          if (!Object.is(value.length, length)) {
            throw new Error('Malformed V5 runtime diagnostics input.');
          }
        } catch {
          throw new Error('Malformed V5 runtime diagnostics input.');
        }
        out.push(snapshotArtifactValue(item, seen, budget));
      }
      try {
        if (!Object.is(value.length, length)) {
          throw new Error('Malformed V5 runtime diagnostics input.');
        }
      } catch {
        throw new Error('Malformed V5 runtime diagnostics input.');
      }
      return out;
    }
    if (!isPlainRecord(value))
      throw new Error('Malformed V5 runtime diagnostics input.');
    let out: Record<string, unknown>;
    let keys: string[];
    try {
      out = Object.getPrototypeOf(value) === null ? Object.create(null) : {};
      keys = Object.keys(value);
    } catch {
      throw new Error('Malformed V5 runtime diagnostics input.');
    }
    for (const key of keys) {
      let propValue: unknown;
      try {
        propValue = value[key];
      } catch {
        throw new Error('Malformed V5 runtime diagnostics input.');
      }
      Object.defineProperty(out, key, {
        value: snapshotArtifactValue(propValue, seen, budget),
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
  if (safeIsArrayBufferView(input) || !isPlainRecord(input)) {
    throw new Error('Malformed V5 runtime diagnostics image.');
  }
  let hasRequiredImageFields = false;
  let hasActiveSuperblock = false;
  try {
    hasRequiredImageFields =
      hasOwn(input, 'bytes') &&
      hasOwn(input, 'stateRoot') &&
      hasOwn(input, 'commitDigest') &&
      hasOwn(input, 'commit') &&
      hasOwn(input, 'objects') &&
      hasOwn(input, 'events') &&
      hasOwn(input, 'segments');
    hasActiveSuperblock = hasOwn(input, 'activeSuperblock');
  } catch {
    throw new Error('Malformed V5 runtime diagnostics image.');
  }
  if (!hasRequiredImageFields) {
    throw new Error('Malformed V5 runtime diagnostics image.');
  }
  const rawBytes = ownProp(
    input,
    'bytes',
    'Malformed V5 runtime diagnostics image.'
  );
  const stateRoot = ownProp(
    input,
    'stateRoot',
    'Malformed V5 runtime diagnostics image.'
  );
  const commitDigest = ownProp(
    input,
    'commitDigest',
    'Malformed V5 runtime diagnostics image.'
  );
  const rawCommit = ownProp(
    input,
    'commit',
    'Malformed V5 runtime diagnostics image.'
  );
  const objects = ownProp(
    input,
    'objects',
    'Malformed V5 runtime diagnostics image.'
  );
  const events = ownProp(
    input,
    'events',
    'Malformed V5 runtime diagnostics image.'
  );
  const segments = ownProp(
    input,
    'segments',
    'Malformed V5 runtime diagnostics image.'
  );
  const activeSuperblock = hasActiveSuperblock
    ? ownProp(
        input,
        'activeSuperblock',
        'Malformed V5 runtime diagnostics image.'
      )
    : undefined;
  let commitHasSequence = false;
  if (isPlainRecord(rawCommit)) {
    try {
      commitHasSequence = hasOwn(rawCommit, 'sequence');
    } catch {
      throw new Error('Malformed V5 runtime diagnostics image.');
    }
  }
  if (
    !isUint8ArrayLike(rawBytes) ||
    !isPlainRecord(rawCommit) ||
    !commitHasSequence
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
  let arraysMatch = false;
  try {
    arraysMatch =
      safeIsArray(objects) &&
      Object.is(objects.length, verified.objects.length) &&
      safeIsArray(events) &&
      Object.is(events.length, verified.events.length) &&
      safeIsArray(segments) &&
      Object.is(segments.length, verified.segments.length);
  } catch {
    throw new Error('Malformed V5 runtime diagnostics image.');
  }
  if (
    !Object.is(stateRoot, verified.stateRoot) ||
    !Object.is(commitDigest, verified.commitDigest) ||
    (hasActiveSuperblock &&
      activeSuperblock !== undefined &&
      !Object.is(activeSuperblock, verified.activeSuperblock)) ||
    !arraysMatch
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
      return Reflect.apply(AB_DETACHED, buffer, []) === true;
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

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function safeIsArrayBufferView(value: unknown): boolean {
  try {
    return ArrayBuffer.isView(value);
  } catch {
    return false;
  }
}

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (!TYPED_ARRAY_TAG) return false;
  try {
    if (!ArrayBuffer.isView(value)) return false;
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
    if (TYPED_ARRAY_COPY_WITHIN) {
      Reflect.apply(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    }
    const backing = TYPED_ARRAY_BUFFER
      ? TYPED_ARRAY_BUFFER.call(value)
      : value.buffer;
    if (isDetachedArrayBuffer(backing)) throw new Error(errorMessage);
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

type HostTypeCheck = (v: unknown) => boolean;
type BrandProbe = [Function | undefined, unknown[]];

const NOOP = (): void => {};
const WEAK_PROBE_KEY: object = {};
const OBJECT_TO_STRING = Object.prototype.toString;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_HAS_CACHE = WeakSet.prototype.has;
const WEAK_SET_ADD_CACHE = WeakSet.prototype.add;
const CLEARED_PLAIN_OBJECTS = new WeakSet<object>();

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
  [
    typeof DOMException === 'function'
      ? getterOf(DOMException.prototype, 'name')
      : undefined,
    [],
  ],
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
  [Date.prototype.valueOf, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [WEAK_PROBE_KEY]],
  [WeakSet.prototype.has, [WEAK_PROBE_KEY]],
  [getterOf(RegExp.prototype, 'source'), []],
  [PROMISE_THEN, [NOOP, NOOP]],
  [getterOf(ArrayBuffer.prototype, 'byteLength'), []],
  [
    typeof SharedArrayBuffer === 'function'
      ? getterOf(SharedArrayBuffer.prototype, 'byteLength')
      : undefined,
    [],
  ],
  [getterOf(DataView.prototype, 'byteLength'), []],
  [Boolean.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [String.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
];

function matchesProbeList(
  value: object,
  probes: readonly BrandProbe[]
): boolean {
  for (const [fn, args] of probes) {
    if (!fn) continue;
    try {
      Reflect.apply(fn, value, args);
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

function hasExoticBrand(value: object): boolean {
  const canCache = Boolean(HOST_IS_PROXY && !HOST_IS_PROXY(value));
  if (canCache && WEAK_SET_HAS_CACHE.call(CLEARED_PLAIN_OBJECTS, value)) {
    return false;
  }
  if (HOST_BRAND_CHECKS.length > 0) {
    for (const check of HOST_BRAND_CHECKS) {
      if (check(value)) {
        if (HOST_IS_PROMISE && HOST_IS_PROMISE(value)) {
          try {
            Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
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
    WEAK_SET_ADD_CACHE.call(CLEARED_PLAIN_OBJECTS, value);
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Symbol.toStringTag in value) return false;
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function ownProp(
  record: Record<string, unknown>,
  key: string,
  errorMessage = 'Malformed V5 runtime diagnostics input.'
): unknown {
  try {
    return hasOwn(record, key) ? record[key] : undefined;
  } catch {
    throw new Error(errorMessage);
  }
}
