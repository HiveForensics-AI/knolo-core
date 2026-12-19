import {
  completenessGapIds,
  coveredObligationIds,
  negativeCollections,
  openRequirementIds,
} from './completeness.js';
import { subsetCount } from './counterfactual.js';
import { KiteError } from './errors.js';
import { invarianceRoot } from './invariance.js';
import {
  KITE_VERDICTS,
  type KiteChange,
  type KiteCompleteness,
  type KiteCompletenessRule,
  type KiteDerivation,
  type KiteVerdict,
  type KiteWorld,
  type KiteWorldLabel,
  type KiteWorldStep,
} from './types.js';

type KiteErrorCode = 'KITE_GRAPH_INVALID' | 'KITE_RULES_INVALID';

interface LazyArrayEntry {
  hasLength: boolean;
  length: number;
  denseComplete: boolean;
  densePrefixLen: number;
  denseValues: unknown[] | null;
  hasOwn: Map<number, boolean>;
  hasProp: Map<number, boolean>;
  values: Map<number, unknown>;
  ownIndexSnapshot: Set<number> | null;
  ownIndexSnapshotFrom: number;
}

interface PropEntry {
  hasOwnKnown: boolean;
  hasOwn: boolean;
  hasValue: boolean;
  value: unknown;
}

interface DerivationReadCache {
  arrays: WeakMap<object, LazyArrayEntry>;
  props: WeakMap<object, Map<string, PropEntry>>;
  ownKeys: WeakMap<object, string[]>;
  ownPropertyNames: WeakMap<object, string[]>;
}

interface IteratedEntry<T = unknown> {
  index: number;
  value: T;
}

interface IteratedArray<T = unknown> {
  length: number;
  denseValues?: readonly T[];
  entries?: IteratedEntry<T>[];
}

const HOLE_BUDGET = 4096;
const ARRAY_INDEX_RE = /^(0|[1-9][0-9]*)$/;

function createReadCache(): DerivationReadCache {
  return {
    arrays: new WeakMap(),
    props: new WeakMap(),
    ownKeys: new WeakMap(),
    ownPropertyNames: new WeakMap(),
  };
}

const HOLE: unique symbol = Symbol('kite-sparse-hole');

function invalidWorld(message: string, path: string): never {
  throw new KiteError('KITE_GRAPH_INVALID', message, path);
}

function getArrayEntry(
  cache: DerivationReadCache,
  arr: object
): LazyArrayEntry {
  let entry = cache.arrays.get(arr);
  if (!entry) {
    entry = {
      hasLength: false,
      length: 0,
      denseComplete: false,
      densePrefixLen: 0,
      denseValues: null,
      hasOwn: new Map(),
      hasProp: new Map(),
      values: new Map(),
      ownIndexSnapshot: null,
      ownIndexSnapshotFrom: 0,
    };
    cache.arrays.set(arr, entry);
  }
  return entry;
}

function getPropEntry(
  cache: DerivationReadCache,
  obj: object,
  key: string
): PropEntry {
  let map = cache.props.get(obj);
  if (!map) {
    map = new Map();
    cache.props.set(obj, map);
  }
  let entry = map.get(key);
  if (!entry) {
    entry = {
      hasOwnKnown: false,
      hasOwn: false,
      hasValue: false,
      value: undefined,
    };
    try {
      map.set(key, entry);
    } catch {
      invalidWorld(key + ' could not be cached.', 'world');
    }
  }
  return entry;
}

function cachedHasOwn(
  cache: DerivationReadCache,
  value: object,
  key: string,
  path: string,
  message?: string,
  code: KiteErrorCode = 'KITE_GRAPH_INVALID'
): boolean {
  const entry = getPropEntry(cache, value, key);
  if (!entry.hasOwnKnown) {
    try {
      entry.hasOwn = Object.prototype.hasOwnProperty.call(value, key);
      entry.hasOwnKnown = true;
    } catch {
      throw new KiteError(code, message ?? `${path} could not be read.`, path);
    }
  }
  return entry.hasOwn;
}

function cachedGet(
  cache: DerivationReadCache,
  value: Record<string, unknown>,
  key: string,
  path: string,
  message?: string,
  code: KiteErrorCode = 'KITE_GRAPH_INVALID'
): unknown {
  const entry = getPropEntry(cache, value, key);
  if (!entry.hasValue) {
    try {
      entry.value = value[key];
      entry.hasValue = true;
    } catch {
      throw new KiteError(code, message ?? `${path} could not be read.`, path);
    }
  }
  return entry.value;
}

function cachedKeys(
  cache: DerivationReadCache,
  value: Record<string, unknown>,
  path: string
): string[] {
  let keys = cache.ownKeys.get(value);
  if (!keys) {
    try {
      keys = Object.keys(value);
      cache.ownKeys.set(value, keys);
    } catch {
      invalidWorld(`${path} could not be read.`, path);
    }
  }
  return keys;
}

function cachedOwnPropertyNames(
  cache: DerivationReadCache,
  value: object,
  path: string,
  message?: string
): string[] {
  let names = cache.ownPropertyNames.get(value);
  if (!names) {
    try {
      names = Object.getOwnPropertyNames(value);
      cache.ownPropertyNames.set(value, names);
    } catch {
      invalidWorld(message ?? `${path} could not be read.`, path);
    }
  }
  return names;
}

function checkIsArrayOrThrow(
  value: unknown,
  path: string,
  message: string,
  code: KiteErrorCode = 'KITE_GRAPH_INVALID'
): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    throw new KiteError(code, message, path);
  }
}

function requireRecord(
  value: unknown,
  path: string,
  code: KiteErrorCode = 'KITE_GRAPH_INVALID',
  message?: string
): asserts value is Record<string, unknown> {
  const msg = message ?? `${path} must be an object.`;
  const isArr = checkIsArrayOrThrow(value, path, msg, code);
  if (!value || typeof value !== 'object' || isArr) {
    throw new KiteError(code, msg, path);
  }
}

function cachedArrayLength(
  cache: DerivationReadCache,
  value: unknown,
  path: string,
  message: string,
  code: KiteErrorCode = 'KITE_GRAPH_INVALID'
): number {
  if (!checkIsArrayOrThrow(value, path, message, code)) {
    throw new KiteError(code, message, path);
  }
  const entry = getArrayEntry(cache, value);
  if (!entry.hasLength) {
    let rawLength: unknown;
    try {
      rawLength = value.length;
    } catch {
      throw new KiteError(code, message, path);
    }
    if (
      typeof rawLength !== 'number' ||
      !Number.isSafeInteger(rawLength) ||
      rawLength < 0 ||
      Object.is(rawLength, -0) ||
      rawLength > 0xffffffff
    ) {
      throw new KiteError(code, message, path);
    }
    entry.length = rawLength;
    entry.hasLength = true;
  }
  return entry.length;
}

