import { types } from 'node:util';
import { floorMicros } from './cover.js';
import { isFrontier } from './graph.js';
import {
  FRONTIERS,
  PROFILES,
  type Bounds,
  type Frontier,
  type Plan,
  type WitnessRecord,
} from './types.js';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ: object = {};

function hasExoticBuiltinBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isAsyncFunction(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {}
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {}
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {}
  }
  return false;
}

const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const REFLECT_OWN_KEYS = Reflect.ownKeys;

function onlyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[]
): boolean {
  try {
    const ownKeys = REFLECT_OWN_KEYS(value);
    const enumKeys = OBJ_KEYS(value);
    if (ownKeys.length !== enumKeys.length) return false;
    return enumKeys.every((key) => allowed.includes(key));
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function integer(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0)
  );
}

function snapshotDenseArray(value: unknown): unknown[] | null {
  try {
    if (!ARRAY_IS_ARRAY(value)) return null;
    const len = value.length;
    if (!integer(len) || len < 0) return null;
    if (
      len > 0 &&
      (!REFLECT_APPLY(HAS_OWN, value, [0]) ||
        !REFLECT_APPLY(HAS_OWN, value, [len - 1]))
    ) {
      return null;
    }
    const out: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, value, [i])) return null;
      out.push(value[i]);
    }
    if (!Object.is(value.length, len)) return null;
    return out;
  } catch {
    return null;
  }
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const maxDay =
    month === 2 ? (isLeap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
  return day <= maxDay;
}

function stringList(value: unknown): string[] | null {
  const arr = snapshotDenseArray(value);
  if (!arr) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item !== 'string' || item.length === 0 || seen.has(item)) {
      return null;
    }
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function validatePlan(input: unknown): Plan | null {
  try {
    if (!isRecord(input)) return null;
    if (
      !onlyKeys(input, [
        'version',
        'anchor',
        'frontierMap',
        'depth',
        'cardinalityBound',
        'coverageMode',
        'requirements',
        'floors',
        'profile',
        'asOf',
        'minAuthority',
        'bounds',
        'lexical',
      ])
    ) {
      return null;
    }
    const version = ownProp(input, 'version');
    const depth = ownProp(input, 'depth');
    const cardinalityBound = ownProp(input, 'cardinalityBound');
    const coverageMode = ownProp(input, 'coverageMode');
    const profile = ownProp(input, 'profile');
    const asOf = ownProp(input, 'asOf');
    const minAuthority = ownProp(input, 'minAuthority');
    if (version !== 1) return null;
    if (!integer(depth) || depth < 0) return null;
    if (!integer(cardinalityBound) || cardinalityBound < 0) return null;
    if (coverageMode !== 'requirements' && coverageMode !== 'nonempty') {
      return null;
    }
    if (
      typeof profile !== 'string' ||
      !(PROFILES as readonly string[]).includes(profile)
    ) {
      return null;
    }
    if (!isValidIsoDate(asOf)) return null;
    if (minAuthority !== null && !integer(minAuthority)) return null;
    const anchor = validateAnchor(ownProp(input, 'anchor'));
    const frontierMap = validateFrontierMap(ownProp(input, 'frontierMap'));
    const requirements = validateFrontierRecord(
      ownProp(input, 'requirements'),
      stringList
    );
    const floors = validateFloors(ownProp(input, 'floors'));
    const bounds = validateBounds(ownProp(input, 'bounds'));
    const lexical = validateLexical(ownProp(input, 'lexical'));
    if (
      !anchor ||
      !frontierMap ||
      !requirements ||
      !floors ||
      !bounds ||
      lexical === undefined
    ) {
      return null;
    }
    for (const frontier of FRONTIERS) {
      if (requirements[frontier].length > bounds.maxRequirementsPerFrontier) {
        return null;
      }
    }
    return {
      version: 1,
      anchor,
      frontierMap,
      depth,
      cardinalityBound,
      coverageMode,
      requirements,
      floors,
      profile: profile as Plan['profile'],
      asOf,
      minAuthority,
      bounds,
      lexical,
    };
  } catch {
    return null;
  }
}

