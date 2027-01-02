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
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJECT_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;

const IS_GENERATOR_OBJECT: ((value: unknown) => boolean) | undefined = (() => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { isGeneratorObject?: (value: unknown) => boolean } | undefined;
      };
    };
    const fn =
      host.process?.getBuiltinModule?.('node:util/types')?.isGeneratorObject;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
})();

const IS_PROXY: ((value: unknown) => boolean) | undefined = (() => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { isProxy?: (value: unknown) => boolean } | undefined;
      };
    };
    const fn = host.process?.getBuiltinModule?.('node:util/types')?.isProxy;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
})();

const DOM_EXCEPTION_GETTER: (() => unknown) | undefined = (() => {
  try {
    if (typeof DOMException !== 'function' || !DOMException.prototype) {
      return undefined;
    }
    const nullSample = Object.setPrototypeOf(new DOMException(''), null);
    const objSample = Object.setPrototypeOf(
      new DOMException(''),
      Object.prototype
    );
    for (const prop of ['name', 'message', 'code'] as const) {
      const getter = Object.getOwnPropertyDescriptor(
        DOMException.prototype,
        prop
      )?.get;
      if (typeof getter !== 'function') continue;
      let throwsOnPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        throwsOnPlain = true;
      }
      if (!throwsOnPlain) continue;
      try {
        REFLECT_APPLY(getter, nullSample, []);
        REFLECT_APPLY(getter, objSample, []);
        return getter;
      } catch {
        // getter cannot detect prototype-stripped DOMException
      }
    }
  } catch {
    // DOMException unavailable
  }
  return undefined;
})();

const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  try {
    if (typeof DOMException !== 'function') return [];
    const wellKnown = new Set<symbol>();
    for (const key of Object.getOwnPropertyNames(Symbol)) {
      const sym = (Symbol as unknown as Record<string, unknown>)[key];
      if (typeof sym === 'symbol') wellKnown.add(sym);
    }
    const sample = new DOMException('');
    return Object.getOwnPropertySymbols(sample).filter(
      (sym) => !wellKnown.has(sym)
    );
  } catch {
    return [];
  }
})();

const GENERATOR_RETURN = (() => {
  try {
    return (
      (function* () {})() as unknown as {
        return?: (...args: unknown[]) => unknown;
      }
    ).return;
  } catch {
    return undefined;
  }
})();

type WebProbe = [Function | undefined, unknown[]];

const WEB_PROBES: WebProbe[] = [
  [
    typeof URL === 'function'
      ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
      : undefined,
    [],
  ],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortSignal === 'function'
      ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function'
      ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [DOM_EXCEPTION_GETTER, []],
  [GENERATOR_RETURN, []],
];
const CLEARED_WEB_SLOTS = new WeakSet<object>();

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function probeWebSlots(value: object): boolean {
  for (let i = 0; i < DOM_EXCEPTION_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [DOM_EXCEPTION_BRAND_SYMBOLS[i]])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  for (let i = 0; i < WEB_PROBES.length; i += 1) {
    const [method, args] = WEB_PROBES[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this web built-in
    }
  }
  return false;
}

function hasWebBuiltInSlot(value: object): boolean {
  if (WEAK_SET_HAS.call(CLEARED_WEB_SLOTS, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  let matched = false;
  if (
    limit &&
    !REFLECT_APPLY(HAS_OWN, limit, ['get']) &&
    !REFLECT_APPLY(HAS_OWN, limit, ['set']) &&
    limit.writable === true
  ) {
    const target = Error as { stackTraceLimit?: unknown };
    target.stackTraceLimit = 0;
    try {
      matched = probeWebSlots(value);
    } finally {
      target.stackTraceLimit = limit.value;
    }
  } else {
    matched = probeWebSlots(value);
  }
  if (!matched && IS_PROXY !== undefined && !IS_PROXY(value)) {
    WEAK_SET_ADD.call(CLEARED_WEB_SLOTS, value);
  }
  return matched;
}

function hasExoticBrand(value: object): boolean {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJECT_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
    if (IS_GENERATOR_OBJECT && IS_GENERATOR_OBJECT(value)) return true;
    if (hasBuiltInSlot(value)) return true;
    if (hasWebBuiltInSlot(value)) return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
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
  try {
    return desc.value;
  } catch {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `${path} is unreadable.`,
      path
    );
  }
}

function readDenseArray<T>(
  value: unknown,
  maxLength: number,
  path: string
): T[] {
  let isArr: boolean;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `${path} must be an array.`,
      path
    );
  }
  if (!isArr) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `${path} must be an array.`,
      path
    );
  }
  const arr = value as unknown[];
  let length: unknown;
  try {
    length = arr.length;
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
  if (length > 0) {
    let firstDesc: PropertyDescriptor | undefined;
    let lastDesc: PropertyDescriptor | undefined;
    try {
      firstDesc = Object.getOwnPropertyDescriptor(arr, 0);
      lastDesc = Object.getOwnPropertyDescriptor(arr, length - 1);
    } catch {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} is unreadable.`,
        path
      );
    }
    if (
      !firstDesc ||
      'get' in firstDesc ||
      'set' in firstDesc ||
      !lastDesc ||
      'get' in lastDesc ||
      'set' in lastDesc
    ) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} must contain dense own data elements.`,
        path
      );
    }
  }
  const out: T[] = [];
  for (let i = 0; i < length; i += 1) {
    let currentLength: unknown;
    try {
      currentLength = arr.length;
    } catch {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} length is unreadable.`,
        path
      );
    }
    if (!Object.is(currentLength, length)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} length changed during validation.`,
        path
      );
    }
    let desc: PropertyDescriptor | undefined;
    try {
      desc = Object.getOwnPropertyDescriptor(arr, i);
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
    try {
      currentLength = arr.length;
    } catch {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} length is unreadable.`,
        path
      );
    }
    if (!Object.is(currentLength, length)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} length changed during validation.`,
        path
      );
    }
  }
  let endLength: unknown;
  try {
    endLength = arr.length;
  } catch {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `${path} length is unreadable.`,
      path
    );
  }
  if (!Object.is(endLength, length)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `${path} length changed during validation.`,
      path
    );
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
  if (size === 0) {
    readDenseArray<T>(items, Number.MAX_SAFE_INTEGER, 'items');
    return [[]];
  }
  const snapshot = readDenseArray<T>(items, MAX_COMBINATION_ITEMS, 'items');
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