function cachedArrayHasOwn(
  cache: DerivationReadCache,
  list: unknown[],
  index: number,
  path: string,
  message?: string,
  code: KiteErrorCode = 'KITE_GRAPH_INVALID'
): boolean {
  const entry = getArrayEntry(cache, list);
  if (entry.denseComplete) {
    return index >= 0 && index < entry.length;
  }
  if (index >= 0 && index < entry.densePrefixLen) {
    return true;
  }
  if (
    entry.ownIndexSnapshot !== null &&
    index >= entry.ownIndexSnapshotFrom &&
    !entry.ownIndexSnapshot.has(index)
  ) {
    return false;
  }
  let hasOwn = entry.hasOwn.get(index);
  if (hasOwn === undefined) {
    try {
      hasOwn = Object.prototype.hasOwnProperty.call(list, index);
      entry.hasOwn.set(index, hasOwn);
    } catch {
      throw new KiteError(code, message ?? `${path} could not be read.`, path);
    }
  }
  return hasOwn;
}

function cachedArrayHasProp(
  cache: DerivationReadCache,
  list: unknown[],
  index: number,
  path: string,
  message?: string,
  code: KiteErrorCode = 'KITE_GRAPH_INVALID'
): boolean {
  // Single source of truth for own presence: an own index is always treated as
  // present for iteration, preventing Proxy `has` traps from contradicting
  // `getOwnPropertyDescriptor` (`hasOwn`) between labeling and invarianceRoot.
  if (cachedArrayHasOwn(cache, list, index, path, message, code)) {
    return true;
  }
  const entry = getArrayEntry(cache, list);
  let hasProp = entry.hasProp.get(index);
  if (hasProp === undefined) {
    try {
      hasProp = index in list;
      entry.hasProp.set(index, hasProp);
    } catch {
      throw new KiteError(code, message ?? `${path} could not be read.`, path);
    }
  }
  return hasProp;
}

function cachedArrayValue(
  cache: DerivationReadCache,
  list: unknown[],
  index: number,
  path: string,
  message?: string,
  code: KiteErrorCode = 'KITE_GRAPH_INVALID'
): unknown {
  const entry = getArrayEntry(cache, list);
  if (
    (entry.denseComplete && index >= 0 && index < entry.length) ||
    (index >= 0 && index < entry.densePrefixLen)
  ) {
    return entry.denseValues![index];
  }
  if (!entry.values.has(index)) {
    let item: unknown;
    try {
      item = list[index];
      entry.values.set(index, item);
    } catch {
      throw new KiteError(code, message ?? `${path} could not be read.`, path);
    }
  }
  return entry.values.get(index);
}

function collectCandidateIndices(
  cache: DerivationReadCache,
  list: unknown[],
  length: number,
  path: string,
  message: string,
  fresh = false
): number[] {
  const seen = new Set<number>();
  try {
    let current: object | null = list;
    const visited = new Set<object>();
    while (current !== null && !visited.has(current)) {
      visited.add(current);
      let keys: string[];
      if (current === list) {
        if (fresh) {
          keys = Object.getOwnPropertyNames(list);
          cache.ownPropertyNames.set(list, keys);
        } else {
          keys = cachedOwnPropertyNames(cache, list, path, message);
        }
      } else {
        keys = Object.getOwnPropertyNames(current);
      }
      const ownSnapshot = current === list ? new Set<number>() : null;
      for (let k = 0; k < keys.length; k += 1) {
        const key = keys[k];
        if (!ARRAY_INDEX_RE.test(key)) continue;
        const idx = Number(key);
        if (idx >= 0 && idx < length) {
          seen.add(idx);
          if (ownSnapshot !== null) ownSnapshot.add(idx);
        }
      }
      if (ownSnapshot !== null) {
        const entry = getArrayEntry(cache, list);
        if (entry.ownIndexSnapshot === null) {
          entry.ownIndexSnapshot = ownSnapshot;
        } else if (fresh) {
          for (const idx of ownSnapshot) {
            entry.ownIndexSnapshot.add(idx);
          }
        }
      }
      current = Object.getPrototypeOf(current);
    }
  } catch (error) {
    if (error instanceof KiteError) throw error;
    invalidWorld(message, path);
  }
  return [...seen].sort((a, b) => a - b);
}

function copyDenseArray(
  cache: DerivationReadCache,
  value: unknown,
  path: string,
  message?: string,
  code: KiteErrorCode = 'KITE_GRAPH_INVALID'
): unknown[] {
  const msg = message ?? `${path} must be an array.`;
  const length = cachedArrayLength(cache, value, path, msg, code);
  const list = value as unknown[];
  const entry = getArrayEntry(cache, list);
  if (entry.denseComplete) {
    return entry.denseValues!.slice();
  }
  const canFastSnapshot =
    entry.densePrefixLen === 0 &&
    entry.hasOwn.size === 0 &&
    entry.values.size === 0 &&
    entry.ownIndexSnapshot === null;
  if (canFastSnapshot) {
    const copy: unknown[] = [];
    for (let i = 0; i < length; i += 1) {
      let hasOwn: boolean;
      try {
        hasOwn = Object.prototype.hasOwnProperty.call(list, i);
      } catch {
        if (i > 0) {
          entry.denseValues = copy;
          entry.densePrefixLen = i;
        }
        throw new KiteError(code, msg, path);
      }
      if (!hasOwn) {
        if (i > 0) {
          entry.denseValues = copy;
          entry.densePrefixLen = i;
        }
        entry.hasOwn.set(i, false);
        throw new KiteError(
          code,
          `Sparse array element at ${path}[${i}] is not allowed.`,
          `${path}[${i}]`
        );
      }
      try {
        copy.push(list[i]);
      } catch {
        if (i > 0) {
          entry.denseValues = copy;
          entry.densePrefixLen = i;
        }
        throw new KiteError(code, msg, path);
      }
    }
    entry.denseValues = copy;
    entry.densePrefixLen = length;
    entry.denseComplete = true;
    return copy.slice();
  }
  const copy: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    if (!cachedArrayHasOwn(cache, list, i, path, msg, code)) {
      throw new KiteError(
        code,
        `Sparse array element at ${path}[${i}] is not allowed.`,
        `${path}[${i}]`
      );
    }
    copy.push(cachedArrayValue(cache, list, i, path, msg, code));
  }
  return copy;
}

/**
 * Iterates present elements of a `world.*` array in ascending index order,
 * invoking `visit(index, value)` as each slot is read (preserving main's exact
 * error order). Scans linearly with a plain-array dense fast path (zero Map
 * allocations on dense arrays) and switches to key enumeration only after
 * exceeding HOLE_BUDGET (4096) holes so huge sparse arrays remain fast.
 */
