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

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownValue(value: Record<string, unknown>, key: string): unknown {
  return own(value, key) ? value[key] : undefined;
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

const MAX_TASK_SNAPSHOT_DEPTH = 32;

function snapshotDenseArray(
  value: unknown,
  nonArrayError: string,
  sparseError: string
): unknown[] {
  if (!Array.isArray(value)) throw new Error(nonArrayError);
  if (own(value, '__proto__')) {
    throw new Error(
      'Reflex benchmark tasks must not contain an own __proto__ property.'
    );
  }
  const length = value.length;
  const out: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    if (!own(value, i)) throw new Error(sparseError);
    out.push(value[i]);
  }
  if (value.length !== length) throw new Error(sparseError);
  if (own(value, '__proto__')) {
    throw new Error(
      'Reflex benchmark tasks must not contain an own __proto__ property.'
    );
  }
  return out;
}

function snapshotTaskValue(
  value: unknown,
  seen: Set<object>,
  sparseError: string,
  depth = 1
): unknown {
  if (value === undefined) {
    throw new Error('Reflex benchmark task values must not contain undefined.');
  }
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value !== 'object') {
    throw new Error('Reflex benchmark task values must be plain data.');
  }
  if (own(value, '__proto__')) {
    throw new Error(
      'Reflex benchmark tasks must not contain an own __proto__ property.'
    );
  }
  if (ArrayBuffer.isView(value)) {
    if (Object.prototype.toString.call(value) !== '[object Uint8Array]') {
      throw new Error('Reflex benchmark task values must be plain data.');
    }
    return new Uint8Array(
      new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    );
  }
  if (depth > MAX_TASK_SNAPSHOT_DEPTH) {
    throw new Error('Reflex benchmark task nesting exceeds the limit.');
  }
  if (seen.has(value)) {
    throw new Error(
      'Reflex benchmark task values must not contain circular references.'
    );
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const length = value.length;
      const out: unknown[] = [];
      for (let i = 0; i < length; i += 1) {
        if (!own(value, i)) throw new Error(sparseError);
        out.push(snapshotTaskValue(value[i], seen, sparseError, depth + 1));
      }
      if (value.length !== length) throw new Error(sparseError);
      if (own(value, '__proto__')) {
        throw new Error(
          'Reflex benchmark tasks must not contain an own __proto__ property.'
        );
      }
      return out;
    }
    if (depth > 1) {
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) {
        throw new Error('Reflex benchmark task values must be plain objects.');
      }
    }
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (key === '__proto__') {
        throw new Error(
          'Reflex benchmark tasks must not contain an own __proto__ property.'
        );
      }
      const propValue = snapshotTaskValue(
        (value as Record<string, unknown>)[key],
        seen,
        sparseError,
        depth + 1
      );
      Object.defineProperty(copy, key, {
        value: propValue,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    if (own(value, '__proto__')) {
      throw new Error(
        'Reflex benchmark tasks must not contain an own __proto__ property.'
      );
    }
    return copy;
  } finally {
    seen.delete(value);
  }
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
    if (!isRecord(raw))
      throw new Error(
        'Reflex benchmark tasks require IDs, families, and queries.'
      );
    if (!options.requireSplit && own(raw, 'split')) {
      throw new Error(
        'Reflex benchmark input tasks must not include a split field.'
      );
    }
    const copy = snapshotTaskValue(
      raw,
      new Set<object>(),
      options.sparseError,
      1
    ) as Record<string, unknown>;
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
    } else if (own(copy, 'split')) {
      throw new Error(
        'Reflex benchmark input tasks must not include a split field.'
      );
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
    ownValue(value, 'schema') !== 'knolo.reflex.benchmark-dataset/v1'
  )
    throw new Error('Invalid Reflex benchmark dataset envelope schema.');
  const kind = ownValue(value, 'kind');
  if (
    typeof kind !== 'string' ||
    !['production', 'public-seed', 'synthetic-test'].includes(kind)
  )
    throw new Error(
      'Benchmark dataset kind must be production, public-seed, or synthetic-test.'
    );
  const taskType = ownValue(value, 'taskType');
  if (
    taskType !== undefined &&
    (typeof taskType !== 'string' ||
      !['support-response', 'intent-classification'].includes(taskType))
  )
    throw new Error(
      'Benchmark dataset taskType must be support-response or intent-classification.'
    );
  const rawTasks = ownValue(value, 'tasks');
  if (!Array.isArray(rawTasks))
    throw new Error('Benchmark dataset envelope requires a tasks array.');
  if (kind === 'production') {
    const source = ownValue(value, 'source');
    if (!isRecord(source))
      throw new Error(
        'Production benchmark datasets require an object source with id, revision, and owner.'
      );
    for (const field of ['id', 'revision', 'owner']) {
      const fieldValue = ownValue(source, field);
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
    options === undefined ? undefined : ownValue(options, 'minimumTasks');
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

function snapshotAndValidateSplitPlan(
  value: unknown
): ReflexBenchmarkSplitPlanV1 {
  if (!isRecord(value)) throw new Error('Invalid Reflex benchmark split plan.');
  const schema = ownValue(value, 'schema');
  const rawTasks = ownValue(value, 'tasks');
  if (schema !== 'knolo.reflex.benchmark-splits/v1' || !Array.isArray(rawTasks))
    throw new Error('Invalid Reflex benchmark split plan.');
  const snappedTasks = snapshotTasks(rawTasks, {
    requireSplit: true,
    sparseError: 'Reflex benchmark tasks must not be sparse.',
  });
  const rawCounts = ownValue(value, 'counts');
  if (!isRecord(rawCounts))
    throw new Error('Invalid Reflex benchmark split counts.');
  const countKeys = Object.keys(rawCounts);
  const calibration = ownValue(rawCounts, 'calibration');
  const development = ownValue(rawCounts, 'development');
  const testCount = ownValue(rawCounts, 'test');
  if (
    !isNonNegativeSafeInt(calibration) ||
    !isNonNegativeSafeInt(development) ||
    !isNonNegativeSafeInt(testCount)
  )
    throw new Error('Invalid Reflex benchmark split counts.');
  const counts: Record<ReflexBenchmarkSplitV1, number> = {
    calibration,
    development,
    test: testCount,
  };
  if (
    counts.calibration + counts.development + counts.test !==
    snappedTasks.length
  )
    throw new Error('Reflex benchmark split counts do not match tasks.');
  const taskDigest = ownValue(value, 'taskDigest');
  const splitDigest = ownValue(value, 'splitDigest');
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
  if (
    countKeys.length !== SPLIT_NAMES.length ||
    SPLIT_NAMES.some((split) => counts[split] !== expected.counts[split])
  )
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
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function compareBytes(left: string, right: string): number {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  const length = Math.min(leftBytes.length, rightBytes.length);
  for (let index = 0; index < length; index++) {
    if (leftBytes[index] !== rightBytes[index])
      return leftBytes[index] - rightBytes[index];
  }
  return leftBytes.length - rightBytes.length;
}
