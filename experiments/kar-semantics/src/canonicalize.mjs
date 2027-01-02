import { createHash } from 'node:crypto';

function canonicalize(value, seen = new Set()) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('Canonical value must not contain NaN or Infinity.');
    }
    return JSON.stringify(Object.is(value, -0) ? 0 : value);
  }
  if (typeof value !== 'object') {
    throw new TypeError(`Unsupported canonical value type: ${typeof value}`);
  }
  if (seen.has(value)) {
    throw new TypeError('Canonical value must not contain circular references.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const items = [];
      for (let i = 0; i < value.length; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) {
          throw new TypeError('Canonical array must not be sparse.');
        }
        items.push(canonicalize(value[i], seen));
      }
      return `[${items.join(',')}]`;
    }
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(value[key], seen)}`).join(',')}}`;
  } finally {
    seen.delete(value);
  }
}

/** Research-only digest. This does not modify V5 state roots. */
export function semanticArtifactRoot(artifact) {
  const canonical = canonicalize(artifact);
  const root = `sha256-${createHash('sha256').update(canonical).digest('hex')}`;
  return { root, canonical };
}

export function sha256Text(text) {
  if (typeof text !== 'string') {
    throw new TypeError('sha256Text input must be a string.');
  }
  return `sha256-${createHash('sha256').update(text).digest('hex')}`;
}
