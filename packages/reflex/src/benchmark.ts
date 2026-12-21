import { canonicalCbor, digestDomain } from '@knolo/core';
import type { ReflexEvaluationTaskV1 } from './evaluation.js';

export type ReflexBenchmarkSplitV1 = 'calibration' | 'development' | 'test';

export type ReflexBenchmarkTaskV1 = ReflexEvaluationTaskV1 & {
  split: ReflexBenchmarkSplitV1;
};

export type ReflexBenchmarkSplitPlanV1 = {
  schema: 'knolo.reflex.benchmark-splits/v1';
  tasks: ReflexBenchmarkTaskV1[];
  counts: Record<ReflexBenchmarkSplitV1, number>;
  taskDigest: string;
  splitDigest: string;
};

export type ReflexBenchmarkDatasetValidationOptionsV1 = {
  minimumTasks?: number;
};

export type ReflexBenchmarkDatasetKindV1 =
  'production' | 'public-seed' | 'synthetic-test' | null;

export type ReflexBenchmarkTaskTypeV1 =
  'support-response' | 'intent-classification';

export type ReflexBenchmarkDatasetSourceV1 = {
  id: string;
  revision: string;
  owner: string;
  [key: string]: unknown;
};

export type ReflexBenchmarkDatasetEnvelopeV1 = {
  schema: 'knolo.reflex.benchmark-dataset/v1';
  kind: Exclude<ReflexBenchmarkDatasetKindV1, null>;
  taskType?: ReflexBenchmarkTaskTypeV1;
  source?: ReflexBenchmarkDatasetSourceV1 | string;
  tasks: ReflexEvaluationTaskV1[];
  [key: string]: unknown;
};

export type ReflexBenchmarkDatasetClassV1 =
  | 'production-candidate'
  | 'public-seed-only'
  | 'synthetic-test-only'
  | 'exploratory';

const MAX_CLONE_DEPTH = 64;
const TEXT_ENCODER = new TextEncoder();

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
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function ownValue(
  value: Record<string, unknown>,
  key: string,
  errorMessage = 'Invalid Reflex benchmark object.'
): unknown {
  try {
    return own(value, key) ? value[key] : undefined;
  } catch {
    throw new Error(errorMessage);
  }
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) return false;
  for (let i = 0; i < left.byteLength; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function isUint8ArrayCandidate(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) === 'Uint8Array') return true;
    } catch {
      // Not a real TypedArray.
    }
  }
  try {
    return value instanceof Uint8Array;
  } catch {
    return false;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object' || !TYPED_ARRAY_TAG) return null;
  let tag: unknown;
  try {
    tag = TYPED_ARRAY_TAG.call(value);
  } catch {
    return null;
  }
  if (tag !== 'Uint8Array') return null;
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (ARRAY_BUFFER_DETACHED.call(buffer) === true) return null;
      } catch {
        // SharedArrayBuffer does not have ArrayBuffer.prototype.detached.
      }
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number)
      : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number)
      : (value as Uint8Array).byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

// Upper bound on array lengths accepted from untrusted inputs (uint32 max).
const MAX_ARRAY_LENGTH = 0xffffffff;

function snapshotDenseArray(
  value: unknown,
  nonArrayError: string,
  sparseError: string
): unknown[] {
  if (!safeIsArray(value)) throw new Error(nonArrayError);
  let length: number;
  let lengthOk = false;
  try {
    const rawLength: unknown = value.length;
    lengthOk =
      typeof rawLength === 'number' &&
      Number.isInteger(rawLength) &&
      rawLength >= 0 &&
      rawLength <= MAX_ARRAY_LENGTH;
    length = lengthOk ? (rawLength as number) : 0;
  } catch {
    lengthOk = false;
    length = 0;
  }
  if (!lengthOk) throw new Error(nonArrayError);
  const out: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    let item: unknown;
    try {
      if (value.length !== length || !own(value, i)) {
        throw new Error(sparseError);
      }
      item = value[i];
      if (value.length !== length) {
        throw new Error(sparseError);
      }
    } catch (error) {
      if (error instanceof Error && error.message === sparseError) throw error;
      throw new Error(sparseError);
    }
    out.push(item);
  }
  try {
    if (value.length !== length) throw new Error(sparseError);
  } catch (error) {
    if (error instanceof Error && error.message === sparseError) throw error;
    throw new Error(sparseError);
  }
  return out;
}

