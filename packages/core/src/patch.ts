/*
 * patch.ts
 *
 * Produces a compact, deterministic “context patch” from ranked hits.
 */

import type { Hit } from './query.js';

export type ContextPatch = {
  background: string[];
  snippets: Array<{ text: string; source?: string }>;
  definitions: Array<{ term: string; def: string; evidence?: number[] }>;
  facts: Array<{ s: string; p: string; o: string; evidence?: number[] }>;
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const BUDGET_LIMITS = Object.freeze({
  mini: Object.freeze({ snippets: 3, chars: 240 }),
  small: Object.freeze({ snippets: 6, chars: 420 }),
  full: Object.freeze({ snippets: 10, chars: 900 }),
});

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function hasOwn(obj: object, key: string): boolean {
  return REFLECT_APPLY(HAS_OWN, obj, [key]);
}

export function makeContextPatch(
  hits: Hit[],
  opts: { budget?: 'mini' | 'small' | 'full' } = {}
): ContextPatch {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(hits);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new TypeError('Context patch hits must be an array.');
  }
  const hitsLen = hits.length;
  if (
    typeof hitsLen !== 'number' ||
    !Number.isSafeInteger(hitsLen) ||
    hitsLen < 0 ||
    Object.is(hitsLen, -0)
  ) {
    throw new RangeError(
      'Context patch hits length must be a non-negative safe integer.'
    );
  }
  if (!isPlainObject(opts)) {
    throw new TypeError('Context patch options must be a plain object.');
  }
  const rawBudget = hasOwn(opts, 'budget') ? opts.budget : undefined;
  const budget = rawBudget === undefined ? 'small' : rawBudget;
  if (typeof budget !== 'string' || !hasOwn(BUDGET_LIMITS, budget)) {
    const label =
      typeof budget === 'string'
        ? budget
        : budget === null
          ? 'null'
          : typeof budget;
    throw new Error(`Unknown context patch budget: ${label}.`);
  }
  const limit = BUDGET_LIMITS[budget as keyof typeof BUDGET_LIMITS];
  const count = Math.min(hitsLen, limit.snippets);
  const snippets: Array<{ text: string; source?: string }> = [];
  for (let i = 0; i < count; i++) {
    if (hits.length !== hitsLen) {
      throw new TypeError(
        'Context patch hits array mutated during processing.'
      );
    }
    if (!hasOwn(hits, String(i))) {
      throw new TypeError('Context patch hits must not contain sparse holes.');
    }
    const h = hits[i];
    if (hits.length !== hitsLen) {
      throw new TypeError(
        'Context patch hits array mutated during processing.'
      );
    }
    if (!isPlainObject(h)) {
      throw new TypeError(
        'Each context patch hit must be a plain object with own string text.'
      );
    }
    const text = hasOwn(h, 'text') ? h.text : undefined;
    if (hits.length !== hitsLen) {
      throw new TypeError(
        'Context patch hits array mutated during processing.'
      );
    }
    if (typeof text !== 'string') {
      throw new TypeError(
        'Each context patch hit must be a plain object with own string text.'
      );
    }
    const source = hasOwn(h, 'source') ? h.source : undefined;
    if (hits.length !== hitsLen) {
      throw new TypeError(
        'Context patch hits array mutated during processing.'
      );
    }
    if (source !== undefined && typeof source !== 'string') {
      throw new TypeError(
        'Context patch hit source must be a string when provided.'
      );
    }
    snippets.push({
      text: truncate(text, limit.chars),
      source,
    });
  }
  // Build background summary from first two snippets by extracting first sentence
  const background = snippets.slice(0, 2).map((s) => firstSentence(s.text));
  return {
    background,
    snippets,
    definitions: [],
    facts: [],
  };
}

function firstSentence(text: string): string {
  const m = text.match(/^(.{10,200}?[.!?])\s/);
  if (m) return m[1];
  return prefix(text, 160);
}

function truncate(text: string, maxChars: number): string {
  return text.length > maxChars ? prefix(text, maxChars) + '…' : text;
}

// Keep the UTF-16 budget, backing up only if the cut splits a surrogate pair.
function prefix(text: string, end: number): string {
  if (text.length <= end) return text;
  const before = text.charCodeAt(end - 1);
  const after = text.charCodeAt(end);
  const splitsPair =
    before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  return text.slice(0, splitsPair ? end - 1 : end);
}
