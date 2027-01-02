const PLAN_ERROR = /^Malformed V5 (query plan|text query)/;
const MAX_TERMS_SCAN = 1024;

const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};

/**
 * Runs the check of a V5 query plan that a caller wrote. When the check refuses
 * the plan, its error also says which field is wrong and what it must be. The
 * plan is read again for that, so all of it is guarded, and any other error is
 * passed on as it is.
 */
export function withPlanReason(plan: unknown, check: () => void): void {
  try {
    check();
  } catch (error) {
    let message: string | undefined;
    try {
      const text = error instanceof Error ? error.message : '';
      const reason = PLAN_ERROR.test(text) ? planProblem(plan) : undefined;
      if (reason !== undefined) message = `${text} ${reason}`;
    } catch {
      // The plan cannot be read again.
    }
    throw message === undefined ? error : new Error(message);
  }
}

/** What is wrong with a plan, in the order of the checks. */
function planProblem(plan: unknown): string | undefined {
  if (!isPlainRecord(plan)) return 'It must be an EQL string or a plan object.';
  const version = readOwn(plan, 'version');
  if (!version.ok) return undefined;
  if (version.value !== 1) return 'version must be the number 1.';
  const source = readOwn(plan, 'source');
  if (!source.ok) return undefined;
  if (source.value !== 'knowledge-image-v5')
    return 'source must be "knowledge-image-v5".';
  const kind = readOwn(plan, 'kind');
  if (!kind.ok) return undefined;
  if (kind.value !== null && typeof kind.value !== 'string')
    return 'kind must be a string, or null for every kind.';
  const filters = readOwn(plan, 'filters');
  if (!filters.ok) return undefined;
  if (!isArraySafe(filters.value))
    return 'filters must be an array, which can be empty.';
  const search = readOwn(plan, 'search');
  if (!search.ok) return undefined;
  if (search.value !== null && !isText(search.value))
    return 'search must be a non-empty string, or null.';
  const orderByField = readOwn(plan, 'orderBy');
  if (!orderByField.ok) return undefined;
  if (orderByField.value !== undefined) {
    const orderBy = orderByField.value;
    if (!isPlainRecord(orderBy))
      return 'orderBy must be an object with field and direction.';
    const field = readOwn(orderBy, 'field');
    if (!field.ok) return undefined;
    if (typeof field.value !== 'string')
      return 'orderBy must be an object with field and direction.';
    const direction = readOwn(orderBy, 'direction');
    if (!direction.ok) return undefined;
    if (direction.value !== 'asc' && direction.value !== 'desc')
      return 'orderBy.direction must be "asc" or "desc".';
  }
  const textQueryField = readOwn(plan, 'textQuery');
  if (!textQueryField.ok) return undefined;
  if (textQueryField.value === undefined) return undefined;
  const textQuery = textQueryField.value;
  if (!isPlainRecord(textQuery))
    return 'textQuery must be an object with mode, rank and terms.';
  const mode = readOwn(textQuery, 'mode');
  if (!mode.ok) return undefined;
  if (mode.value !== 'all' && mode.value !== 'any' && mode.value !== 'partial')
    return 'textQuery.mode must be "all", "any" or "partial".';
  const rank = readOwn(textQuery, 'rank');
  if (!rank.ok) return undefined;
  if (rank.value !== 'id' && rank.value !== 'relevance')
    return 'textQuery.rank must be "id" or "relevance".';
  const termsField = readOwn(textQuery, 'terms');
  if (!termsField.ok) return undefined;
  if (!isArraySafe(termsField.value))
    return 'textQuery.terms must be an array.';
  const terms = termsField.value;
  const lenRes = readArrayLength(terms);
  if (!lenRes.ok) return 'textQuery.terms must be an array.';
  const scanLimit =
    lenRes.length > MAX_TERMS_SCAN ? MAX_TERMS_SCAN : lenRes.length;
  for (let i = 0; i < scanLimit; i += 1) {
    const entry = readOwn(terms as unknown as Record<string, unknown>, i);
    if (!entry.ok) return undefined;
    if (!entry.present || !isPlainRecord(entry.value))
      return `textQuery.terms[${i}] must be an object with text and phrase.`;
    const termText = readOwn(entry.value, 'text');
    if (!termText.ok) return undefined;
    if (!isText(termText.value))
      return `textQuery.terms[${i}].text must be a non-empty string.`;
    const termPhrase = readOwn(entry.value, 'phrase');
    if (!termPhrase.ok) return undefined;
    if (typeof termPhrase.value !== 'boolean')
      return `textQuery.terms[${i}].phrase must be true or false.`;
  }
  return undefined;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasOwnSafe(
  target: object,
  key: PropertyKey
): { ok: true; has: boolean } | { ok: false } {
  try {
    return { ok: true, has: HAS_OWN.call(target, key) };
  } catch {
    return { ok: false };
  }
}

function readOwn(
  record: Record<string, unknown>,
  key: PropertyKey
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  const own = hasOwnSafe(record, key);
  if (!own.ok) return { ok: false };
  if (!own.has) return { ok: true, present: false, value: undefined };
  try {
    return { ok: true, present: true, value: record[key as string] };
  } catch {
    return { ok: false };
  }
}

function readArrayLength(
  value: unknown[]
): { ok: true; length: number } | { ok: false } {
  let len: unknown;
  try {
    len = value.length;
  } catch {
    return { ok: false };
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0
  ) {
    return { ok: false };
  }
  return { ok: true, length: len };
}

function hasExoticBrand(value: object): boolean {
  const tag = hasOwnSafe(value, Symbol.toStringTag);
  if (!tag.ok || tag.has) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {
      /* not Map */
    }
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {
      /* not Set */
    }
  }
  try {
    WEAK_MAP_HAS.call(value, SENTINEL_TARGET);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, SENTINEL_TARGET);
    return true;
  } catch {
    /* not WeakSet */
  }
  if (REGEXP_SOURCE) {
    try {
      REGEXP_SOURCE.call(value);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      DATA_VIEW_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  if (isArraySafe(value)) return false;
  let proto: unknown;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}