function cloneBenchmarkValue(
  value: unknown,
  depth = 0,
  seen = new Set<object>()
): unknown {
  if (depth > MAX_CLONE_DEPTH) {
    throw new Error('Reflex benchmark task exceeds maximum nesting depth.');
  }
  if (
    value === undefined ||
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Reflex benchmark task values must be finite numbers.');
    }
    return value;
  }
  if (typeof value === 'bigint' || typeof value === 'symbol') {
    throw new Error(
      'Reflex benchmark task values must not contain bigint or symbol.'
    );
  }
  if (typeof value !== 'object') {
    throw new Error('Reflex benchmark task contains an unsupported value.');
  }
  if (isUint8ArrayCandidate(value)) {
    const bytes = copyNonDetachedUint8Array(value);
    if (!bytes) {
      throw new Error(
        'Reflex benchmark task contains an invalid or detached Uint8Array.'
      );
    }
    return bytes;
  }
  if (seen.has(value)) {
    throw new Error('Reflex benchmark task must not contain cycles.');
  }
  seen.add(value);
  try {
    if (safeIsArray(value)) {
      const elements = snapshotDenseArray(
        value,
        'Reflex benchmark task array is invalid.',
        'Reflex benchmark task nested arrays must not be sparse.'
      );
      return elements.map((item) => cloneBenchmarkValue(item, depth + 1, seen));
    }
    if (!isPlainObject(value)) {
      throw new Error('Reflex benchmark task objects must be plain records.');
    }
    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      throw new Error('Reflex benchmark task object could not be read.');
    }
    const copy: Record<string, unknown> = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (key === '__proto__') {
        throw new Error(
          'Reflex benchmark task objects must not contain an own __proto__ property.'
        );
      }
      let item: unknown;
      try {
        item = value[key];
      } catch {
        throw new Error('Reflex benchmark task object could not be read.');
      }
      Object.defineProperty(copy, key, {
        value: cloneBenchmarkValue(item, depth + 1, seen),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return copy;
  } finally {
    seen.delete(value);
  }
}

function cloneTaskRecord(
  raw: Record<string, unknown>
): Record<string, unknown> {
  return cloneBenchmarkValue(raw) as Record<string, unknown>;
}

function snapshotTasks(
  rawTasks: unknown,
  options: { requireSplit: false; sparseError: string }
): ReflexEvaluationTaskV1[];
function snapshotTasks(
  rawTasks: unknown,
  options: { requireSplit: true; sparseError: string }
): ReflexBenchmarkTaskV1[];
function snapshotTasks(
  rawTasks: unknown,
  options: { requireSplit: boolean; sparseError: string }
): Array<ReflexEvaluationTaskV1 | ReflexBenchmarkTaskV1> {
  const elements = snapshotDenseArray(
    rawTasks,
    'Reflex benchmark tasks require IDs, families, and queries.',
    options.sparseError
  );
  const seenIds = new Set<string>();
  const snapped: Array<ReflexEvaluationTaskV1 | ReflexBenchmarkTaskV1> = [];
  for (let i = 0; i < elements.length; i += 1) {
    const raw = elements[i];
    if (!isPlainObject(raw)) {
      throw new Error(
        'Reflex benchmark tasks require IDs, families, and queries.'
      );
    }
    const copy = cloneTaskRecord(raw);
    const id = ownValue(copy, 'id');
    const family = ownValue(copy, 'family');
    const query = ownValue(copy, 'query');
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      typeof family !== 'string' ||
      !family.trim() ||
      typeof query !== 'string' ||
      !query.trim()
    )
      throw new Error(
        'Reflex benchmark tasks require IDs, families, and queries.'
      );
    if (seenIds.has(id))
      throw new Error('Reflex benchmark task IDs must be unique.');
    seenIds.add(id);
    const expectedIntent = ownValue(copy, 'expectedIntent');
    if (
      expectedIntent !== undefined &&
      (typeof expectedIntent !== 'string' || !expectedIntent.trim())
    )
      throw new Error(
        'Benchmark expectedIntent values must be non-empty strings.'
      );
    if (options.requireSplit) {
      const split = ownValue(copy, 'split');
      if (
        typeof split !== 'string' ||
        !(SPLIT_NAMES as readonly string[]).includes(split)
      )
        throw new Error(`Invalid benchmark split: ${id}`);
    }
    snapped.push(copy as ReflexEvaluationTaskV1 | ReflexBenchmarkTaskV1);
  }
  return snapped;
}