function forEachArrayElement(
  cache: DerivationReadCache,
  value: unknown,
  path: string,
  message: string,
  visit: (index: number, item: unknown) => boolean | void
): number {
  const length = cachedArrayLength(cache, value, path, message);
  const list = value as unknown[];
  const entry = getArrayEntry(cache, list);
  if (entry.denseComplete) {
    const vals = entry.denseValues!;
    for (let i = 0; i < length; i += 1) {
      if (visit(i, vals[i]) === false) return length;
    }
    return length;
  }

  const canBuildDense =
    entry.densePrefixLen === 0 &&
    entry.hasOwn.size === 0 &&
    entry.hasProp.size === 0 &&
    entry.values.size === 0 &&
    entry.ownIndexSnapshot === null;

  let denseBuf: unknown[] | null = canBuildDense ? [] : null;
  let holeCount = 0;

  for (let i = 0; i < length; i += 1) {
    if (denseBuf !== null) {
      let hasOwn: boolean;
      try {
        hasOwn = Object.prototype.hasOwnProperty.call(list, i);
      } catch {
        if (i > 0) {
          entry.denseValues = denseBuf;
          entry.densePrefixLen = i;
        }
        throw new KiteError('KITE_GRAPH_INVALID', message, path);
      }
      if (hasOwn) {
        let item: unknown;
        try {
          item = list[i];
        } catch {
          if (i > 0) {
            entry.denseValues = denseBuf;
            entry.densePrefixLen = i;
          }
          throw new KiteError('KITE_GRAPH_INVALID', message, path);
        }
        denseBuf.push(item);
        if (visit(i, item) === false) {
          entry.denseValues = denseBuf;
          entry.densePrefixLen = i + 1;
          if (i + 1 === length) entry.denseComplete = true;
          return length;
        }
        continue;
      }
      // First hole encountered: finalize dense prefix and fall through to sparse handling.
      if (i > 0) {
        entry.denseValues = denseBuf;
        entry.densePrefixLen = i;
      }
      denseBuf = null;
      entry.hasOwn.set(i, false);
      let hasProp: boolean;
      try {
        hasProp = i in list;
        entry.hasProp.set(i, hasProp);
      } catch {
        throw new KiteError('KITE_GRAPH_INVALID', message, path);
      }
      if (hasProp) {
        const item = cachedArrayValue(cache, list, i, path, message);
        if (visit(i, item) === false) return length;
      } else {
        holeCount += 1;
      }
      continue;
    }

    if (cachedArrayHasProp(cache, list, i, path, message)) {
      const item = cachedArrayValue(cache, list, i, path, message);
      if (visit(i, item) === false) return length;
    } else {
      holeCount += 1;
      if (holeCount > HOLE_BUDGET) {
        entry.ownIndexSnapshotFrom = i + 1;
        let indices = collectCandidateIndices(
          cache,
          list,
          length,
          path,
          message,
          false
        );
        let cursor = i;
        while (true) {
          let nextIdx = -1;
          for (let k = 0; k < indices.length; k += 1) {
            if (indices[k] > cursor) {
              nextIdx = indices[k];
              break;
            }
          }
          if (nextIdx === -1) break;
          cursor = nextIdx;
          if (!cachedArrayHasProp(cache, list, nextIdx, path, message)) {
            continue;
          }
          const item = cachedArrayValue(cache, list, nextIdx, path, message);
          if (visit(nextIdx, item) === false) return length;
          if (cursor + 1 < length) {
            indices = collectCandidateIndices(
              cache,
              list,
              length,
              path,
              message,
              true
            );
          }
        }
        return length;
      }
    }
  }

  if (denseBuf !== null) {
    entry.denseValues = denseBuf;
    entry.densePrefixLen = length;
    entry.denseComplete = true;
  }
  return length;
}

function collectArrayForIteration(
  cache: DerivationReadCache,
  value: unknown,
  path: string,
  message?: string
): IteratedArray<unknown> {
  const msg = message ?? `${path} must be an array.`;
  const length = cachedArrayLength(cache, value, path, msg);
  const list = value as unknown[];
  const entry = getArrayEntry(cache, list);
  if (entry.denseComplete) {
    return { length, denseValues: entry.denseValues! };
  }
  const startedDenseScan =
    entry.densePrefixLen === 0 &&
    entry.hasOwn.size === 0 &&
    entry.hasProp.size === 0 &&
    entry.values.size === 0 &&
    entry.ownIndexSnapshot === null;
  let entries: IteratedEntry<unknown>[] | null = startedDenseScan ? null : [];
  forEachArrayElement(cache, value, path, msg, (index, item) => {
    if (
      startedDenseScan &&
      entries === null &&
      entry.denseValues === null &&
      entry.hasOwn.size === 0 &&
      entry.hasProp.size === 0 &&
      entry.values.size === 0
    ) {
      return;
    }
    if (entries === null) {
      if (entry.denseValues !== null && entry.densePrefixLen > 0) {
        entries = new Array<IteratedEntry<unknown>>(entry.densePrefixLen);
        for (let j = 0; j < entry.densePrefixLen; j += 1) {
          entries[j] = { index: j, value: entry.denseValues[j] };
        }
      } else {
        entries = [];
      }
    }
    entries.push({ index, value: item });
  });
  if (entry.denseComplete) {
    return { length, denseValues: entry.denseValues! };
  }
  if (entries === null) {
    entries = [];
    if (entry.denseValues !== null && entry.densePrefixLen > 0) {
      for (let j = 0; j < entry.densePrefixLen; j += 1) {
        entries.push({ index: j, value: entry.denseValues[j] });
      }
    }
  }
  return { length, entries };
}

/**
 * Reads element `index` of a `world.*` array once using unified own-first
 * presence semantics; returns HOLE only when neither own nor inherited.
 */
function readArrayElementForIteration(
  cache: DerivationReadCache,
  list: unknown[],
  index: number,
  path: string,
  message: string
): unknown {
  if (!cachedArrayHasProp(cache, list, index, path, message)) {
    return HOLE;
  }
  return cachedArrayValue(cache, list, index, path, message);
}

/**
 * Like `requireRecord`, but only converts null/undefined (and revoked
 * Proxies) into a KiteError: main reads properties of primitives, arrays and
 * functions without failing there.
 */
function requireReadableContainer(
  value: unknown,
  path: string,
  message?: string
): void {
  const msg = message ?? `${path} must be an object.`;
  checkIsArrayOrThrow(value, path, msg);
  if (value === null || value === undefined) {
    invalidWorld(msg, path);
  }
}

function isReadableRecord(value: unknown): value is Record<string, unknown> {
  return (
    (typeof value === 'object' && value !== null) || typeof value === 'function'
  );
}

function sortLikeMain<T>(list: T[]): T[] {
  try {
    return list.sort();
  } catch {
    // e.g. Symbol values: main throws a TypeError here.
    invalidWorld('World values could not be sorted.', 'world');
  }
}

function* indexCombinations(n: number, size: number): Generator<number[]> {
  if (size === 0) {
    yield [];
    return;
  }
  if (size > n || size < 0) return;
  const current = new Array<number>(size);
  for (let i = 0; i < size; i += 1) {
    current[i] = i;
  }
  while (true) {
    yield current.slice();
    let pos = size - 1;
    while (pos >= 0 && current[pos] === n - size + pos) {
      pos -= 1;
    }
    if (pos < 0) return;
    current[pos] += 1;
    for (let j = pos + 1; j < size; j += 1) {
      current[j] = current[j - 1] + 1;
    }
  }
}

/**
 * Wraps a caller value in a per-invocation, independent-backing lazy view for
 * invarianceRoot. Because the Proxy targets are fresh unfrozen {} / [], frozen
 * or sealed caller objects never trip Proxy invariants, every read goes through
 * the per-invocation cache in invarianceRoot's exact order, and no state ever
 * leaks across calls.
 */
