export const KNOWLEDGE_CATEGORIES = [
  'coding',
  'math',
  'science',
  'news',
  'business',
  'security',
  'writing',
  'general',
];

const IDS = new Set(KNOWLEDGE_CATEGORIES);

export function normalizeCategories(values, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const min =
    Object.hasOwn(opts, 'min') && opts.min !== undefined ? opts.min : 1;
  const max =
    Object.hasOwn(opts, 'max') && opts.max !== undefined
      ? opts.max
      : KNOWLEDGE_CATEGORIES.length;
  if (
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(max) ||
    min < 0 ||
    max < min
  ) {
    throw new RangeError('Category bounds min and max must be integers with 0 <= min <= max.');
  }
  if (values == null) return null;
  const list = Array.isArray(values) ? values : [values];
  const seen = [];
  for (const value of list) {
    if (typeof value !== 'string' || !IDS.has(value)) {
      throw new Error(`--category must be one of ${KNOWLEDGE_CATEGORIES.join(', ')}.`);
    }
    if (!seen.includes(value)) seen.push(value);
  }
  if (seen.length < min || seen.length > max) {
    throw new Error(`Choose ${min} to ${max} categories.`);
  }
  return seen;
}