/** Classify evidence without allowing unclassified data to become production evidence. */
export function classifyReflexBenchmarkDatasetV1(
  taskCount: number,
  datasetKind: ReflexBenchmarkDatasetKindV1,
  minimumTasks = 500
): ReflexBenchmarkDatasetClassV1 {
  if (!isNonNegativeSafeInt(taskCount))
    throw new Error('Benchmark taskCount must be a non-negative integer.');
  if (
    typeof minimumTasks !== 'number' ||
    !Number.isSafeInteger(minimumTasks) ||
    minimumTasks <= 0
  )
    throw new Error('Benchmark minimumTasks must be a positive integer.');
  if (datasetKind === 'production' && taskCount >= minimumTasks)
    return 'production-candidate';
  if (datasetKind === 'public-seed') return 'public-seed-only';
  if (datasetKind === 'synthetic-test') return 'synthetic-test-only';
  return 'exploratory';
}

/** Validate the versioned wrapper used for frozen benchmark datasets. */
export function validateReflexBenchmarkDatasetEnvelopeV1(
  value: unknown
): asserts value is ReflexBenchmarkDatasetEnvelopeV1 {
  if (
    !isRecord(value) ||
    ownValue(
      value,
      'schema',
      'Invalid Reflex benchmark dataset envelope schema.'
    ) !== 'knolo.reflex.benchmark-dataset/v1'
  )
    throw new Error('Invalid Reflex benchmark dataset envelope schema.');
  const kind = ownValue(
    value,
    'kind',
    'Benchmark dataset kind must be production, public-seed, or synthetic-test.'
  );
  if (
    typeof kind !== 'string' ||
    !['production', 'public-seed', 'synthetic-test'].includes(kind)
  )
    throw new Error(
      'Benchmark dataset kind must be production, public-seed, or synthetic-test.'
    );
  const taskType = ownValue(
    value,
    'taskType',
    'Benchmark dataset taskType must be support-response or intent-classification.'
  );
  if (
    taskType !== undefined &&
    (typeof taskType !== 'string' ||
      !['support-response', 'intent-classification'].includes(taskType))
  )
    throw new Error(
      'Benchmark dataset taskType must be support-response or intent-classification.'
    );
  const rawTasks = ownValue(
    value,
    'tasks',
    'Benchmark dataset envelope requires a tasks array.'
  );
  if (!safeIsArray(rawTasks))
    throw new Error('Benchmark dataset envelope requires a tasks array.');
  if (kind === 'production') {
    const source = ownValue(
      value,
      'source',
      'Production benchmark datasets require an object source with id, revision, and owner.'
    );
    if (!isRecord(source))
      throw new Error(
        'Production benchmark datasets require an object source with id, revision, and owner.'
      );
    for (const field of ['id', 'revision', 'owner']) {
      const fieldValue = ownValue(
        source,
        field,
        `Production benchmark dataset source requires a non-empty ${field}.`
      );
      if (typeof fieldValue !== 'string' || !fieldValue.trim())
        throw new Error(
          `Production benchmark dataset source requires a non-empty ${field}.`
        );
    }
  }
  const tasks = snapshotTasks(rawTasks, {
    requireSplit: false,
    sparseError: 'Benchmark dataset tasks must not be sparse.',
  });
  if (taskType === 'intent-classification') {
    for (const task of tasks) {
      const expectedIntent = ownValue(
        task as unknown as Record<string, unknown>,
        'expectedIntent'
      );
      if (typeof expectedIntent !== 'string' || !expectedIntent.trim())
        throw new Error(
          'Intent-classification datasets require expectedIntent on every task.'
        );
    }
  }
}