function isInvarianceArrayPath(path: string): boolean {
  return (
    path === 'world.obligations' ||
    path === 'world.changes' ||
    path === 'world.completeness.declarations' ||
    path === 'world.rules.completeness' ||
    path === 'world.rules.conflicts' ||
    path === 'world.rules.support' ||
    path === 'world.rules.oppose' ||
    path === 'world.rules.require' ||
    path.endsWith('.hitIds') ||
    path.endsWith('.sources')
  );
}

const INVARIANCE_ELEMENT_OBJECT_PATH =
  /^world\.(obligations|changes|completeness\.declarations|rules\.conflicts|rules\.completeness)\.(0|[1-9][0-9]*)$/;

function isInvarianceObjectPath(path: string): boolean {
  return (
    path === 'world' ||
    path === 'world.bounds' ||
    path === 'world.completeness' ||
    path === 'world.rules' ||
    INVARIANCE_ELEMENT_OBJECT_PATH.test(path)
  );
}

function wrapForInvariance(
  cache: DerivationReadCache,
  value: unknown,
  path: string
): unknown {
  if (
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function')
  ) {
    return value;
  }
  const isArrPath = isInvarianceArrayPath(path);
  const isObjPath = isInvarianceObjectPath(path);
  if (!isArrPath && !isObjPath) {
    // Scalar fields (asOf, question, stateRoot, kind, met, bounds.*, etc.):
    // let invarianceRoot's typeof checks run directly so revoked Proxies report
    // main's exact scalar error rather than a misleading "must be an object".
    return value;
  }
  const revokeMsg = isArrPath
    ? `${path} must be an array.`
    : `${path} must be an object.`;
  const isArr = checkIsArrayOrThrow(value, path, revokeMsg);
  if (typeof value === 'function') {
    return value;
  }
  if (isArr) {
    return createCachedArrayView(cache, value, path);
  }
  return createCachedObjectView(cache, value as Record<string, unknown>, path);
}

function createCachedObjectView(
  cache: DerivationReadCache,
  raw: Record<string, unknown>,
  path: string
): Record<string, unknown> {
  return new Proxy(Object.create(null) as Record<string, unknown>, {
    get(_target, key) {
      if (typeof key !== 'string') return undefined;
      const childPath = `${path}.${key}`;
      const value = cachedGet(cache, raw, key, childPath);
      return wrapForInvariance(cache, value, childPath);
    },
    getOwnPropertyDescriptor(_target, key) {
      if (typeof key !== 'string') return undefined;
      const childPath = `${path}.${key}`;
      if (!cachedHasOwn(cache, raw, key, childPath)) {
        return undefined;
      }
      return {
        value: undefined,
        enumerable: true,
        configurable: true,
        writable: true,
      };
    },
    has(_target, key) {
      if (typeof key !== 'string') return false;
      return cachedHasOwn(cache, raw, key, `${path}.${key}`);
    },
    ownKeys() {
      return cachedKeys(cache, raw, path);
    },
  });
}

function createCachedArrayView(
  cache: DerivationReadCache,
  raw: unknown[],
  path: string
): unknown[] {
  return new Proxy([] as unknown[], {
    get(_target, key, receiver) {
      if (key === 'length') {
        return cachedArrayLength(cache, raw, path, `${path} must be an array.`);
      }
      if (typeof key === 'string' && ARRAY_INDEX_RE.test(key)) {
        const index = Number(key);
        const childPath = `${path}.${index}`;
        const value = cachedArrayValue(cache, raw, index, childPath);
        return wrapForInvariance(cache, value, childPath);
      }
      return Reflect.get(Array.prototype, key, receiver);
    },
    getOwnPropertyDescriptor(_target, key) {
      if (key === 'length') {
        const len = cachedArrayLength(
          cache,
          raw,
          path,
          `${path} must be an array.`
        );
        return {
          value: len,
          writable: true,
          enumerable: false,
          configurable: false,
        };
      }
      if (typeof key === 'string' && ARRAY_INDEX_RE.test(key)) {
        const index = Number(key);
        const childPath = `${path}.${index}`;
        if (!cachedArrayHasOwn(cache, raw, index, childPath)) {
          return undefined;
        }
        return {
          value: undefined,
          enumerable: true,
          configurable: true,
          writable: true,
        };
      }
      return undefined;
    },
    has(_target, key) {
      if (key === 'length') return true;
      if (typeof key === 'string' && ARRAY_INDEX_RE.test(key)) {
        const index = Number(key);
        return cachedArrayHasOwn(cache, raw, index, `${path}.${index}`);
      }
      return key in Array.prototype;
    },
    ownKeys() {
      const names = cachedOwnPropertyNames(
        cache,
        raw,
        path,
        `${path} must be an array.`
      );
      const out: string[] = [];
      let hasLength = false;
      for (let i = 0; i < names.length; i += 1) {
        const name = names[i];
        if (name === 'length') {
          hasLength = true;
          out.push(name);
        } else if (ARRAY_INDEX_RE.test(name)) {
          out.push(name);
        }
      }
      if (!hasLength) out.push('length');
      return out;
    },
  });
}

function normalizeCompletenessRule(
  cache: DerivationReadCache,
  raw: unknown,
  index: number
): KiteCompletenessRule {
  const path = `completeness.${index}`;
  requireRecord(
    raw,
    path,
    'KITE_RULES_INVALID',
    'Completeness rule must be an object.'
  );
  const ownRecord = Object.create(null) as Record<string, unknown>;
  for (const key of ['id', 'collection', 'obligationId'] as const) {
    const isOwn = cachedHasOwn(
      cache,
      raw,
      key,
      `${path}.${key}`,
      undefined,
      'KITE_RULES_INVALID'
    );
    // Only own properties are copied; inherited getters are never invoked.
    if (!isOwn) continue;
    ownRecord[key] = cachedGet(
      cache,
      raw,
      key,
      `${path}.${key}`,
      undefined,
      'KITE_RULES_INVALID'
    );
  }
  if (
    typeof ownRecord.id !== 'string' ||
    typeof ownRecord.collection !== 'string' ||
    typeof ownRecord.obligationId !== 'string'
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness rule must have own string id, collection, and obligationId.',
      path
    );
  }
  return ownRecord as unknown as KiteCompletenessRule;
}

interface ChangeHandle {
  raw: Record<string, unknown> | null;
  path: string;
}

function readChangeHandleAt(
  cache: DerivationReadCache,
  changesArr: unknown[],
  index: number
): ChangeHandle {
  const path = `world.changes.${index}`;
  const raw = readArrayElementForIteration(
    cache,
    changesArr,
    index,
    'world.changes',
    'world.changes must be an array.'
  );
  // A hole reads as undefined; main then throws a TypeError in applyChanges.
  if (raw === HOLE) {
    invalidWorld(`world.changes[${index}] must not be a sparse hole.`, path);
  }
  requireReadableContainer(raw, path);
  if (!isReadableRecord(raw)) {
    return { raw: null, path };
  }
  return { raw, path };
}

