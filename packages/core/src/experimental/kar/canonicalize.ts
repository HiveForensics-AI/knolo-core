import { sha256Hex } from '../../utils/sha256.js';
import { getTextEncoder } from '../../utils/utf8.js';

const MAX_DEPTH = 64;
const MAX_NODES = 250_000;
const HAS_OWN = Object.prototype.hasOwnProperty;

type TraversalBudget = { remaining: number };

function hasOwnSafe(record: object, key: PropertyKey): boolean {
  try {
    return HAS_OWN.call(record, key);
  } catch {
    throw new TypeError('Failed to inspect object in KAR canonicalize.');
  }
}

/**
 * Research JSON canonical form.
 * Object keys sort by UTF-16 code units. Arrays keep their order.
 * Solidus is not escaped. U+2028 and U+2029 follow JSON.stringify.
 */
export function canonicalize(value: unknown): string {
  return canonicalizeValue(value, new Set(), 0, { remaining: MAX_NODES });
}

function canonicalizeValue(
  value: unknown,
  seen: Set<object>,
  depth: number,
  budget: TraversalBudget
): string {
  budget.remaining -= 1;
  if (budget.remaining < 0) {
    throw new TypeError('Maximum node count exceeded in KAR canonicalize.');
  }
  if (depth > MAX_DEPTH) {
    throw new TypeError('Maximum nesting depth exceeded in KAR canonicalize.');
  }
  if (
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint'
  ) {
    throw new TypeError(
      `Unsupported non-JSON value (${typeof value}) in KAR canonicalize.`
    );
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError('Unsupported non-finite number in KAR canonicalize.');
  }
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value ?? null);
  }

  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new TypeError('Failed to inspect value in KAR canonicalize.');
  }

  if (isArr) {
    if (seen.has(value)) {
      throw new TypeError('Circular structure in KAR canonicalize.');
    }
    const arr = value as unknown[];
    let len: unknown;
    try {
      len = arr.length;
    } catch {
      throw new TypeError('Failed to read array length in KAR canonicalize.');
    }
    if (
      typeof len !== 'number' ||
      !Number.isInteger(len) ||
      len < 0 ||
      Object.is(len, -0) ||
      len > MAX_NODES
    ) {
      throw new TypeError('Invalid array length in KAR canonicalize.');
    }
    if (len > budget.remaining) {
      throw new TypeError('Maximum node count exceeded in KAR canonicalize.');
    }
    seen.add(value);
    try {
      const items: string[] = [];
      for (let i = 0; i < len; i += 1) {
        let element: unknown = null;
        if (hasOwnSafe(arr, i)) {
          try {
            element = arr[i];
          } catch {
            throw new TypeError(
              'Failed to read array element in KAR canonicalize.'
            );
          }
        }
        items.push(canonicalizeValue(element, seen, depth + 1, budget));
      }
      let afterLen: unknown;
      try {
        afterLen = arr.length;
      } catch {
        throw new TypeError('Array length mutated during KAR canonicalize.');
      }
      if (afterLen !== len) {
        throw new TypeError('Array length mutated during KAR canonicalize.');
      }
      return `[${items.join(',')}]`;
    } finally {
      seen.delete(value);
    }
  }

  let proto: unknown;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    throw new TypeError('Failed to inspect prototype in KAR canonicalize.');
  }
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError('Unsupported non-JSON object in KAR canonicalize.');
  }
  if (seen.has(value)) {
    throw new TypeError('Circular structure in KAR canonicalize.');
  }
  seen.add(value);
  try {
    const record = value as Record<string, unknown>;
    let rawKeys: unknown[];
    try {
      rawKeys = Object.keys(record);
    } catch {
      throw new TypeError('Failed to enumerate keys in KAR canonicalize.');
    }
    if (rawKeys.length > budget.remaining) {
      throw new TypeError('Maximum node count exceeded in KAR canonicalize.');
    }
    const keys: string[] = [];
    const seenKeys = new Set<string>();
    const snapshot = Object.create(null) as Record<string, unknown>;
    for (let i = 0; i < rawKeys.length; i += 1) {
      const key = rawKeys[i];
      if (typeof key !== 'string' || key === '__proto__') {
        throw new TypeError('Unsupported property key in KAR canonicalize.');
      }
      if (seenKeys.has(key)) {
        throw new TypeError('Duplicate property key in KAR canonicalize.');
      }
      seenKeys.add(key);
      if (!hasOwnSafe(record, key)) {
        throw new TypeError('Property disappeared during KAR canonicalize.');
      }
      let propVal: unknown;
      try {
        propVal = record[key];
      } catch {
        throw new TypeError('Failed to read property in KAR canonicalize.');
      }
      snapshot[key] = propVal;
      keys.push(key);
    }
    keys.sort();
    const parts: string[] = [];
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      parts.push(
        `${JSON.stringify(key)}:${canonicalizeValue(snapshot[key], seen, depth + 1, budget)}`
      );
    }
    return `{${parts.join(',')}}`;
  } finally {
    seen.delete(value);
  }
}

/** Frozen research digest. Not a V5 domain encoding. */
export function digest(value: unknown): string {
  return `sha256-${sha256Hex(getTextEncoder().encode(canonicalize(value)))}`;
}