function assignFromSnappedTasks(
  tasks: ReflexEvaluationTaskV1[]
): ReflexBenchmarkSplitPlanV1 {
  const ranked = tasks
    .map((task) => ({
      task,
      rank: digestDomain(
        'reflex-benchmark-task-rank',
        canonicalCbor(task as never)
      ),
    }))
    .sort((left, right) => compareBytes(left.rank, right.rank));
  const calibrationCount = Math.ceil(tasks.length * 0.6);
  const developmentCount = Math.floor(tasks.length * 0.2);
  const assigned: ReflexBenchmarkTaskV1[] = ranked.map(({ task }, index) => ({
    ...task,
    split:
      index < calibrationCount
        ? ('calibration' as const)
        : index < calibrationCount + developmentCount
          ? ('development' as const)
          : ('test' as const),
  }));
  const ordered = assigned
    .slice()
    .sort((left, right) => compareBytes(left.id, right.id));
  const counts = {
    calibration: ordered.filter((task) => task.split === 'calibration').length,
    development: ordered.filter((task) => task.split === 'development').length,
    test: ordered.filter((task) => task.split === 'test').length,
  };
  const taskDigest = digestDomain(
    'reflex-benchmark-tasks',
    canonicalCbor(ordered as never)
  );
  const splitDigest = digestDomain(
    'reflex-benchmark-splits',
    canonicalCbor(ordered.map(({ id, split }) => ({ id, split })) as never)
  );
  return {
    schema: 'knolo.reflex.benchmark-splits/v1',
    tasks: ordered,
    counts,
    taskDigest,
    splitDigest,
  };
}

/** Assign frozen 60/20/20 calibration/development/test splits by task digest. */
export function assignReflexBenchmarkSplitsV1(
  tasks: ReflexEvaluationTaskV1[]
): ReflexBenchmarkSplitPlanV1 {
  const snapped = snapshotTasks(tasks, {
    requireSplit: false,
    sparseError: 'Reflex benchmark tasks must not be sparse.',
  });
  return assignFromSnappedTasks(snapped);
}

/** Enforce the minimum dataset size and split ratios required for production evidence. */
export function validateReflexBenchmarkDatasetV1(
  plan: ReflexBenchmarkSplitPlanV1,
  options: ReflexBenchmarkDatasetValidationOptionsV1 = {}
): void {
  const validated = snapshotAndValidateSplitPlan(plan);
  if (options !== undefined && !isRecord(options))
    throw new Error('Benchmark validation options must be an object.');
  const rawMinimum =
    options === undefined
      ? undefined
      : ownValue(
          options,
          'minimumTasks',
          'Benchmark minimumTasks must be a positive integer.'
        );
  const minimumTasks = rawMinimum === undefined ? 500 : rawMinimum;
  if (
    typeof minimumTasks !== 'number' ||
    !Number.isSafeInteger(minimumTasks) ||
    minimumTasks <= 0
  )
    throw new Error('Benchmark minimumTasks must be a positive integer.');
  const total = validated.tasks.length;
  if (total < minimumTasks)
    throw new Error(
      `Production benchmark requires at least ${minimumTasks} tasks; received ${total}.`
    );
  const ratios = {
    calibration: validated.counts.calibration / total,
    development: validated.counts.development / total,
    test: validated.counts.test / total,
  };
  if (
    ratios.calibration < 0.55 ||
    ratios.calibration > 0.65 ||
    ratios.development < 0.15 ||
    ratios.development > 0.25 ||
    ratios.test < 0.15 ||
    ratios.test > 0.25
  )
    throw new Error(
      'Production benchmark split ratios must be approximately 60/20/20.'
    );
}

function snapshotSplitCounts(
  rawCounts: unknown
): Record<ReflexBenchmarkSplitV1, number> {
  if (!isPlainObject(rawCounts)) {
    throw new Error('Invalid Reflex benchmark split counts.');
  }
  const snapped = Object.create(null) as Record<string, unknown>;
  let keys: string[];
  try {
    keys = Object.keys(rawCounts);
  } catch {
    throw new Error('Invalid Reflex benchmark split counts.');
  }
  if (keys.length !== SPLIT_NAMES.length) {
    throw new Error('Reflex benchmark split counts do not match task splits.');
  }
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (!(SPLIT_NAMES as readonly string[]).includes(key)) {
      throw new Error(
        'Reflex benchmark split counts do not match task splits.'
      );
    }
    try {
      snapped[key] = rawCounts[key];
    } catch {
      throw new Error('Invalid Reflex benchmark split counts.');
    }
  }
  const calibration = snapped['calibration'];
  const development = snapped['development'];
  const testCount = snapped['test'];
  if (
    !isNonNegativeSafeInt(calibration) ||
    !isNonNegativeSafeInt(development) ||
    !isNonNegativeSafeInt(testCount)
  ) {
    throw new Error('Invalid Reflex benchmark split counts.');
  }
  return {
    calibration,
    development,
    test: testCount,
  };
}