function applyCachedChanges(
  cache: DerivationReadCache,
  base: ReadonlyMap<string, boolean>,
  handles: readonly ChangeHandle[]
): Map<string, boolean> {
  const next = new Map(base);
  for (const handle of handles) {
    if (handle.raw === null) {
      next.set(undefined as unknown as string, true);
      continue;
    }
    const obligationId = cachedGet(
      cache,
      handle.raw,
      'obligationId',
      `${handle.path}.obligationId`
    ) as string;
    const kind = cachedGet(
      cache,
      handle.raw,
      'kind',
      `${handle.path}.kind`
    ) as KiteChange['kind'];
    next.set(obligationId, kind !== 'retract');
  }
  return next;
}

function readCachedChangeIds(
  cache: DerivationReadCache,
  handles: readonly ChangeHandle[]
): string[] {
  return handles.map((handle) =>
    handle.raw === null
      ? (undefined as unknown as string)
      : (cachedGet(cache, handle.raw, 'id', `${handle.path}.id`) as string)
  );
}

interface MemoizedObligation {
  index: number;
  id: unknown;
  met: boolean;
}

const SCOPE: Record<KiteWorldLabel, Exclude<KiteVerdict, 'BOUND_EXCEEDED'>> = {
  SUPPORTED_CLOSED: 'WARRANTED_IN_SCOPE',
  REFUTED: 'REFUTED_IN_SCOPE',
  SUPPORTED_OPEN_WORLD: 'SUPPORTED_OPEN_WORLD',
  CONFLICTED: 'CONFLICTED',
  UNDERDETERMINED: 'UNDERDETERMINED',
};

function buildSignedCompleteness(
  cache: DerivationReadCache,
  completenessObj: Record<string, unknown>,
  rawDeclarations: unknown[],
  rulesCompleteness: readonly KiteCompletenessRule[]
): KiteCompleteness {
  const ruleCollections = new Map<string, string>();
  for (let i = 0; i < rulesCompleteness.length; i += 1) {
    const rule = rulesCompleteness[i];
    ruleCollections.set(rule.id, rule.collection);
  }
  const signed = Object.create(null) as Record<string, unknown>;
  for (const key of cachedKeys(cache, completenessObj, 'world.completeness')) {
    if (key === 'declarations') continue;
    signed[key] = cachedGet(
      cache,
      completenessObj,
      key,
      `world.completeness.${key}`
    );
  }
  const filtered: unknown[] = [];
  forEachArrayElement(
    cache,
    rawDeclarations,
    'world.completeness.declarations',
    'world.completeness.declarations must be an array.',
    (i, raw) => {
      if (!raw) return;
      const path = `world.completeness.declarations.${i}`;
      const isArr = checkIsArrayOrThrow(
        raw,
        path,
        `${path} must be an object.`
      );
      if (typeof raw !== 'object' && typeof raw !== 'function') {
        return;
      }
      const item = raw as Record<string, unknown>;
      if (!cachedHasOwn(cache, item, 'signed', `${path}.signed`)) {
        return;
      }
      if (cachedGet(cache, item, 'signed', `${path}.signed`) !== true) {
        return;
      }
      if (!cachedHasOwn(cache, item, 'collection', `${path}.collection`)) {
        return;
      }
      const id = cachedGet(cache, item, 'id', `${path}.id`);
      const collection = cachedGet(
        cache,
        item,
        'collection',
        `${path}.collection`
      );
      if (ruleCollections.get(id as string) === collection) {
        if (isArr || typeof raw === 'function') {
          // Keep matching array/function declarations so completeness.ts rejects
          // them with KITE_RULES_INVALID just like main.
          filtered.push(raw);
          return;
        }
        const ownRec = Object.create(null) as Record<string, unknown>;
        if (cachedHasOwn(cache, item, 'id', `${path}.id`)) {
          ownRec.id = id;
        }
        ownRec.collection = collection;
        ownRec.signed = true;
        filtered.push(ownRec);
      }
    }
  );
  signed.declarations = filtered;
  return signed as unknown as KiteCompleteness;
}

interface LazyLabelContext {
  getSupport(): IteratedArray<string>;
  getOppose(): IteratedArray<string>;
  getObligationIds(): IteratedArray<string>;
  getRulesCompleteness(): KiteCompletenessRule[];
  getSignedCompleteness(): KiteCompleteness;
  getRequire(): string[];
  hasTriggeredConflict(met: ReadonlySet<string>): boolean;
}

function labelWithContext(
  met: ReadonlySet<string>,
  ctx: LazyLabelContext
): KiteWorldLabel {
  const supportList = ctx.getSupport();
  const support: string[] = [];
  if (supportList.denseValues) {
    const vals = supportList.denseValues;
    for (let k = 0; k < vals.length; k += 1) {
      const id = vals[k];
      if (met.has(id)) support.push(id);
    }
  } else {
    const entries = supportList.entries!;
    for (let k = 0; k < entries.length; k += 1) {
      const id = entries[k].value;
      if (met.has(id)) support.push(id);
    }
  }
  const opposeList = ctx.getOppose();
  const oppose: string[] = [];
  if (opposeList.denseValues) {
    const vals = opposeList.denseValues;
    for (let k = 0; k < vals.length; k += 1) {
      const id = vals[k];
      if (met.has(id)) oppose.push(id);
    }
  } else {
    const entries = opposeList.entries!;
    for (let k = 0; k < entries.length; k += 1) {
      const id = entries[k].value;
      if (met.has(id)) oppose.push(id);
    }
  }
  const obligationIdsList = ctx.getObligationIds();
  const unmet = new Set<string>();
  if (obligationIdsList.denseValues) {
    const vals = obligationIdsList.denseValues;
    for (let k = 0; k < vals.length; k += 1) {
      const id = vals[k];
      if (!met.has(id)) unmet.add(id);
    }
  } else {
    const entries = obligationIdsList.entries!;
    for (let k = 0; k < entries.length; k += 1) {
      const id = entries[k].value;
      if (!met.has(id)) unmet.add(id);
    }
  }
  const typedCompleteness = ctx.getRulesCompleteness();
  const signedCompleteness = ctx.getSignedCompleteness();
  const covered = new Set(
    coveredObligationIds(typedCompleteness, signedCompleteness, unmet)
  );
  const requireIds = ctx.getRequire();
  const openRequire = openRequirementIds(requireIds, met, covered);
  if (oppose.length > 0 && support.length === 0) return 'REFUTED';
  if (openRequire.length > 0) return 'UNDERDETERMINED';
  const paired = ctx.hasTriggeredConflict(met);
  if ((support.length > 0 && oppose.length > 0) || paired) return 'CONFLICTED';
  let hasKnownAbsent = false;
  for (let i = 0; i < requireIds.length; i += 1) {
    const id = requireIds[i];
    if (!met.has(id) && covered.has(id)) {
      hasKnownAbsent = true;
      break;
    }
  }
  if (hasKnownAbsent) return 'REFUTED';
  if (
    support.length > 0 &&
    completenessGapIds(typedCompleteness, signedCompleteness).length > 0
  ) {
    return 'SUPPORTED_OPEN_WORLD';
  }
  if (support.length > 0) return 'SUPPORTED_CLOSED';
  return 'UNDERDETERMINED';
}

