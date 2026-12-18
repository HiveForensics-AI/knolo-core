import { CortexError } from './errors.js';

function invalid(message: string, path: string): CortexError {
  return new CortexError('CORTEX_TRACE_INVALID', message, path);
}

/**
 * Copy untrusted JSON-like input once into fresh plain data.
 *
 * - Every own enumerable property and every array element is read exactly once,
 *   through its descriptor, so accessors are invoked at most once and the
 *   value observed here is the value every later check and digest sees.
 * - Only plain objects (prototype Object.prototype or null) and dense arrays
 *   are accepted; inherited properties are never read.
 * - undefined values, sparse arrays, cycles, symbol keys, and non-JSON values
 *   are rejected with CORTEX_TRACE_INVALID.
 * - Copies use defineProperty, so an own __proto__ key stays an own data
 *   property instead of changing the copy's prototype.
 */
export function snapshotCortexJson(value: unknown, path: string): unknown {
  return snapshotValue(value, path, new Set<object>());
}

function snapshotValue(
  value: unknown,
  path: string,
  seen: Set<object>
): unknown {
  if (value === null) return null;
  if (value === undefined) {
    throw invalid(
      'undefined is not a JSON value; use null or omit the field.',
      path
    );
  }
  const type = typeof value;
  if (type === 'string' || type === 'boolean') return value;
  if (type === 'number') {
    if (!Number.isFinite(value as number)) {
      throw invalid('Non-finite numbers are not JSON values.', path);
    }
    return value;
  }
  if (type !== 'object') {
    throw invalid('Unsupported non-JSON value (' + type + ').', path);
  }
  const object = value as object;
  if (seen.has(object)) {
    throw invalid('Circular structures are not JSON values.', path);
  }
  seen.add(object);
  try {
    if (Array.isArray(object)) {
      return snapshotArray(object, path, seen);
    }
    return snapshotRecord(object, path, seen);
  } finally {
    seen.delete(object);
  }
}

function ownDataValue(
  target: object,
  key: PropertyKey,
  path: string
): { present: boolean; value: unknown } {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  if (!descriptor) return { present: false, value: undefined };
  if (descriptor.get || descriptor.set) {
    return {
      present: true,
      value: descriptor.get ? descriptor.get.call(target) : undefined,
    };
  }
  return { present: true, value: descriptor.value };
}

function snapshotArray(
  array: unknown[],
  path: string,
  seen: Set<object>
): unknown[] {
  const length = ownDataValue(array, 'length', path + '.length').value;
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0
  ) {
    throw invalid('Array length is invalid.', path);
  }
  for (const key of Reflect.ownKeys(array)) {
    if (typeof key === 'symbol') {
      throw invalid('Symbol keys are not JSON keys.', path);
    }
    if (key === 'length') continue;
    const index = Number(key);
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= length ||
      String(index) !== key
    ) {
      throw invalid('Arrays must not carry extra own properties.', path);
    }
  }
  const out: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    const elementPath = path + '[' + index + ']';
    const read = ownDataValue(array, String(index), elementPath);
    if (!read.present) {
      throw invalid('Sparse arrays are not accepted.', elementPath);
    }
    out.push(snapshotValue(read.value, elementPath, seen));
  }
  return out;
}

function snapshotRecord(
  record: object,
  path: string,
  seen: Set<object>
): Record<string, unknown> {
  const proto = Object.getPrototypeOf(record);
  if (proto !== Object.prototype && proto !== null) {
    throw invalid('Only plain objects are accepted.', path);
  }
  const out: Record<string, unknown> = {};
  for (const key of Reflect.ownKeys(record)) {
    if (typeof key === 'symbol') {
      throw invalid('Symbol keys are not JSON keys.', path);
    }
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    if (!descriptor || !descriptor.enumerable) continue;
    const valuePath = path + '.' + key;
    const read = ownDataValue(record, key, valuePath);
    if (!read.present) continue;
    Object.defineProperty(out, key, {
      value: snapshotValue(read.value, valuePath, seen),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}