function snapshotAndValidateSplitPlan(
  value: unknown
): ReflexBenchmarkSplitPlanV1 {
  if (!isRecord(value)) throw new Error('Invalid Reflex benchmark split plan.');
  const schema = ownValue(
    value,
    'schema',
    'Invalid Reflex benchmark split plan.'
  );
  const rawTasks = ownValue(
    value,
    'tasks',
    'Invalid Reflex benchmark split plan.'
  );
  if (schema !== 'knolo.reflex.benchmark-splits/v1' || !safeIsArray(rawTasks))
    throw new Error('Invalid Reflex benchmark split plan.');
  const snappedTasks = snapshotTasks(rawTasks, {
    requireSplit: true,
    sparseError: 'Reflex benchmark tasks must not be sparse.',
  });
  const rawCounts = ownValue(
    value,
    'counts',
    'Invalid Reflex benchmark split counts.'
  );
  const counts = snapshotSplitCounts(rawCounts);
  if (
    counts.calibration > Number.MAX_SAFE_INTEGER - counts.development ||
    counts.calibration + counts.development >
      Number.MAX_SAFE_INTEGER - counts.test ||
    counts.calibration + counts.development + counts.test !==
      snappedTasks.length
  )
    throw new Error('Reflex benchmark split counts do not match tasks.');
  const taskDigest = ownValue(
    value,
    'taskDigest',
    'Invalid Reflex benchmark split digests.'
  );
  const splitDigest = ownValue(
    value,
    'splitDigest',
    'Invalid Reflex benchmark split digests.'
  );
  if (
    typeof taskDigest !== 'string' ||
    !/^sha256-[0-9a-f]{64}$/.test(taskDigest) ||
    typeof splitDigest !== 'string' ||
    !/^sha256-[0-9a-f]{64}$/.test(splitDigest)
  )
    throw new Error('Invalid Reflex benchmark split digests.');
  const unsplitTasks = snappedTasks.map((task) => {
    const { split: _split, ...rest } = task;
    return rest as ReflexEvaluationTaskV1;
  });
  const expected = assignFromSnappedTasks(unsplitTasks);
  if (
    expected.taskDigest !== taskDigest ||
    expected.splitDigest !== splitDigest ||
    !bytesEqual(
      canonicalCbor(snappedTasks as never),
      canonicalCbor(expected.tasks as never)
    )
  )
    throw new Error('Reflex benchmark split plan digest mismatch.');
  // Neither digest covers counts, so bind them to the verified task splits
  // before validateReflexBenchmarkDatasetV1 or a report reads them.
  if (SPLIT_NAMES.some((split) => counts[split] !== expected.counts[split]))
    throw new Error('Reflex benchmark split counts do not match task splits.');
  return {
    schema: 'knolo.reflex.benchmark-splits/v1',
    tasks: snappedTasks,
    counts,
    taskDigest,
    splitDigest,
  };
}

export function validateReflexBenchmarkSplitPlanV1(
  value: unknown
): asserts value is ReflexBenchmarkSplitPlanV1 {
  snapshotAndValidateSplitPlan(value);
}

const SPLIT_NAMES: ReflexBenchmarkSplitV1[] = [
  'calibration',
  'development',
  'test',
];

function isRecord(value: unknown): value is Record<string, any> {
  if (value === null || typeof value !== 'object') return false;
  if (safeIsArray(value)) return false;
  try {
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  if (safeIsArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function compareBytes(left: string, right: string): number {
  const leftBytes = TEXT_ENCODER.encode(left);
  const rightBytes = TEXT_ENCODER.encode(right);
  const length = Math.min(leftBytes.length, rightBytes.length);
  for (let index = 0; index < length; index++) {
    if (leftBytes[index] !== rightBytes[index])
      return leftBytes[index] - rightBytes[index];
  }
  return leftBytes.length - rightBytes.length;
}