function validateAnchor(input: unknown): Plan['anchor'] | null {
  if (!isRecord(input)) return null;
  const mode = ownProp(input, 'mode');
  if (mode === 'recompute') {
    if (!onlyKeys(input, ['mode', 'procedure'])) return null;
    const procedure = ownProp(input, 'procedure');
    if (procedure !== 'member-id-v1') return null;
    return { mode: 'recompute', procedure };
  }
  if (mode === 'supplied') {
    if (!onlyKeys(input, ['mode', 'witness'])) return null;
    const rawWitness = snapshotDenseArray(ownProp(input, 'witness'));
    if (!rawWitness) return null;
    const witness: WitnessRecord[] = [];
    for (const item of rawWitness) {
      if (!isRecord(item) || !onlyKeys(item, ['nodeId', 'queryTerm'])) {
        return null;
      }
      const nodeId = ownProp(item, 'nodeId');
      if (typeof nodeId !== 'string' || nodeId.length === 0) return null;
      const record: WitnessRecord = { nodeId };
      const queryTerm = ownProp(item, 'queryTerm');
      if (queryTerm !== undefined) {
        if (typeof queryTerm !== 'string') return null;
        record.queryTerm = queryTerm;
      }
      witness.push(record);
    }
    return { mode: 'supplied', witness };
  }
  return null;
}

function validateFrontierMap(input: unknown): Record<string, Frontier> | null {
  if (!isRecord(input)) return null;
  const ownKeys = REFLECT_OWN_KEYS(input);
  const enumKeys = OBJ_KEYS(input);
  if (ownKeys.length !== enumKeys.length) return null;
  const map: Record<string, Frontier> = {};
  for (const symbol of enumKeys) {
    const label = ownProp(input, symbol);
    if (symbol.length === 0 || !isFrontier(label)) return null;
    OBJ_DEFINE_PROPERTY(map, symbol, {
      value: label,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return map;
}

function validateFrontierRecord<T>(
  input: unknown,
  parse: (value: unknown) => T | null
): Record<Frontier, T> | null {
  if (!isRecord(input) || !onlyKeys(input, FRONTIERS)) return null;
  const out = {} as Record<Frontier, T>;
  for (const frontier of FRONTIERS) {
    if (!REFLECT_APPLY(HAS_OWN, input, [frontier])) return null;
    const parsed = parse(input[frontier]);
    if (parsed === null) return null;
    out[frontier] = parsed;
  }
  return out;
}

function validateFloors(input: unknown): Record<Frontier, string> | null {
  return validateFrontierRecord(input, (value) => {
    if (typeof value !== 'string') return null;
    const micros = floorMicros(value);
    if (micros === null || !Number.isSafeInteger(micros)) return null;
    return value;
  });
}

function validateBounds(input: unknown): Bounds | null {
  if (!isRecord(input)) return null;
  const names = [
    'maxAnchorNodes',
    'maxClosureNodes',
    'maxClosureEdges',
    'maxFrontierEvidence',
    'maxRequirementsPerFrontier',
    'maxEvidenceBindings',
    'maxCoverVisits',
  ] as const;
  if (!onlyKeys(input, names)) return null;
  const bounds = {} as Bounds;
  for (const name of names) {
    const val = ownProp(input, name);
    if (!integer(val) || val < 0) return null;
    bounds[name] = val;
  }
  return bounds;
}

function validateLexical(input: unknown): Plan['lexical'] | null | undefined {
  if (input === null) return null;
  if (!isRecord(input) || !onlyKeys(input, ['frontier', 'evidenceIds'])) {
    return undefined;
  }
  const frontier = ownProp(input, 'frontier');
  const rawEvidenceIds = snapshotDenseArray(ownProp(input, 'evidenceIds'));
  if (!isFrontier(frontier) || !rawEvidenceIds) return undefined;
  const evidenceIds: string[] = [];
  for (const id of rawEvidenceIds) {
    if (typeof id !== 'string' || id.length === 0) return undefined;
    evidenceIds.push(id);
  }
  return { frontier, evidenceIds };
}
