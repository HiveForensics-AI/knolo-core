const IS_ARRAY = Array.isArray;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const MAX_ARRAY_LENGTH = 1_000_000;
const MAX_BOOTSTRAP_REPLICATES = 1_000_000;

function isArraySafe(value) {
  try {
    return IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasOwnSafe(obj, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, obj, [key]);
  } catch {
    return false;
  }
}

function normalizeZero(value) {
  return Object.is(value, -0) ? 0 : value;
}

function snapshotDenseArray(value, label) {
  if (!isArraySafe(value)) {
    throw new TypeError(`Expected array for ${label}.`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`Expected array for ${label}.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0 ||
    len > MAX_ARRAY_LENGTH
  ) {
    throw new RangeError(`Invalid array length for ${label}.`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    if (!hasOwnSafe(value, i)) {
      throw new TypeError(`Sparse array is not allowed for ${label}.`);
    }
    let item;
    try {
      item = value[i];
    } catch {
      throw new TypeError(`Failed to read element for ${label}.`);
    }
    out.push(item);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`Expected array for ${label}.`);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`Array mutated during ${label}.`);
  }
  return out;
}

/** Deterministic mulberry32 PRNG. Returns values in [0, 1). */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function percentile(sorted, p) {
  const items = snapshotDenseArray(sorted, 'percentile');
  if (
    typeof p !== 'number' ||
    !Number.isFinite(p) ||
    Object.is(p, -0) ||
    p < 0 ||
    p > 1
  ) {
    throw new RangeError('Percentile p must be a finite number in [0, 1].');
  }
  if (items.length === 0) return null;
  for (let i = 0; i < items.length; i += 1) {
    if (typeof items[i] !== 'number' || !Number.isFinite(items[i])) {
      throw new RangeError(
        'Percentile sorted array must contain finite numbers.'
      );
    }
  }
  const index = (items.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return normalizeZero(items[lower]);
  return normalizeZero(
    items[lower] * (upper - index) + items[upper] * (index - lower)
  );
}

export function summarize(values) {
  const snap = snapshotDenseArray(values, 'summarize');
  const nums = snap
    .filter(
      (value) =>
        value !== null &&
        value !== undefined &&
        typeof value === 'number' &&
        Number.isFinite(value)
    )
    .map(normalizeZero);
  if (nums.length === 0) {
    return { n: 0, mean: null, median: null, min: null, max: null };
  }
  const sorted = nums.slice().sort((a, b) => a - b);
  const mean = normalizeZero(
    nums.reduce((sum, value) => sum + value, 0) / nums.length
  );
  return {
    n: nums.length,
    mean,
    median: percentile(sorted, 0.5),
    min: normalizeZero(sorted[0]),
    max: normalizeZero(sorted[sorted.length - 1]),
  };
}

/** Percentile bootstrap mean interval. `rng` must be deterministic. */
export function bootstrapMean(values, rng, replicates = 1000) {
  const snap = snapshotDenseArray(values, 'bootstrapMean');
  if (typeof rng !== 'function') {
    throw new TypeError('Bootstrap rng must be a function.');
  }
  if (
    typeof replicates !== 'number' ||
    !Number.isSafeInteger(replicates) ||
    Object.is(replicates, -0) ||
    replicates < 1 ||
    replicates > MAX_BOOTSTRAP_REPLICATES
  ) {
    throw new RangeError(
      'Bootstrap replicates must be a positive integer within bounds.'
    );
  }
  const nums = snap
    .filter(
      (value) =>
        value !== null &&
        value !== undefined &&
        typeof value === 'number' &&
        Number.isFinite(value)
    )
    .map(normalizeZero);
  const base = summarize(nums);
  if (nums.length === 0) return { ...base, ci95: [null, null] };
  const means = new Array(replicates);
  for (let rep = 0; rep < replicates; rep += 1) {
    let sum = 0;
    for (let i = 0; i < nums.length; i += 1) {
      const draw = rng();
      if (
        typeof draw !== 'number' ||
        !Number.isFinite(draw) ||
        draw < 0 ||
        draw >= 1
      ) {
        throw new RangeError(
          'Bootstrap rng must return a finite number in [0, 1).'
        );
      }
      sum += nums[Math.floor(draw * nums.length)];
    }
    means[rep] = normalizeZero(sum / nums.length);
  }
  means.sort((a, b) => a - b);
  return {
    ...base,
    ci95: [percentile(means, 0.025), percentile(means, 0.975)],
  };
}

export function latencyQuantiles(samples) {
  const snap = snapshotDenseArray(samples, 'latencyQuantiles');
  const nums = snap
    .filter((value) => typeof value === 'number' && Number.isFinite(value))
    .map(normalizeZero)
    .sort((a, b) => a - b);
  return {
    n: nums.length,
    p50: percentile(nums, 0.5),
    p95: percentile(nums, 0.95),
    max: nums.length ? normalizeZero(nums[nums.length - 1]) : null,
  };
}

export function round(value, digits = 4) {
  if (
    typeof digits !== 'number' ||
    !Number.isInteger(digits) ||
    Object.is(digits, -0) ||
    digits < 0 ||
    digits > 100
  ) {
    throw new RangeError(
      'Rounding digits must be an integer between 0 and 100.'
    );
  }
  if (
    value === null ||
    value === undefined ||
    typeof value !== 'number' ||
    !Number.isFinite(value)
  ) {
    return null;
  }
  const factor = 10 ** digits;
  const scaled = value * factor;
  if (!Number.isFinite(scaled)) return normalizeZero(value);
  return normalizeZero(Math.round(scaled) / factor);
}
