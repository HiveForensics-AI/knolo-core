import { hasBuiltInSlot } from '../utils/builtin_slots.js';
import { KiteError } from './errors.js';
import {
  KITE_BOUNDS,
  KITE_CHANGE_KINDS,
  type KiteChange,
  type KiteChangeKind,
} from './types.js';

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
// A search inside the variant budget can hold maxVariants - 1 changes, one
// variant each beside the base world, so a smaller cap threw on valid input.
const MAX_COMBINATION_ITEMS = KITE_BOUNDS.maxVariants;
const MAX_COMBINATIONS = 100_000;
const MAX_CHANGES = 10_000;
const VALID_CHANGE_KINDS = new Set<string>(KITE_CHANGE_KINDS);

const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const MAP_ENTRIES = Map.prototype.entries;

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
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
  return hasBuiltInSlot(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function readOwnData(
  record: Record<string, unknown>,
  key: string,
  path: string
): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `${path} is unreadable.`,
      path
    );
  }
  if (!desc || 'get' in desc || 'set' in desc) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `${path} must be an own data property.`,
      path
    );
  }
  return desc.value;
}

function readDenseArray<T>(
  value: unknown,
  maxLength: number,
  path: string
): T[] {
  if (!Array.isArray(value)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `${path} must be an array.`,
      path
    );
  }
  let length: number;
  try {
    length = value.length;
  } catch {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `${path} length is unreadable.`,
      path
    );
  }
  if (!isNonNegativeSafeInteger(length)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `${path} length must be a non-negative safe integer.`,
      path
    );
  }
  if (length > maxLength) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      `${path} exceeds maximum length ${maxLength}.`,
      path
    );
  }
  const out: T[] = [];
  for (let i = 0; i < length; i += 1) {
    let desc: PropertyDescriptor | undefined;
    try {
      desc = Object.getOwnPropertyDescriptor(value, i);
    } catch {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path}[${i}] is unreadable.`,
        `${path}[${i}]`
      );
    }
    if (!desc || 'get' in desc || 'set' in desc) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path}[${i}] must be a dense own data element.`,
        `${path}[${i}]`
      );
    }
    out.push(desc.value as T);
    let currentLength: number;
    try {
      currentLength = value.length;
    } catch {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} length is unreadable.`,
        path
      );
    }
    if (currentLength !== length) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} length changed during validation.`,
        path
      );
    }
  }
  return out;
}

function binomialBigInt(n: number, k: number, cap: bigint): bigint {
  if (k < 0 || k > n) return 0n;
  const effectiveK = Math.min(k, n - k);
  let result = 1n;
  for (let index = 1; index <= effectiveK; index += 1) {
    result = (result * BigInt(n - effectiveK + index)) / BigInt(index);
    if (result > cap) {
      throw new KiteError(
        'BOUND_EXCEEDED',
        'Variant count exceeds the safe bound.',
        'bounds.maxVariants'
      );
    }
  }
  return result;
}

export function subsetCount(changeCount: number, maxChanges: number): number {
  if (!isNonNegativeSafeInteger(changeCount)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'changeCount must be a non-negative safe integer.',
      'bounds.maxVariants'
    );
  }
  if (!isNonNegativeSafeInteger(maxChanges)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'maxChanges must be a non-negative safe integer.',
      'bounds.maxVariants'
    );
  }
  const limit = Math.min(maxChanges, changeCount);
  let total = 0n;
  for (let size = 0; size <= limit; size += 1) {
    total += binomialBigInt(changeCount, size, MAX_SAFE_BIGINT);
    if (total > MAX_SAFE_BIGINT) {
      throw new KiteError(
        'BOUND_EXCEEDED',
        'Variant count is outside the safe integer range.',
        'bounds.maxVariants'
      );
    }
  }
  return Number(total);
}

export function combinations<T>(items: readonly T[], size: number): T[][] {
  if (!isNonNegativeSafeInteger(size)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Combination size must be a non-negative safe integer.',
      'size'
    );
  }
  const snapshot = readDenseArray<T>(items, MAX_COMBINATION_ITEMS, 'items');
  if (size === 0) return [[]];
  if (size > snapshot.length) return [];
  binomialBigInt(snapshot.length, size, BigInt(MAX_COMBINATIONS));

  const found: T[][] = [];
  const current: T[] = [];
  function walk(start: number): void {
    if (current.length === size) {
      found.push([...current]);
      return;
    }
    const remainingNeeded = size - current.length;
    const maxStart = snapshot.length - remainingNeeded;
    for (let index = start; index <= maxStart; index += 1) {
      current.push(snapshot[index]);
      walk(index + 1);
      current.pop();
    }
  }
  walk(0);
  return found;
}

export function applyChanges(
  base: ReadonlyMap<string, boolean>,
  changes: readonly KiteChange[]
): Map<string, boolean> {
  if (base === null || typeof base !== 'object') {
    throw new KiteError('KITE_CONTRACT_INVALID', 'base must be a Map.', 'base');
  }
  const next = new Map<string, boolean>();
  try {
    if (MAP_SIZE_GETTER) {
      MAP_SIZE_GETTER.call(base);
    } else if (!(base instanceof Map)) {
      throw new TypeError('base is not a Map');
    }
    const iter = MAP_ENTRIES.call(base) as IterableIterator<[unknown, unknown]>;
    for (const [key, value] of iter) {
      if (typeof key !== 'string' || key.length === 0) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          'base Map keys must be non-empty strings.',
          'base'
        );
      }
      if (typeof value !== 'boolean') {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          'base Map values must be booleans.',
          'base'
        );
      }
      next.set(key, value);
    }
  } catch (err) {
    if (err instanceof KiteError) throw err;
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'base must be a valid Map.',
      'base'
    );
  }

  const changeList = readDenseArray<unknown>(changes, MAX_CHANGES, 'changes');
  for (let i = 0; i < changeList.length; i += 1) {
    const rawChange = changeList[i];
    const path = `changes[${i}]`;
    if (!isPlainObject(rawChange)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} must be a plain object.`,
        path
      );
    }
    const obligationId = readOwnData(
      rawChange,
      'obligationId',
      `${path}.obligationId`
    );
    const kind = readOwnData(rawChange, 'kind', `${path}.kind`);
    if (typeof obligationId !== 'string' || obligationId.length === 0) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path}.obligationId must be a non-empty string.`,
        `${path}.obligationId`
      );
    }
    if (typeof kind !== 'string' || !VALID_CHANGE_KINDS.has(kind)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path}.kind must be one of ${KITE_CHANGE_KINDS.join(', ')}.`,
        `${path}.kind`
      );
    }
    next.set(obligationId, (kind as KiteChangeKind) !== 'retract');
  }
  return next;
}
