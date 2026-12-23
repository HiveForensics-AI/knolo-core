import { createHash } from 'node:crypto';

const MAX_DEPTH = 128;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;

function isPlainObject(value) {
  try {
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    return true;
  } catch {
    return false;
  }
}

function canonicalizeInner(value, seen, depth) {
  if (depth > MAX_DEPTH) {
    throw new RangeError(`canonicalize nesting depth exceeded ${MAX_DEPTH}.`);
  }
  if (value === null || value === undefined) return 'null';
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'string') return JSON.stringify(value);
  if (kind === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('canonicalize rejects non-finite numbers.');
    }
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (kind !== 'object') {
    throw new TypeError(`canonicalize rejects unsupported type: ${kind}.`);
  }
  if (seen.has(value)) {
    throw new TypeError('canonicalize rejects circular references.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      const out = new Array(len);
      for (let i = 0; i < len; i += 1) {
        if (!REFLECT_APPLY(HAS_OWN, value, [i])) {
          throw new TypeError('canonicalize rejects sparse arrays.');
        }
        out[i] = canonicalizeInner(value[i], seen, depth + 1);
      }
      if (value.length !== len) {
        throw new TypeError('canonicalize detected array mutation.');
      }
      return `[${out.join(',')}]`;
    }
    if (!isPlainObject(value)) {
      throw new TypeError('canonicalize rejects non-plain or exotic built-in objects.');
    }
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalizeInner(value[key], seen, depth + 1)}`).join(',')}}`;
  } finally {
    seen.delete(value);
  }
}

function canonicalize(value) {
  return canonicalizeInner(value, new Set(), 0);
}

/** Research-only digest. This does not modify V5 state roots. */
export function semanticArtifactRoot(artifact) {
  const canonical = canonicalize(artifact);
  const root = `sha256-${createHash('sha256').update(canonical).digest('hex')}`;
  return { root, canonical };
}

export function sha256Text(text) {
  if (typeof text !== 'string') {
    throw new TypeError('sha256Text requires a string.');
  }
  return `sha256-${createHash('sha256').update(text).digest('hex')}`;
}
