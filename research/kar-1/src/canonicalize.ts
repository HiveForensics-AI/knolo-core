import { createHash } from 'node:crypto';
import { types } from 'node:util';

const MAX_CANONICAL_DEPTH = 128;
const MAX_CANONICAL_NODES = 100_000;

const TYPED_ARRAY_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'length'
)?.get;

interface CanonicalizeBudget {
  remaining: number;
}

function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function canonicalizeInner(
  value: unknown,
  seen: Set<object>,
  depth: number,
  state: CanonicalizeBudget
): string {
  if (state.remaining <= 0) {
    throw new TypeError(
      `Cannot canonicalize value exceeding max node budget of ${MAX_CANONICAL_NODES}`
    );
  }
  state.remaining -= 1;

  if (value === null || value === undefined) return 'null';
  const kind = typeof value;
  if (kind === 'boolean') return value ? 'true' : 'false';
  if (kind === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  }
  if (kind === 'string') return JSON.stringify(value);
  if (kind === 'function' || kind === 'symbol') return 'null';
  if (kind === 'bigint') {
    throw new TypeError('Cannot canonicalize BigInt value');
  }

  if (depth > MAX_CANONICAL_DEPTH) {
    throw new TypeError(
      `Cannot canonicalize value exceeding max depth of ${MAX_CANONICAL_DEPTH}`
    );
  }

  const obj = value as object;
  if (seen.has(obj)) {
    throw new TypeError('Cannot canonicalize circular structure');
  }

  let isArray: boolean;
  try {
    isArray = Array.isArray(obj);
  } catch {
    throw new TypeError('Cannot canonicalize revoked or inaccessible object');
  }

  seen.add(obj);
  try {
    if (isArray) {
      const arr = obj as unknown[];
      let len: number;
      try {
        len = arr.length;
      } catch {
        throw new TypeError(
          'Cannot canonicalize array with inaccessible length'
        );
      }
      if (typeof len !== 'number' || !Number.isSafeInteger(len) || len < 0) {
        throw new TypeError('Cannot canonicalize array with invalid length');
      }
      if (len > state.remaining) {
        throw new TypeError(
          `Cannot canonicalize value exceeding max node budget of ${MAX_CANONICAL_NODES}`
        );
      }
      const parts: string[] = [];
      for (let i = 0; i < len; i += 1) {
        let item: unknown;
        try {
          item = arr[i];
        } catch {
          throw new TypeError(
            `Cannot canonicalize inaccessible array element at index ${i}`
          );
        }
        parts.push(canonicalizeInner(item, seen, depth + 1, state));
      }
      return `[${parts.join(',')}]`;
    }

    if (types.isProxy(obj)) {
      throw new TypeError('Cannot canonicalize non-array Proxy object');
    }

    if (types.isStringObject(obj)) {
      let strLen: number;
      try {
        strLen = String.prototype.valueOf.call(obj).length;
      } catch {
        throw new TypeError('Cannot canonicalize inaccessible String object');
      }
      if (strLen > state.remaining) {
        throw new TypeError(
          `Cannot canonicalize value exceeding max node budget of ${MAX_CANONICAL_NODES}`
        );
      }
    }

    let isView = false;
    try {
      isView = ArrayBuffer.isView(obj);
    } catch {
      throw new TypeError('Cannot canonicalize revoked or inaccessible object');
    }
    if (isView && !types.isDataView(obj)) {
      let viewLen: number;
      try {
        if (typeof TYPED_ARRAY_LENGTH_GETTER !== 'function') {
          throw new TypeError('TypedArray length getter unavailable');
        }
        viewLen = TYPED_ARRAY_LENGTH_GETTER.call(obj) as number;
      } catch {
        throw new TypeError(
          'Cannot canonicalize inaccessible ArrayBuffer view'
        );
      }
      if (
        typeof viewLen !== 'number' ||
        !Number.isSafeInteger(viewLen) ||
        viewLen < 0 ||
        viewLen > state.remaining
      ) {
        throw new TypeError(
          `Cannot canonicalize value exceeding max node budget of ${MAX_CANONICAL_NODES}`
        );
      }
    }

    const record = obj as Record<string, unknown>;
    let keys: string[];
    try {
      keys = Object.keys(record);
    } catch {
      throw new TypeError('Cannot canonicalize revoked or inaccessible object');
    }
    if (keys.length > state.remaining) {
      throw new TypeError(
        `Cannot canonicalize value exceeding max node budget of ${MAX_CANONICAL_NODES}`
      );
    }
    keys.sort(compareCodeUnits);
    const parts: string[] = [];
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      let prop: unknown;
      try {
        prop = record[key];
      } catch {
        throw new TypeError(
          `Cannot canonicalize inaccessible property ${JSON.stringify(key)}`
        );
      }
      parts.push(
        `${JSON.stringify(key)}:${canonicalizeInner(prop, seen, depth + 1, state)}`
      );
    }
    return `{${parts.join(',')}}`;
  } finally {
    seen.delete(obj);
  }
}

/** Research JSON digest. Not a V5 domain encoding. */
export function canonicalize(value: unknown): string {
  return canonicalizeInner(value, new Set<object>(), 0, {
    remaining: MAX_CANONICAL_NODES,
  });
}

export function digest(value: unknown): string {
  return `sha256-${createHash('sha256').update(canonicalize(value)).digest('hex')}`;
}
