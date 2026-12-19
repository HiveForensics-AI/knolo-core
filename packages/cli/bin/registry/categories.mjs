export const KNOWLEDGE_CATEGORIES = Object.freeze([
  'coding',
  'math',
  'science',
  'news',
  'business',
  'security',
  'writing',
  'general',
]);

const IDS = new Set(KNOWLEDGE_CATEGORIES);
const hasOwn = Object.prototype.hasOwnProperty;
const reflectApply = Reflect.apply;

const BOUNDS_MESSAGE =
  'Category bounds min and max must be integers with 0 <= min <= max.';

function readOwnDescriptorValue(record, key) {
  const desc = Object.getOwnPropertyDescriptor(record, key);
  if (!desc) return { found: false, value: undefined };
  if (hasOwn.call(desc, 'value')) {
    return { found: true, value: desc.value };
  }
  if (hasOwn.call(desc, 'get') && typeof desc.get === 'function') {
    return { found: true, value: reflectApply(desc.get, record, []) };
  }
  return { found: true, value: undefined };
}

export function normalizeCategories(values, options = {}) {
  let opts = {};
  if (options && typeof options === 'object') {
    let optionsIsArray;
    try {
      optionsIsArray = Array.isArray(options);
    } catch {
      throw new RangeError(BOUNDS_MESSAGE);
    }
    if (!optionsIsArray) {
      opts = options;
    }
  }
  let rawMin;
  let rawMax;
  try {
    rawMin = readOwnDescriptorValue(opts, 'min').value;
    rawMax = readOwnDescriptorValue(opts, 'max').value;
  } catch {
    throw new RangeError(BOUNDS_MESSAGE);
  }
  const min = rawMin !== undefined ? rawMin : 1;
  const max = rawMax !== undefined ? rawMax : KNOWLEDGE_CATEGORIES.length;
  if (
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(max) ||
    Object.is(min, -0) ||
    Object.is(max, -0) ||
    min < 0 ||
    max < min
  ) {
    throw new RangeError(BOUNDS_MESSAGE);
  }
  if (values == null) return null;
  const invalidMessage = `--category must be one of ${KNOWLEDGE_CATEGORIES.join(', ')}.`;
  let valuesIsArray;
  try {
    valuesIsArray = Array.isArray(values);
  } catch {
    throw new Error(invalidMessage);
  }
  const seen = [];
  const seenSet = new Set();
  if (valuesIsArray) {
    let length;
    try {
      length = values.length;
    } catch {
      throw new Error(invalidMessage);
    }
    if (!Number.isSafeInteger(length) || length < 0 || Object.is(length, -0)) {
      throw new Error(invalidMessage);
    }
    for (let index = 0; index < length; index += 1) {
      let entry;
      try {
        entry = readOwnDescriptorValue(values, String(index));
      } catch {
        throw new Error(invalidMessage);
      }
      if (!entry.found) {
        throw new Error(invalidMessage);
      }
      const value = entry.value;
      if (typeof value !== 'string' || !IDS.has(value)) {
        throw new Error(invalidMessage);
      }
      if (!seenSet.has(value)) {
        seenSet.add(value);
        seen.push(value);
      }
    }
    let endLength;
    try {
      endLength = values.length;
    } catch {
      throw new Error(invalidMessage);
    }
    if (!Object.is(endLength, length)) {
      throw new Error(invalidMessage);
    }
  } else {
    if (typeof values !== 'string' || !IDS.has(values)) {
      throw new Error(invalidMessage);
    }
    seen.push(values);
  }
  if (seen.length < min || seen.length > max) {
    throw new Error(`Choose ${min} to ${max} categories.`);
  }
  return seen;
}
