import { CortexError } from './errors.js';

const MAX_SNAPSHOT_DEPTH = 64;
const MAX_SNAPSHOT_NODES = 100_000;

function invalid(message: string, path: string): CortexError {
  return new CortexError('CORTEX_TRACE_INVALID', message, path);
}

/**
 * Copy untrusted JSON-like input once into fresh plain data.
 *
 * - Every own enumerable property and every array element is read exactly once,
 *   through its captured descriptor, so accessors are invoked at most once and
 *   the value observed here is the value every later check and digest sees.
 * - Only plain objects (prototype Object.prototype or null) and dense arrays
 *   are accepted; inherited properties are never read.
 * - Non-enumerable own keys/indexes, undefined values, -0, sparse arrays,
 *   cycles, excessive nesting/DAG expansion, symbol keys, and non-JSON values
 *   are rejected with CORTEX_TRACE_INVALID.
 * - Copies use defineProperty, so an own __proto__ key stays an own data
 *   property instead of changing the copy's prototype.
 */
export function snapshotCortexJson(value: unknown, path: string): unknown {
  return snapshotValue(value, path, new Set<object>(), 0, { visited: 0 });
}

function snapshotValue(
  value: unknown,
  path: string,
  seen: Set<object>,
  depth: number,
  state: { visited: number }
): unknown {
  state.visited += 1;
  if (state.visited > MAX_SNAPSHOT_NODES) {
    throw invalid('Input exceeds maximum snapshot node budget.', path);
  }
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
    if (!Number.isFinite(value as number) || Object.is(value, -0)) {
      throw invalid('Non-canonical numbers are not JSON values.', path);
    }
    return value;
  }
  if (type !== 'object') {
    throw invalid('Unsupported non-JSON value (' + type + ').', path);
  }
  if (depth > MAX_SNAPSHOT_DEPTH) {
    throw invalid('Input nesting exceeds maximum depth.', path);
  }
  const object = value as object;
  if (seen.has(object)) {
    throw invalid('Circular structures are not JSON values.', path);
  }
  seen.add(object);
  try {
    let isArray: boolean;
    try {
      isArray = Array.isArray(object);
    } catch {
      throw invalid('Input object could not be inspected.', path);
    }
    if (isArray) {
      return snapshotArray(object as unknown[], path, seen, depth, state);
    }
    return snapshotRecord(object, path, seen, depth, state);
  } finally {
    seen.delete(object);
  }
}

function readDescriptorValue(
  target: object,
  descriptor: PropertyDescriptor,
  path: string
): unknown {
  if ('get' in descriptor || 'set' in descriptor) {
    try {
      return descriptor.get ? descriptor.get.call(target) : undefined;
    } catch {
      throw invalid('Property getter threw while reading input.', path);
    }
  }
  return descriptor.value;
}

function snapshotArray(
  array: unknown[],
  path: string,
  seen: Set<object>,
  depth: number,
  state: { visited: number }
): unknown[] {
  let lengthDesc: PropertyDescriptor | undefined;
  let keys: (string | symbol)[];
  try {
    lengthDesc = Object.getOwnPropertyDescriptor(array, 'length');
    keys = Reflect.ownKeys(array);
  } catch {
    throw invalid('Array could not be inspected.', path);
  }
  const length = lengthDesc
    ? readDescriptorValue(array, lengthDesc, path + '.length')
    : undefined;
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0
  ) {
    throw invalid('Array length is invalid.', path);
  }
  const descriptors = new Map<number, PropertyDescriptor>();
  for (const key of keys) {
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
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(array, key);
    } catch {
      throw invalid('Array element descriptor could not be read.', path + '[' + key + ']');
    }
    if (!descriptor || descriptor.enumerable !== true) {
      throw invalid(
        'Non-enumerable array elements are not accepted.',
        path + '[' + key + ']'
      );
    }
    descriptors.set(index, descriptor);
  }
  if (descriptors.size !== length) {
    throw invalid('Sparse arrays are not accepted.', path);
  }
  const out: unknown[] = [];
  for (let index = 0; index < length; index += 1) {
    const elementPath = path + '[' + index + ']';
    const descriptor = descriptors.get(index);
    if (!descriptor) {
      throw invalid('Sparse arrays are not accepted.', elementPath);
    }
    const val = readDescriptorValue(array, descriptor, elementPath);
    out.push(snapshotValue(val, elementPath, seen, depth + 1, state));
  }
  return out;
}

function snapshotRecord(
  record: object,
  path: string,
  seen: Set<object>,
  depth: number,
  state: { visited: number }
): Record<string, unknown> {
  let proto: unknown;
  let keys: (string | symbol)[];
  try {
    proto = Object.getPrototypeOf(record);
    keys = Reflect.ownKeys(record);
  } catch {
    throw invalid('Object could not be inspected.', path);
  }
  if (proto !== Object.prototype && proto !== null) {
    throw invalid('Only plain objects are accepted.', path);
  }
  const descriptors: [string, PropertyDescriptor][] = [];
  for (const key of keys) {
    if (typeof key === 'symbol') {
      throw invalid('Symbol keys are not JSON keys.', path);
    }
    const valuePath = path + '.' + key;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(record, key);
    } catch {
      throw invalid('Property descriptor could not be read.', valuePath);
    }
    if (!descriptor || descriptor.enumerable !== true) {
      throw invalid('Non-enumerable object properties are not accepted.', valuePath);
    }
    descriptors.push([key, descriptor]);
  }
  const out: Record<string, unknown> = {};
  for (const [key, descriptor] of descriptors) {
    const valuePath = path + '.' + key;
    const val = readDescriptorValue(record, descriptor, valuePath);
    Object.defineProperty(out, key, {
      value: snapshotValue(val, valuePath, seen, depth + 1, state),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}
