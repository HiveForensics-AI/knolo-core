import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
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

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;

function hasExoticBrand(value: object): boolean {
  if (hasBuiltInSlot(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    let cursor: unknown = Object.getPrototypeOf(value);
    while (cursor && typeof cursor === 'object') {
      if (HAS_OWN.call(cursor, Symbol.toStringTag)) return true;
      cursor = Object.getPrototypeOf(cursor);
    }
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function onlyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[]
): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return !hasExoticBrand(value);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  // Date.UTC maps years 0-99 to 1900-1999, so set the year explicitly.
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function integer(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    Number.isSafeInteger(value)
  );
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const len = value.length;
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < len; i += 1) {
    if (value.length !== len) return null;
    if (!HAS_OWN.call(value, i)) return null;
    const item = value[i];
    if (value.length !== len) return null;
    if (typeof item !== 'string' || item.length === 0 || seen.has(item))
      return null;
    seen.add(item);
    out.push(item);
  }
  if (value.length !== len) return null;
  return out;
}

export function validatePlan(input: unknown): Plan | null {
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
  )
    return null;
  if (ownField(input, 'version') !== 1) return null;
  const depth = ownField(input, 'depth');
  if (!integer(depth) || depth < 0) return null;
  const cardinalityBound = ownField(input, 'cardinalityBound');
  if (!integer(cardinalityBound) || cardinalityBound < 0) return null;
  const coverageMode = ownField(input, 'coverageMode');
  if (coverageMode !== 'requirements' && coverageMode !== 'nonempty')
    return null;
  const profile = ownField(input, 'profile');
  if (
    typeof profile !== 'string' ||
    !(PROFILES as readonly string[]).includes(profile)
  )
    return null;
  const asOf = ownField(input, 'asOf');
  if (typeof asOf !== 'string' || !isValidCalendarDate(asOf)) return null;
  const minAuthority = ownField(input, 'minAuthority');
  if (minAuthority !== null && !integer(minAuthority)) return null;
  const anchor = validateAnchor(ownField(input, 'anchor'));
  const frontierMap = validateFrontierMap(ownField(input, 'frontierMap'));
  const requirements = validateFrontierRecord(
    ownField(input, 'requirements'),
    stringList
  );
  const floors = validateFloors(ownField(input, 'floors'));
  const bounds = validateBounds(ownField(input, 'bounds'));
  const lexical = validateLexical(ownField(input, 'lexical'));
  if (
    !anchor ||
    !frontierMap ||
    !requirements ||
    !floors ||
    !bounds ||
    lexical === undefined
  )
    return null;
  for (const frontier of FRONTIERS) {
    if (requirements[frontier].length > bounds.maxRequirementsPerFrontier)
      return null;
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
    minAuthority: minAuthority as number | null,
    bounds,
    lexical,
  };
}

function validateAnchor(input: unknown): Plan['anchor'] | null {
  if (!isRecord(input)) return null;
  const mode = ownField(input, 'mode');
  if (mode === 'recompute') {
    if (!onlyKeys(input, ['mode', 'procedure'])) return null;
    const procedure = ownField(input, 'procedure');
    if (procedure !== 'member-id-v1') return null;
    return { mode: 'recompute', procedure };
  }
  if (mode === 'supplied') {
    const rawWitness = ownField(input, 'witness');
    if (!onlyKeys(input, ['mode', 'witness']) || !Array.isArray(rawWitness))
      return null;
    const len = rawWitness.length;
    const witness: WitnessRecord[] = [];
    for (let i = 0; i < len; i += 1) {
      if (rawWitness.length !== len) return null;
      if (!HAS_OWN.call(rawWitness, i)) return null;
      const item = rawWitness[i];
      if (rawWitness.length !== len) return null;
      if (!isRecord(item) || !onlyKeys(item, ['nodeId', 'queryTerm']))
        return null;
      const nodeId = ownField(item, 'nodeId');
      if (typeof nodeId !== 'string' || nodeId.length === 0) return null;
      const record: WitnessRecord = { nodeId };
      const queryTerm = ownField(item, 'queryTerm');
      if (queryTerm !== undefined) {
        if (typeof queryTerm !== 'string') return null;
        record.queryTerm = queryTerm;
      }
      witness.push(record);
    }
    if (rawWitness.length !== len) return null;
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

function validateFrontierRecord<T>(
  input: unknown,
  parse: (value: unknown) => T | null
): Record<Frontier, T> | null {
  if (!isRecord(input) || !onlyKeys(input, FRONTIERS)) return null;
  const out = {} as Record<Frontier, T>;
  for (const frontier of FRONTIERS) {
    if (!HAS_OWN.call(input, frontier)) return null;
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
    const value = ownField(input, name);
    if (!integer(value) || value < 0) return null;
    bounds[name] = value;
  }
  return bounds;
}

function validateLexical(input: unknown): Plan['lexical'] | null | undefined {
  if (input === null) return null;
  if (!isRecord(input) || !onlyKeys(input, ['frontier', 'evidenceIds']))
    return undefined;
  const frontier = ownField(input, 'frontier');
  const rawIds = ownField(input, 'evidenceIds');
  if (!isFrontier(frontier) || !Array.isArray(rawIds)) return undefined;
  const len = rawIds.length;
  const evidenceIds: string[] = [];
  for (let i = 0; i < len; i += 1) {
    if (rawIds.length !== len) return undefined;
    if (!HAS_OWN.call(rawIds, i)) return undefined;
    const id = rawIds[i];
    if (rawIds.length !== len) return undefined;
    if (typeof id !== 'string' || id.length === 0) return undefined;
    evidenceIds.push(id);
  }
  if (rawIds.length !== len) return undefined;
  return { frontier, evidenceIds };
}
