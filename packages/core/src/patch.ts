/*
 * patch.ts
 *
 * Produces a compact, deterministic “context patch” from ranked hits.
 */

import { passageStart } from './passage.js';
import type { Hit } from './query.js';

export type ContextPatch = {
  background: string[];
  snippets: Array<{ text: string; source?: string }>;
  definitions: Array<{ term: string; def: string; evidence?: number[] }>;
  facts: Array<{ s: string; p: string; o: string; evidence?: number[] }>;
};

const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get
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
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};

function hasOwn(obj: object, key: PropertyKey): boolean {
  return HAS_OWN.call(obj, key);
}

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (hasOwn(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (
    proto !== null &&
    proto !== Object.prototype &&
    Symbol.toStringTag in value
  ) {
    return false;
  }
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (hasOwn(value, Symbol.toStringTag)) return true;
  if (hasErrorBrand(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

export function makeContextPatch(
  hits: Hit[],
  opts: { budget?: 'mini' | 'small' | 'full'; query?: string } = {}
): ContextPatch {
  if (!Array.isArray(hits)) {
    throw new TypeError('Context patch hits must be an array.');
  }
  if (!isPlainObject(opts)) {
    throw new TypeError('Context patch options must be a plain object.');
  }
  const rawBudget = hasOwn(opts, 'budget') ? opts.budget : undefined;
  const budget = rawBudget === undefined ? 'small' : rawBudget;
  const question = hasOwn(opts, 'query') ? opts.query : undefined;
  if (question !== undefined && typeof question !== 'string') {
    throw new TypeError('Context patch query must be a string when provided.');
  }
  const limits = {
    mini: { snippets: 3, chars: 240 },
    small: { snippets: 6, chars: 420 },
    full: { snippets: 10, chars: 900 },
  } as const;
  if (
    typeof budget !== 'string' ||
    !Object.prototype.hasOwnProperty.call(limits, budget)
  ) {
    const label =
      typeof budget === 'string'
        ? budget
        : budget === null
          ? 'null'
          : typeof budget;
    throw new Error(`Unknown context patch budget: ${label}.`);
  }
  const limit = limits[budget as keyof typeof limits];
  const hitLength = hits.length;
  if (
    typeof hitLength !== 'number' ||
    !Number.isSafeInteger(hitLength) ||
    hitLength < 0 ||
    Object.is(hitLength, -0)
  ) {
    throw new TypeError('Context patch hits array has invalid length.');
  }
  const count = Math.min(hitLength, limit.snippets);
  const snippets: Array<{ text: string; source?: string }> = [];
  const passages: string[] = [];
  for (let i = 0; i < count; i++) {
    if (hits.length !== hitLength) {
      throw new TypeError('Context patch hits array mutated during traversal.');
    }
    if (!hasOwn(hits, String(i))) {
      throw new TypeError('Context patch hits must not contain sparse holes.');
    }
    const h = hits[i];
    if (hits.length !== hitLength) {
      throw new TypeError('Context patch hits array mutated during traversal.');
    }
    const text = isPlainObject(h) && hasOwn(h, 'text') ? h.text : undefined;
    if (hits.length !== hitLength) {
      throw new TypeError('Context patch hits array mutated during traversal.');
    }
    if (typeof text !== 'string') {
      throw new TypeError('Each context patch hit must be a plain object with own string text.');
    }
    const source = hasOwn(h, 'source') ? h.source : undefined;
    if (hits.length !== hitLength) {
      throw new TypeError('Context patch hits array mutated during traversal.');
    }
    if (source !== undefined && typeof source !== 'string') {
      throw new TypeError('Context patch hit source must be a string when provided.');
    }
    const start = question ? passageStart(text, question, limit.chars) : 0;
    const passage = truncate(text.slice(start), limit.chars);
    passages.push(passage);
    snippets.push({ text: start > 0 ? '…' + passage : passage, source });
  }
  if (hits.length !== hitLength) {
    throw new TypeError('Context patch hits array mutated during traversal.');
  }
  // Build background summary from first two snippets by extracting first sentence
  const background = passages.slice(0, 2).map(firstSentence);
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
  const splitsPair = before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  return text.slice(0, splitsPair ? end - 1 : end);
}