function checkConflictValue(
  cache: DerivationReadCache,
  raw: unknown,
  index: number,
  currentMet: ReadonlySet<string>
): boolean {
  const path = `world.rules.conflicts.${index}`;
  requireReadableContainer(raw, path);
  if (!isReadableRecord(raw)) {
    const boxed = Object(raw) as Record<string, unknown>;
    return (
      currentMet.has(boxed.left as string) &&
      currentMet.has(boxed.right as string)
    );
  }
  const left = cachedGet(cache, raw, 'left', `${path}.left`);
  if (!currentMet.has(left as string)) {
    return false;
  }
  const right = cachedGet(cache, raw, 'right', `${path}.right`);
  return currentMet.has(right as string);
}

function createConflictsChecker(
  cache: DerivationReadCache,
  rules: Record<string, unknown>
): (currentMet: ReadonlySet<string>) => boolean {
  let conflictsArr: unknown[] | undefined;

  return (currentMet: ReadonlySet<string>): boolean => {
    if (conflictsArr === undefined) {
      const raw = cachedGet(
        cache,
        rules,
        'conflicts',
        'world.rules.conflicts',
        'world.rules.conflicts must be an array.'
      );
      cachedArrayLength(
        cache,
        raw,
        'world.rules.conflicts',
        'world.rules.conflicts must be an array.'
      );
      conflictsArr = raw as unknown[];
    }
    let matched = false;
    forEachArrayElement(
      cache,
      conflictsArr,
      'world.rules.conflicts',
      'world.rules.conflicts must be an array.',
      (index, raw) => {
        if (checkConflictValue(cache, raw, index, currentMet)) {
          matched = true;
          return false;
        }
        return undefined;
      }
    );
    return matched;
  };
}

export function labelKiteWorld(
  met: ReadonlySet<string>,
  world: KiteWorld
): KiteWorldLabel {
  requireReadableContainer(world, 'world');
  const worldRecord = (
    isReadableRecord(world) ? world : Object(world)
  ) as Record<string, unknown>;
  const cache = createReadCache();
  const rawRules = cachedGet(
    cache,
    worldRecord,
    'rules',
    'world.rules',
    'world.rules must be an object.'
  );
  requireReadableContainer(rawRules, 'world.rules');
  const rules = (
    isReadableRecord(rawRules) ? rawRules : Object(rawRules)
  ) as Record<string, unknown>;
  let supportCache: IteratedArray<string> | undefined;
  let opposeCache: IteratedArray<string> | undefined;
  let obligationIdsCache: IteratedArray<string> | undefined;
  let rulesCompletenessCache: KiteCompletenessRule[] | undefined;
  let signedCompletenessCache: KiteCompleteness | undefined;
  let requireCache: string[] | undefined;
  const hasTriggeredConflict = createConflictsChecker(cache, rules);

  return labelWithContext(met, {
    getSupport() {
      if (supportCache === undefined) {
        const raw = cachedGet(
          cache,
          rules,
          'support',
          'world.rules.support',
          'world.rules.support must be an array.'
        );
        supportCache = collectArrayForIteration(
          cache,
          raw,
          'world.rules.support'
        ) as IteratedArray<string>;
      }
      return supportCache;
    },
    getOppose() {
      if (opposeCache === undefined) {
        const raw = cachedGet(
          cache,
          rules,
          'oppose',
          'world.rules.oppose',
          'world.rules.oppose must be an array.'
        );
        opposeCache = collectArrayForIteration(
          cache,
          raw,
          'world.rules.oppose'
        ) as IteratedArray<string>;
      }
      return opposeCache;
    },
    getObligationIds() {
      if (obligationIdsCache === undefined) {
        const raw = cachedGet(
          cache,
          worldRecord,
          'obligations',
          'world.obligations',
          'world.obligations must be an array.'
        );
        const entries: IteratedEntry<string>[] = [];
        const len = forEachArrayElement(
          cache,
          raw,
          'world.obligations',
          'world.obligations must be an array.',
          (i, item) => {
            const path = `world.obligations.${i}`;
            requireReadableContainer(item, path);
            const id = (
              isReadableRecord(item)
                ? cachedGet(cache, item, 'id', `${path}.id`)
                : (Object(item) as Record<string, unknown>).id
            ) as string;
            entries.push({ index: i, value: id });
          }
        );
        obligationIdsCache = { length: len, entries };
      }
      return obligationIdsCache;
    },
    getRulesCompleteness() {
      if (rulesCompletenessCache === undefined) {
        const raw = cachedGet(
          cache,
          rules,
          'completeness',
          'rules.completeness',
          'Completeness rules must be an array.',
          'KITE_RULES_INVALID'
        );
        rulesCompletenessCache = copyDenseArray(
          cache,
          raw,
          'rules.completeness',
          'Completeness rules must be an array.',
          'KITE_RULES_INVALID'
        ).map((item, i) => normalizeCompletenessRule(cache, item, i));
      }
      return rulesCompletenessCache;
    },
    getSignedCompleteness() {
      if (signedCompletenessCache === undefined) {
        const rawCompleteness = cachedGet(
          cache,
          worldRecord,
          'completeness',
          'world.completeness',
          'world.completeness must be an object.'
        );
        requireReadableContainer(rawCompleteness, 'world.completeness');
        const completeness = (
          isReadableRecord(rawCompleteness)
            ? rawCompleteness
            : Object(rawCompleteness)
        ) as Record<string, unknown>;
        const rawDecls = cachedGet(
          cache,
          completeness,
          'declarations',
          'world.completeness.declarations',
          'world.completeness.declarations must be an array.'
        );
        cachedArrayLength(
          cache,
          rawDecls,
          'world.completeness.declarations',
          'world.completeness.declarations must be an array.'
        );
        signedCompletenessCache = buildSignedCompleteness(
          cache,
          completeness,
          rawDecls as unknown[],
          this.getRulesCompleteness()
        );
      }
      return signedCompletenessCache;
    },
    getRequire() {
      if (requireCache === undefined) {
        const raw = cachedGet(
          cache,
          rules,
          'require',
          'rules.require',
          'Require ids must be an array.',
          'KITE_RULES_INVALID'
        );
        requireCache = copyDenseArray(
          cache,
          raw,
          'rules.require',
          'Require ids must be an array.',
          'KITE_RULES_INVALID'
        ) as string[];
      }
      return requireCache;
    },
    hasTriggeredConflict,
  });
}

