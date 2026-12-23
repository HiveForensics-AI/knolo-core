import { floorMicros } from './cover.js';
import { isFrontier } from './graph.js';
import { FRONTIERS, PROFILES, type Bounds, type Frontier, type Plan, type WitnessRecord } from './types.js';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAKREF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = (): void => {};

function hasExoticBuiltinBrand(value: object): boolean {
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [FINALIZATION_SENTINEL]);
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // Not a Promise.
  }
  return false;
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    if (hasExoticBuiltinBrand(value)) return false;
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

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function snapshotDenseArray(value: unknown): unknown[] | null {
  try {
    if (!ARRAY_IS_ARRAY(value)) return null;
    const len = value.length;
    const out = new Array<unknown>(len);
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, value, [i])) return null;
      out[i] = value[i];
    }
    if (value.length !== len) return null;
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

function integer(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0)
  );
}

function stringList(value: unknown): string[] | null {
  const arr = snapshotDenseArray(value);
  if (!arr) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item !== 'string' || item.length === 0 || seen.has(item)) return null;
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function validatePlan(input: unknown): Plan | null {
  if (!isRecord(input)) return null;
  if (!onlyKeys(input, [
    'version', 'anchor', 'frontierMap', 'depth', 'cardinalityBound', 'coverageMode',
    'requirements', 'floors', 'profile', 'asOf', 'minAuthority', 'bounds', 'lexical',
  ])) return null;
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
  if (coverageMode !== 'requirements' && coverageMode !== 'nonempty') return null;
  if (typeof profile !== 'string' || !(PROFILES as readonly string[]).includes(profile)) return null;
  if (!isValidIsoDate(asOf)) return null;
  if (minAuthority !== null && !integer(minAuthority)) return null;
  const anchor = validateAnchor(ownProp(input, 'anchor'));
  const frontierMap = validateFrontierMap(ownProp(input, 'frontierMap'));
  const requirements = validateFrontierRecord(ownProp(input, 'requirements'), stringList);
  const floors = validateFloors(ownProp(input, 'floors'));
  const bounds = validateBounds(ownProp(input, 'bounds'));
  const lexical = validateLexical(ownProp(input, 'lexical'));
  if (!anchor || !frontierMap || !requirements || !floors || !bounds || lexical === undefined) return null;
  for (const frontier of FRONTIERS) {
    if (requirements[frontier].length > bounds.maxRequirementsPerFrontier) return null;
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
      if (!isRecord(item) || !onlyKeys(item, ['nodeId', 'queryTerm'])) return null;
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
  const map: Record<string, Frontier> = {};
  for (const [symbol, label] of Object.entries(input)) {
    if (symbol.length === 0 || !isFrontier(label)) return null;
    map[symbol] = label;
  }
  return map;
}

function validateFrontierRecord<T>(input: unknown, parse: (value: unknown) => T | null): Record<Frontier, T> | null {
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
    if (typeof value !== 'string' || floorMicros(value) === null) return null;
    return value;
  });
}

function validateBounds(input: unknown): Bounds | null {
  if (!isRecord(input)) return null;
  const names = [
    'maxAnchorNodes', 'maxClosureNodes', 'maxClosureEdges', 'maxFrontierEvidence',
    'maxRequirementsPerFrontier', 'maxEvidenceBindings', 'maxCoverVisits',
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
  if (!isRecord(input) || !onlyKeys(input, ['frontier', 'evidenceIds'])) return undefined;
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
