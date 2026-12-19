import { sha256Hex } from '../../utils/sha256.js';
import { getTextEncoder } from '../../utils/utf8.js';

/**
 * Research JSON canonical form.
 * Object keys sort by UTF-16 code units. Arrays keep their order.
 * Solidus is not escaped. U+2028 and U+2029 follow JSON.stringify.
 */
export function canonicalize(value: unknown): string {
  return canonicalizeValue(value, new Set());
}

function canonicalizeValue(value: unknown, seen: Set<object>): string {
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      throw new TypeError('Circular structure in KAR canonicalize.');
    }
    seen.add(value);
    try {
      const items: string[] = [];
      for (let i = 0; i < value.length; i += 1) {
        const element = Object.prototype.hasOwnProperty.call(value, i) ? value[i] : null;
        items.push(canonicalizeValue(element, seen));
      }
      return `[${items.join(',')}]`;
    } finally {
      seen.delete(value);
    }
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new TypeError('Unsupported non-JSON object in KAR canonicalize.');
    }
    if (seen.has(value)) {
      throw new TypeError('Circular structure in KAR canonicalize.');
    }
    seen.add(value);
    try {
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalizeValue(record[key], seen)}`).join(',')}}`;
    } finally {
      seen.delete(value);
    }
  }
  if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
    throw new TypeError(`Unsupported non-JSON value (${typeof value}) in KAR canonicalize.`);
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError('Unsupported non-finite number in KAR canonicalize.');
  }
  return JSON.stringify(value ?? null);
}

/** Frozen research digest. Not a V5 domain encoding. */
export function digest(value: unknown): string {
  return `sha256-${sha256Hex(getTextEncoder().encode(canonicalize(value)))}`;
}
