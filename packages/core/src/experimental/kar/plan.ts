import { floorMicros } from './cover.js';
import { isFrontier } from './graph.js';
import { memberPath } from './problem_text.js';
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
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const NOOP = () => {};

function hasExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    // not a Date
  }
  if (REGEXP_SOURCE) {
    try {
      REGEXP_SOURCE.call(value);
      return true;
    } catch {
      // not a RegExp
    }
  }
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {
      // not a Map
    }
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    WEAK_MAP_HAS.call(value as WeakMap<object, unknown>, value);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    WEAK_SET_HAS.call(value as WeakSet<object>, value);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    // not a Promise
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Boolean
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed String
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Symbol
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      // not a boxed BigInt
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      // not a FinalizationRegistry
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

const PLAN_FIELDS = [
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
] as const;

const BOUND_NAMES = [
  'maxAnchorNodes',
  'maxClosureNodes',
  'maxClosureEdges',
  'maxFrontierEvidence',
  'maxRequirementsPerFrontier',
  'maxEvidenceBindings',
  'maxCoverVisits',
] as const;

export function validatePlan(input: unknown): Plan | null {
  if (!isRecord(input)) return null;
  if (!onlyKeys(input, PLAN_FIELDS)) return null;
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
  if (!onlyKeys(input, BOUND_NAMES)) return null;
  const bounds = {} as Bounds;
  for (const name of BOUND_NAMES) {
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

export type PlanProblem = { path: string; message: string };

const MAX_PLAN_PROBLEMS = 20;

/**
 * Names the fields that keep a value from being a KAR plan. validatePlan
 * decides; this only finds the words, so an empty list does not mean valid.
 */
export function describePlanProblems(input: unknown): PlanProblem[] {
  const problems: PlanProblem[] = [];
  try {
    collectPlanProblems(input, (path, message) => {
      problems.push({ path, message });
      if (problems.length === MAX_PLAN_PROBLEMS) throw new Error('enough');
    });
  } catch {
    // The list is full, or a field cannot be read. The plan is refused already.
  }
  return problems;
}

/** `report` throws when the list is full, so a long list ends the walk. */
function collectPlanProblems(
  plan: unknown,
  report: (path: string, message: string) => void
): void {
  /** Reads a field once, and reports it when `accepts` refuses the value. */
  function read(
    record: Record<string, unknown>,
    prefix: string,
    name: string,
    accepts: (value: unknown) => boolean,
    expected: string
  ): unknown {
    const path = `${prefix}${name}`;
    const value = ownField(record, name);
    if (!accepts(value)) {
      const missing = value === undefined ? 'is missing. It ' : '';
      report(path, `${path} ${missing}must be ${expected}.`);
    }
    return value;
  }
  function refuseOthers(
    record: Record<string, unknown>,
    prefix: string,
    names: readonly string[]
  ): void {
    for (const key of Object.keys(record)) {
      if (names.includes(key)) continue;
      const path = memberPath(prefix.slice(0, -1), key);
      report(path, `${path} is not a field of a KAR plan.`);
    }
  }
  const isCount = (value: unknown) => integer(value) && value >= 0;
  const isText = (value: unknown) =>
    typeof value === 'string' && value.length > 0;
  const isTextList = (value: unknown) => {
    if (!Array.isArray(value)) return false;
    // Not every(), which skips holes, and not Array.from(), which fills them.
    const length = value.length;
    for (let index = 0; index < length; index += 1)
      if (value.length !== length || !isText(value[index])) return false;
    return true;
  };
  const count = `a whole number from 0 to ${Number.MAX_SAFE_INTEGER}`;
  const eachFrontier = `for each of ${FRONTIERS.join(', ')}`;

  if (!isRecord(plan)) {
    report('', 'A KAR plan must be a plain object.');
    return;
  }
  refuseOthers(plan, '', PLAN_FIELDS);
  read(plan, '', 'version', (value) => value === 1, '1');

  const anchor = read(plan, '', 'anchor', isRecord, 'an object with a mode');
  if (isRecord(anchor)) {
    const mode = read(
      anchor,
      'anchor.',
      'mode',
      (value) => value === 'supplied' || value === 'recompute',
      '"supplied" or "recompute"'
    );
    if (mode === 'recompute') {
      refuseOthers(anchor, 'anchor.', ['mode', 'procedure']);
      read(
        anchor,
        'anchor.',
        'procedure',
        (value) => value === 'member-id-v1',
        '"member-id-v1"'
      );
    } else if (mode === 'supplied') {
      refuseOthers(anchor, 'anchor.', ['mode', 'witness']);
      const row = 'an object with a nodeId';
      const witness = read(
        anchor,
        'anchor.',
        'witness',
        Array.isArray,
        `a list, and each entry ${row}`
      );
      const length = Array.isArray(witness) ? witness.length : 0;
      for (let index = 0; index < length; index += 1) {
        const path = `anchor.witness[${index}]`;
        const item: unknown = (witness as unknown[])[index];
        // isRecord() is slow, and validatePlan may not have come this far.
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          report(path, `${path} must be ${row}.`);
          continue;
        }
        const entry = item as Record<string, unknown>;
        refuseOthers(entry, `${path}.`, ['nodeId', 'queryTerm']);
        read(entry, `${path}.`, 'nodeId', isText, 'a non-empty string');
        read(
          entry,
          `${path}.`,
          'queryTerm',
          (value) => value === undefined || typeof value === 'string',
          'a string'
        );
      }
    }
  }

  const frontierMap = read(
    plan,
    '',
    'frontierMap',
    isRecord,
    'an object from relation names to frontiers'
  );
  if (isRecord(frontierMap)) {
    for (const [symbol, label] of Object.entries(frontierMap)) {
      const path = memberPath('frontierMap', symbol);
      if (symbol.length === 0) {
        report('frontierMap', 'frontierMap has an empty relation name.');
      } else if (!isFrontier(label)) {
        report(path, `${path} must be one of ${FRONTIERS.join(', ')}.`);
      }
    }
  }

  read(plan, '', 'depth', isCount, count);
  read(plan, '', 'cardinalityBound', isCount, count);
  read(
    plan,
    '',
    'coverageMode',
    (value) => value === 'requirements' || value === 'nonempty',
    '"requirements" or "nonempty"'
  );

  const requirements = read(
    plan,
    '',
    'requirements',
    isRecord,
    `an object with a list ${eachFrontier}`
  );
  const lengths = new Map<Frontier, number>();
  if (isRecord(requirements)) {
    refuseOthers(requirements, 'requirements.', FRONTIERS);
    for (const frontier of FRONTIERS) {
      const list = read(
        requirements,
        'requirements.',
        frontier,
        (value) => stringList(value) !== null,
        'a list of non-empty strings without duplicates'
      );
      if (Array.isArray(list)) lengths.set(frontier, list.length);
    }
  }

  const floor = 'a decimal string such as "1" or "0.5"';
  const floors = read(
    plan,
    '',
    'floors',
    isRecord,
    `an object with ${floor} ${eachFrontier}`
  );
  if (isRecord(floors)) {
    refuseOthers(floors, 'floors.', FRONTIERS);
    for (const frontier of FRONTIERS) {
      read(
        floors,
        'floors.',
        frontier,
        (value) => typeof value === 'string' && floorMicros(value) !== null,
        `${floor}, with at most 6 decimals`
      );
    }
  }

  read(
    plan,
    '',
    'profile',
    (value) => (PROFILES as readonly unknown[]).includes(value),
    `one of ${PROFILES.join(', ')}`
  );
  read(
    plan,
    '',
    'asOf',
    (value) => typeof value === 'string' && isValidCalendarDate(value),
    'a calendar date as YYYY-MM-DD'
  );
  read(
    plan,
    '',
    'minAuthority',
    (value) => value === null || integer(value),
    `a whole number from -${Number.MAX_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER}, or null`
  );

  const bounds = read(plan, '', 'bounds', isRecord, 'an object with the caps');
  if (isRecord(bounds)) {
    refuseOthers(bounds, 'bounds.', BOUND_NAMES);
    for (const name of BOUND_NAMES) {
      const cap = read(bounds, 'bounds.', name, isCount, count);
      if (name !== 'maxRequirementsPerFrontier' || !integer(cap) || cap < 0)
        continue;
      for (const [frontier, length] of lengths) {
        if (length <= cap) continue;
        const path = `requirements.${frontier}`;
        report(
          path,
          `${path} has ${length} entries, and bounds.${name} is ${cap}.`
        );
      }
    }
  }

  const lexical = read(
    plan,
    '',
    'lexical',
    (value) => value === null || isRecord(value),
    'null, or an object with frontier and evidenceIds'
  );
  if (isRecord(lexical)) {
    refuseOthers(lexical, 'lexical.', ['frontier', 'evidenceIds']);
    read(
      lexical,
      'lexical.',
      'frontier',
      isFrontier,
      `one of ${FRONTIERS.join(', ')}`
    );
    read(
      lexical,
      'lexical.',
      'evidenceIds',
      isTextList,
      'a list of non-empty strings'
    );
  }
}
