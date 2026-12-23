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

const MAX_CATEGORY_INPUT_LENGTH = 1024;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : null;

const VALID_CATEGORIES = Object.freeze(
  Object.assign(
    Object.create(null),
    Object.fromEntries(KNOWLEDGE_CATEGORIES.map((category) => [category, true]))
  )
);

function isKnownCategory(value) {
  return typeof value === 'string' && HAS_OWN.call(VALID_CATEGORIES, value);
}

function isPlainOptionsObject(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (Array.isArray(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== null && proto !== Object.prototype) return false;
  if (proto === null) {
    try {
      if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    } catch {
      return false;
    }
  } else {
    try {
      if (
        HAS_OWN.call(value, Symbol.toStringTag) ||
        HAS_OWN.call(proto, Symbol.toStringTag)
      ) {
        return false;
      }
    } catch {
      return false;
    }
  }
  try {
    return OBJ_TO_STRING.call(value) === '[object Object]';
  } catch {
    return false;
  }
}

function ownValue(record, key) {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

export function normalizeCategories(values, options = {}) {
  const opts = isPlainOptionsObject(options) ? options : {};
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
    min > KNOWLEDGE_CATEGORIES.length ||
    max < min
  ) {
    throw new RangeError(
      `Category bounds min and max must be integers with 0 <= min <= max and min <= ${KNOWLEDGE_CATEGORIES.length}.`
    );
  }
  if (values == null) return null;
  const invalidMessage = `--category must be one of ${KNOWLEDGE_CATEGORIES.join(', ')}.`;
  let isArrayValues;
  try {
    isArrayValues = Array.isArray(values);
  } catch {
    throw new Error(invalidMessage);
  }
  const seen = [];
  const seenMap = Object.create(null);
  if (isArrayValues) {
    const length = values.length;
    if (
      !Number.isSafeInteger(length) ||
      Object.is(length, -0) ||
      length < 0 ||
      length > MAX_CATEGORY_INPUT_LENGTH
    ) {
      throw new Error(invalidMessage);
    }
    for (let index = 0; index < length; index += 1) {
      if (!HAS_OWN.call(values, index)) {
        throw new Error(invalidMessage);
      }
      const value = values[index];
      if (!isKnownCategory(value)) {
        throw new Error(invalidMessage);
      }
      if (!HAS_OWN.call(seenMap, value)) {
        seenMap[value] = true;
        seen.push(value);
      }
    }
    if (values.length !== length) {
      throw new Error(invalidMessage);
    }
  } else {
    if (!isKnownCategory(values)) {
      throw new Error(invalidMessage);
    }
    seen.push(values);
  }
  if (seen.length < min || seen.length > max) {
    throw new Error(`Choose ${min} to ${max} categories.`);
  }
  return seen;
}
