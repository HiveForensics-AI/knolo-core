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

const __KNOLO_ARRAY_IS_ARRAY = Array.isArray;
const __KNOLO_OBJ_GET_PROTO = Object.getPrototypeOf;
const __KNOLO_OBJ_TO_STRING = Object.prototype.toString;
const __KNOLO_HAS_OWN = Object.prototype.hasOwnProperty;
const __KNOLO_DATE_VALUE_OF = Date.prototype.valueOf;
const __KNOLO_MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const __KNOLO_SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const __KNOLO_REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const __KNOLO_AB_LEN_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const __KNOLO_DV_LEN_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const __KNOLO_TA_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const __KNOLO_SAB_LEN_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const __KNOLO_PROMISE_THEN = Promise.prototype.then;
const __KNOLO_WEAK_MAP_HAS = WeakMap.prototype.has;
const __KNOLO_WEAK_SET_HAS = WeakSet.prototype.has;
const __KNOLO_WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const __KNOLO_FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const __KNOLO_BOOL_VAL = Boolean.prototype.valueOf;
const __KNOLO_NUM_VAL = Number.prototype.valueOf;
const __KNOLO_STR_VAL = String.prototype.valueOf;
const __KNOLO_BIGINT_VAL = BigInt.prototype.valueOf;
const __KNOLO_SYM_VAL = Symbol.prototype.valueOf;
const __KNOLO_ERR_IS_ERR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const __KNOLO_NOOP = () => {};

function __knoloHasExoticBrand(value) {
  if (__KNOLO_ERR_IS_ERR !== undefined) {
    try {
      if (__KNOLO_ERR_IS_ERR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    __KNOLO_DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (__KNOLO_REGEXP_SOURCE_GET !== undefined) {
    try {
      __KNOLO_REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_MAP_SIZE_GET !== undefined) {
    try {
      __KNOLO_MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SET_SIZE_GET !== undefined) {
    try {
      __KNOLO_SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_AB_LEN_GET !== undefined) {
    try {
      __KNOLO_AB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SAB_LEN_GET !== undefined) {
    try {
      __KNOLO_SAB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_DV_LEN_GET !== undefined) {
    try {
      __KNOLO_DV_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_TA_TAG_GET !== undefined) {
    try {
      if (__KNOLO_TA_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    __KNOLO_PROMISE_THEN.call(value, __KNOLO_NOOP, __KNOLO_NOOP);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (__KNOLO_WEAK_REF_DEREF !== undefined) {
    try {
      __KNOLO_WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_FINAL_REG_UNREG !== undefined) {
    try {
      __KNOLO_FINAL_REG_UNREG.call(value, value);
      return true;
    } catch {}
  }
  try {
    __KNOLO_BOOL_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_NUM_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_STR_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_BIGINT_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_SYM_VAL.call(value);
    return true;
  } catch {}
  try {
    if (__KNOLO_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (__KNOLO_OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainOptionsObject(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (__KNOLO_ARRAY_IS_ARRAY(value)) return false;
    proto = __KNOLO_OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !__knoloHasExoticBrand(value);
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