export function deriveKiteWorld(world: KiteWorld): KiteDerivation {
  requireReadableContainer(world, 'world');
  const worldRecord = (
    isReadableRecord(world) ? world : Object(world)
  ) as Record<string, unknown>;
  const cache = createReadCache();

  const rawObligationsVal = cachedGet(
    cache,
    worldRecord,
    'obligations',
    'world.obligations',
    'world.obligations must be an array.'
  );

  // Pass 1 (matches main's world.obligations.map(item => item.id).sort()):
  // validate each obligation container and read its id before advancing to the
  // next slot so earlier invalid obligations are never masked by later slots.
  const presentObligations: {
    index: number;
    raw: unknown;
    id: unknown;
  }[] = [];
  const obligationIdsRaw: unknown[] = [];
  const obligationsLength = forEachArrayElement(
    cache,
    rawObligationsVal,
    'world.obligations',
    'world.obligations must be an array.',
    (i, raw) => {
      const path = `world.obligations.${i}`;
      requireReadableContainer(raw, path);
      const id = isReadableRecord(raw)
        ? cachedGet(cache, raw, 'id', `${path}.id`)
        : (Object(raw) as Record<string, unknown>).id;
      presentObligations.push({ index: i, raw, id });
      obligationIdsRaw.push(id);
    }
  );
  const obligationIds = sortLikeMain(obligationIdsRaw) as string[];
  // Preserve main's Array.prototype.map().sort() sparse length in O(1) without
  // pre-allocating or scanning `length` holes (protects against huge sparse arrays).
  if (obligationsLength > obligationIds.length) {
    obligationIds.length = obligationsLength;
  }

  // Pass 2 (matches main's filter(item => item.met).flatMap(item => item.sources)):
  const memoObligations: MemoizedObligation[] = [];
  const metObligations: { index: number; raw: unknown }[] = [];
  for (let k = 0; k < presentObligations.length; k += 1) {
    const { index: i, raw, id } = presentObligations[k];
    const path = `world.obligations.${i}`;
    const met = Boolean(
      isReadableRecord(raw)
        ? cachedGet(cache, raw, 'met', `${path}.met`)
        : (Object(raw) as Record<string, unknown>).met
    );
    memoObligations.push({ index: i, id, met });
    if (met) {
      metObligations.push({ index: i, raw });
    }
  }

  const sourceSet = new Set<unknown>();
  for (let k = 0; k < metObligations.length; k += 1) {
    const { index: i, raw } = metObligations[k];
    const path = `world.obligations.${i}`;
    if (!isReadableRecord(raw)) {
      sourceSet.add(undefined);
      continue;
    }
    const rawSources = cachedGet(cache, raw, 'sources', `${path}.sources`);
    const sourcesIsArray = checkIsArrayOrThrow(
      rawSources,
      `${path}.sources`,
      `${path}.sources must be an array.`
    );
    if (sourcesIsArray) {
      const sources = collectArrayForIteration(
        cache,
        rawSources,
        `${path}.sources`
      );
      if (sources.denseValues) {
        for (let j = 0; j < sources.denseValues.length; j += 1) {
          sourceSet.add(sources.denseValues[j]);
        }
      } else {
        for (let j = 0; j < sources.entries!.length; j += 1) {
          sourceSet.add(sources.entries![j].value);
        }
      }
    } else {
      // flatMap on main appends a non-array value as a single element.
      sourceSet.add(rawSources);
    }
  }
  const sourcePartitions = sortLikeMain([...sourceSet]) as string[];

  const rules = cachedGet(
    cache,
    worldRecord,
    'rules',
    'world.rules',
    'world.rules must be an object.'
  );
  // main reads world.rules.completeness first: primitives and arrays yield
  // undefined there and fail with KITE_RULES_INVALID like main.
  requireReadableContainer(rules, 'world.rules');
  if (!isReadableRecord(rules)) {
    const rawCompleteness = (Object(rules) as Record<string, unknown>)
      .completeness;
    negativeCollections(rawCompleteness as readonly KiteCompletenessRule[]);
    invalidWorld('world.rules must be an object.', 'world.rules');
  }
  const rawRulesCompletenessVal = cachedGet(
    cache,
    rules,
    'completeness',
    'rules.completeness',
    'Completeness rules must be an array.',
    'KITE_RULES_INVALID'
  );
  const rulesCompletenessRaw = copyDenseArray(
    cache,
    rawRulesCompletenessVal,
    'rules.completeness',
    'Completeness rules must be an array.',
    'KITE_RULES_INVALID'
  ).map((item, i) => normalizeCompletenessRule(cache, item, i));
  const collections = negativeCollections(rulesCompletenessRaw);

  const bounds = cachedGet(
    cache,
    worldRecord,
    'bounds',
    'world.bounds',
    'world.bounds must be an object.'
  );
  // main destructures world.bounds: primitives, arrays and functions yield
  // undefined fields and fail with BOUND_EXCEEDED like main.
  requireReadableContainer(bounds, 'world.bounds');
  const boundsRecord = (
    isReadableRecord(bounds) ? bounds : Object(bounds)
  ) as Record<string, unknown>;
  const maxVariants = cachedGet(
    cache,
    boundsRecord,
    'maxVariants',
    'world.bounds.maxVariants'
  );
  const maxCounterfactualChanges = cachedGet(
    cache,
    boundsRecord,
    'maxCounterfactualChanges',
    'world.bounds.maxCounterfactualChanges'
  );
  if (
    typeof maxVariants !== 'number' ||
    !Number.isSafeInteger(maxVariants) ||
    maxVariants < 0 ||
    typeof maxCounterfactualChanges !== 'number' ||
    !Number.isSafeInteger(maxCounterfactualChanges) ||
    maxCounterfactualChanges < 0
  ) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'KITE bounds maxVariants and maxCounterfactualChanges must be non-negative safe integers.',
      'bounds'
    );
  }

  const rawChangesVal = cachedGet(
    cache,
    worldRecord,
    'changes',
    'world.changes',
    'world.changes must be an array.'
  );
  requireReadableContainer(
    rawChangesVal,
    'world.changes',
    'world.changes must be an array.'
  );
  const changesIsArray = checkIsArrayOrThrow(
    rawChangesVal,
    'world.changes',
    'world.changes must be an array.'
  );
  let changesLengthNum: number;
  if (changesIsArray) {
    changesLengthNum = cachedArrayLength(
      cache,
      rawChangesVal,
      'world.changes',
      'world.changes must be an array.'
    );
  } else {
    let rawChangesLength: unknown;
    try {
      rawChangesLength = isReadableRecord(rawChangesVal)
        ? cachedGet(
            cache,
            rawChangesVal,
            'length',
            'world.changes',
            'world.changes must be an array.'
          )
        : (Object(rawChangesVal) as Record<string, unknown>).length;
    } catch (error) {
      if (error instanceof KiteError) throw error;
      invalidWorld('world.changes must be an array.', 'world.changes');
    }
    if (
      typeof rawChangesLength === 'symbol' ||
      typeof rawChangesLength === 'bigint'
    ) {
      invalidWorld('world.changes must be an array.', 'world.changes');
    }
    try {
      changesLengthNum = +(rawChangesLength as number);
    } catch {
      invalidWorld('world.changes must be an array.', 'world.changes');
    }
  }
  const rawChangesArr = rawChangesVal as unknown[];

  let exceedsBound = false;
  try {
    exceedsBound =
      subsetCount(changesLengthNum, maxCounterfactualChanges) > maxVariants;
  } catch (error) {
    if (error instanceof KiteError && error.code === 'BOUND_EXCEEDED') {
      exceedsBound = true;
    } else {
      throw error;
    }
  }
  if (exceedsBound) {
    return {
      verdict: 'BOUND_EXCEEDED',
      baseWorld: null,
      agrees: false,
      witness: null,
      worldsChecked: 0,
      worlds: [],
      invarianceRoot: null,
      negativeCollections: collections,
      obligationIds,
      sourcePartitions,
      variantsChecked: 0,
      counterfactualChanges: 0,
    };
  }

  const base = new Map<string, boolean>();
  let expectedIndex = 0;
  for (let k = 0; k < memoObligations.length; k += 1) {
    const item = memoObligations[k];
    if (item.index !== expectedIndex) {
      // new Map(obligations.map(...)) throws a TypeError on holes on main.
      invalidWorld(
        `world.obligations[${expectedIndex}] must not be a sparse hole.`,
        `world.obligations.${expectedIndex}`
      );
    }
    base.set(item.id as string, item.met);
    expectedIndex += 1;
  }
  if (expectedIndex < obligationsLength) {
    invalidWorld(
      `world.obligations[${expectedIndex}] must not be a sparse hole.`,
      `world.obligations.${expectedIndex}`
    );
  }

  let supportCache: IteratedArray<string> | undefined;
  let opposeCache: IteratedArray<string> | undefined;
  let signedCompletenessCache: KiteCompleteness | undefined;
  let requireCache: string[] | undefined;
  const hasTriggeredConflict = createConflictsChecker(cache, rules);
  const obligationIdsIterated: IteratedArray<string> = {
    length: obligationsLength,
    denseValues: memoObligations.map((item) => item.id as string),
  };

  const labelCtx: LazyLabelContext = {
    getSupport() {
      if (supportCache === undefined) {
        const raw = cachedGet(
          cache,
          rules,
          'support',
          'world.rules.support',
          'world.rules.support must be an array.'
        );
        supportCache = collectArrayForIteration(
          cache,
          raw,
          'world.rules.support'
        ) as IteratedArray<string>;
      }
      return supportCache;
    },
    getOppose() {
      if (opposeCache === undefined) {
        const raw = cachedGet(
          cache,
          rules,
          'oppose',
          'world.rules.oppose',
          'world.rules.oppose must be an array.'
        );
        opposeCache = collectArrayForIteration(
          cache,
          raw,
          'world.rules.oppose'
        ) as IteratedArray<string>;
      }
      return opposeCache;
    },
    getObligationIds() {
      return obligationIdsIterated;
    },
    getRulesCompleteness() {
      return rulesCompletenessRaw;
    },
    getSignedCompleteness() {
      if (signedCompletenessCache === undefined) {
        const rawCompleteness = cachedGet(
          cache,
          worldRecord,
          'completeness',
          'world.completeness',
          'world.completeness must be an object.'
        );
        requireReadableContainer(rawCompleteness, 'world.completeness');
        const completeness = (
          isReadableRecord(rawCompleteness)
            ? rawCompleteness
            : Object(rawCompleteness)
        ) as Record<string, unknown>;
        const rawDecls = cachedGet(
          cache,
          completeness,
          'declarations',
          'world.completeness.declarations',
          'world.completeness.declarations must be an array.'
        );
        cachedArrayLength(
          cache,
          rawDecls,
          'world.completeness.declarations',
          'world.completeness.declarations must be an array.'
        );
        signedCompletenessCache = buildSignedCompleteness(
          cache,
          completeness,
          rawDecls as unknown[],
          this.getRulesCompleteness()
        );
      }
      return signedCompletenessCache;
    },
    getRequire() {
      if (requireCache === undefined) {
        const raw = cachedGet(
          cache,
          rules,
          'require',
          'rules.require',
          'Require ids must be an array.',
          'KITE_RULES_INVALID'
        );
        requireCache = copyDenseArray(
          cache,
          raw,
          'rules.require',
          'Require ids must be an array.',
          'KITE_RULES_INVALID'
        ) as string[];
      }
      return requireCache;
    },
    hasTriggeredConflict,
  };

  const worlds: KiteWorldStep[] = [];
  const limit = Math.min(maxCounterfactualChanges, changesLengthNum);
  // Match main's for (size = 0; size <= limit; size += 1): if limit is NaN or
  // negative (e.g. non-array changes without numeric length), do 0 iterations
  // and defer changes validation to invarianceRoot.
  if (limit >= 0) {
    // Size 0 (base world): label without reading any world.changes elements so
    // rules errors (e.g. rules.require) retain their precedence over changes[i].
    worlds.push({
      changeIds: [],
      label: labelWithContext(new Set(metIds(base)), labelCtx),
    });
    if (limit >= 1) {
      if (!changesIsArray) {
        invalidWorld('world.changes must be an array.', 'world.changes');
      }
      for (let size = 1; size <= limit; size += 1) {
        for (const subsetIndices of indexCombinations(changesLengthNum, size)) {
          const handles = subsetIndices.map((idx) =>
            readChangeHandleAt(cache, rawChangesArr, idx)
          );
          const met = applyCachedChanges(cache, base, handles);
          const changeIds = readCachedChangeIds(cache, handles);
          worlds.push({
            changeIds,
            label: labelWithContext(new Set(metIds(met)), labelCtx),
          });
        }
      }
    }
  }
  const baseWorld = worlds[0]?.label ?? 'UNDERDETERMINED';
  const agrees = worlds.every((step) => step.label === baseWorld);
  const flip = worlds.find((step) => step.label !== baseWorld);
  const witness = flip ? flip.changeIds : null;
  const verdict = scopeVerdict(baseWorld, agrees);

  const stableWorld = wrapForInvariance(cache, world, 'world');

  return {
    verdict,
    baseWorld,
    agrees,
    witness,
    worldsChecked: worlds.length,
    worlds,
    invarianceRoot: invarianceRoot(stableWorld as unknown as KiteWorld),
    negativeCollections: collections,
    obligationIds,
    sourcePartitions,
    variantsChecked: worlds.length,
    counterfactualChanges: witness ? witness.length : 0,
  };
}

export function isKiteVerdict(value: unknown): value is KiteVerdict {
  return (
    typeof value === 'string' &&
    (KITE_VERDICTS as readonly string[]).includes(value)
  );
}

function scopeVerdict(
  base: KiteWorldLabel,
  agrees: boolean
): Exclude<KiteVerdict, 'BOUND_EXCEEDED'> {
  if (agrees && base === 'SUPPORTED_CLOSED') return 'WARRANTED_IN_SCOPE';
  if (agrees && base === 'REFUTED') return 'REFUTED_IN_SCOPE';
  if (!agrees && base === 'SUPPORTED_CLOSED') return 'SUPPORTED_OPEN_WORLD';
  if (!agrees && base === 'REFUTED') return 'UNDERDETERMINED';
  return SCOPE[base];
}

function metIds(met: ReadonlyMap<string, boolean>): string[] {
  return [...met.entries()]
    .filter((entry) => entry[1])
    .map((entry) => entry[0]);
}
