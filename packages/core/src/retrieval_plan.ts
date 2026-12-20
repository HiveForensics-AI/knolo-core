import { getTextEncoder } from './utils/utf8.js';
import { sha256Hex } from './utils/sha256.js';

export type RetrievalPlan = {
  version: 'retrieval-v4.0';
  analyzer?: { id: string; digest: string };
  normalize: string;
  scope: { namespace?: string[]; source?: string[]; requiredPhrases?: string[][] };
  generate: string[];
  constrain: string[];
  expand: { enabled: boolean; graph: boolean };
  rescore: string[];
  semantic: { enabled: boolean; grounded: boolean };
  diversify: string;
  /** Normalized result-affecting query settings included in planHash. */
  options: Record<string, unknown>;
  planHash: string;
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function canonicalizePlanValue(
  value: unknown,
  seen: Set<object>,
  omitKeys?: ReadonlySet<string>,
): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('Retrieval plan contains non-finite number.');
    }
    return Object.is(value, -0) ? 0 : value;
  }
  if (
    value === undefined ||
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint'
  ) {
    throw new TypeError(`Retrieval plan contains unsupported ${typeof value} value.`);
  }
  if (typeof value !== 'object') {
    throw new TypeError('Retrieval plan contains unsupported value.');
  }
  if (seen.has(value)) {
    throw new TypeError('Retrieval plan contains circular reference.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: unknown[] = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) {
          throw new TypeError('Retrieval plan contains sparse array.');
        }
        out[i] = canonicalizePlanValue(value[i], seen);
      }
      return out;
    }
    if (!isPlainRecord(value) || typeof (value as { toJSON?: unknown }).toJSON === 'function') {
      throw new TypeError('Retrieval plan contains non-plain object.');
    }
    const cloned: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      if (omitKeys?.has(key)) {
        continue;
      }
      const entry = value[key];
      if (entry !== undefined) {
        Object.defineProperty(cloned, key, {
          value: canonicalizePlanValue(entry, seen),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
    return cloned;
  } finally {
    seen.delete(value);
  }
}

function serializeCanonicalJson(value: unknown): string {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'number'
  ) {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(serializeCanonicalJson).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${serializeCanonicalJson(record[key])}`)
    .join(',')}}`;
}

const ROOT_OMIT_KEYS = new Set(['planHash']);

export function createRetrievalPlan(input: Omit<RetrievalPlan, 'planHash'>): RetrievalPlan {
  if (!isPlainRecord(input) || typeof (input as { toJSON?: unknown }).toJSON === 'function') {
    throw new TypeError('Retrieval plan input must be a plain object.');
  }
  const snapshot = canonicalizePlanValue(
    input,
    new Set<object>(),
    ROOT_OMIT_KEYS,
  ) as Omit<RetrievalPlan, 'planHash'>;
  const canonical = serializeCanonicalJson(snapshot);
  return { ...snapshot, planHash: `sha256-${sha256Hex(getTextEncoder().encode(canonical))}` };
}
