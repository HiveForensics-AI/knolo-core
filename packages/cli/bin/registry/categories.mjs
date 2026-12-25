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

function ownValue(record, key) {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

export function normalizeCategories(values, options = {}) {
  const opts =
    options && typeof options === 'object' && !Array.isArray(options)
      ? options
      : {};
  const rawMin = ownValue(opts, 'min');
  const rawMax = ownValue(opts, 'max');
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
    throw new RangeError('Category bounds min and max must be integers with 0 <= min <= max.');
  }
  if (values == null) return null;
  const invalidMessage = `--category must be one of ${KNOWLEDGE_CATEGORIES.join(', ')}.`;
  const seen = [];
  if (Array.isArray(values)) {
    const length = values.length;
    for (let index = 0; index < length; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(values, index)) {
        throw new Error(invalidMessage);
      }
      const value = values[index];
      if (typeof value !== 'string' || !IDS.has(value)) {
        throw new Error(invalidMessage);
      }
      if (!seen.includes(value)) seen.push(value);
    }
    if (values.length !== length) {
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
