import { KiteError } from './errors.js';
import {
  KITE_CHANGE_KINDS,
  KITE_CHANGES_FORMAT,
  KITE_COMPLETENESS_FORMAT,
  KITE_DELTA_FORMAT,
  KITE_RULES_FORMAT,
  type KiteChange,
  type KiteChangeSet,
  type KiteCompleteness,
  type KiteCompletenessRule,
  type KiteContract,
  type KiteDelta,
  type KiteRules,
} from './types.js';

const ID = /^[a-z][a-z0-9-]{0,63}$/;
const COLLECTION = /^[a-z][a-z0-9-]{0,63}$/;
const ASOF = /^(?:[0-9]{4})-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])$/u;
const DIGEST = /^sha256-[0-9a-f]{64}$/u;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function knownObligationIds(contract: unknown): Set<string> {
  const record = objectRecord(contract, 'contract', 'KITE_RULES_INVALID');
  const rawObligations = hasOwn(record, 'obligations')
    ? record.obligations
    : undefined;
  if (!Array.isArray(rawObligations)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Contract obligations must be an array.',
      'contract.obligations'
    );
  }
  const known = new Set<string>();
  const length = rawObligations.length;
  for (let index = 0; index < length; index += 1) {
    const path = `contract.obligations.${index}`;
    if (!hasOwn(rawObligations, index)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Contract obligation must be an object with an own id.',
        path
      );
    }
    const item = objectRecord(
      rawObligations[index],
      path,
      'KITE_RULES_INVALID'
    );
    const id = hasOwn(item, 'id') ? item.id : undefined;
    if (typeof id !== 'string' || id.length === 0) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Contract obligation id must be a non-empty string.',
        `${path}.id`
      );
    }
    known.add(id);
  }
  return known;
}

function completenessRulesById(
  rules: unknown
): Map<string, { id: string; collection: string }> {
  const record = objectRecord(rules, 'rules', 'KITE_RULES_INVALID');
  const rawRules = hasOwn(record, 'completeness')
    ? record.completeness
    : undefined;
  if (!Array.isArray(rawRules)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Rules completeness must be an array.',
      'rules.completeness'
    );
  }
  const byId = new Map<string, { id: string; collection: string }>();
  const length = rawRules.length;
  for (let index = 0; index < length; index += 1) {
    const path = `rules.completeness.${index}`;
    if (!hasOwn(rawRules, index)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness rule must be an object.',
        path
      );
    }
    const item = objectRecord(rawRules[index], path, 'KITE_RULES_INVALID');
    const id = hasOwn(item, 'id') ? item.id : undefined;
    const collection = hasOwn(item, 'collection') ? item.collection : undefined;
    if (typeof id !== 'string' || id.length === 0 || byId.has(id)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness rule id must be a unique non-empty string.',
        `${path}.id`
      );
    }
    if (typeof collection !== 'string') {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness rule collection must be a string.',
        `${path}.collection`
      );
    }
    byId.set(id, { id, collection });
  }
  return byId;
}

export function parseKiteRules(
  input: unknown,
  contract: KiteContract
): KiteRules {
  const known = knownObligationIds(contract);
  const record = objectKeys(
    input,
    [
      'completeness',
      'conflicts',
      'format',
      'oppose',
      'proposition',
      'require',
      'support',
    ],
    'Rules fields must be format, proposition, support, oppose, require, conflicts, and completeness.',
    'rules',
    'KITE_RULES_INVALID'
  );
  if (record.format !== KITE_RULES_FORMAT) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Rules format is not knolo-kite-rules-1.',
      'rules.format'
    );
  }
  const proposition = normalizeProposition(record.proposition);
  const support = idList(record.support, 'rules.support', known);
  const oppose = idList(record.oppose, 'rules.oppose', known);
  const require = idList(record.require, 'rules.require', known);
  const conflicts = conflictsOf(record.conflicts, known);
  const completeness = completenessRules(record.completeness, known);
  return {
    format: KITE_RULES_FORMAT,
    proposition,
    support,
    oppose,
    require,
    conflicts,
    completeness,
  };
}

export function parseKiteCompleteness(
  input: unknown,
  rules: KiteRules
): KiteCompleteness {
  const byId = completenessRulesById(rules);
  if (input === undefined) {
    return { format: KITE_COMPLETENESS_FORMAT, declarations: [] };
  }
  const record = objectKeys(
    input,
    ['declarations', 'format'],
    'Completeness fields must be format and declarations.',
    'completeness',
    'KITE_RULES_INVALID'
  );
  if (record.format !== KITE_COMPLETENESS_FORMAT) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness format is not knolo-kite-completeness-1.',
      'completeness.format'
    );
  }
  const rawDeclarations = record.declarations;
  if (!Array.isArray(rawDeclarations)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness declarations must be an array.',
      'completeness.declarations'
    );
  }
  const seen = new Set<string>();
  const declarations: KiteCompleteness['declarations'] = [];
  const length = rawDeclarations.length;
  for (let index = 0; index < length; index += 1) {
    const path = `completeness.declarations.${index}`;
    if (!hasOwn(rawDeclarations, index)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A declaration must have id, collection, and signed.',
        path
      );
    }
    const item = rawDeclarations[index];
    const row = objectKeys(
      item,
      ['collection', 'id', 'signed'],
      'A declaration must have id, collection, and signed.',
      path,
      'KITE_RULES_INVALID'
    );
    const id = row.id;
    if (typeof id !== 'string' || !byId.has(id) || seen.has(id)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A declaration must name one completeness rule once.',
        `${path}.id`
      );
    }
    const rule = byId.get(id);
    if (!rule || row.collection !== rule.collection || row.signed !== true) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A declaration must repeat the rule collection and be signed.',
        path
      );
    }
    seen.add(id);
    declarations.push({
      id,
      collection: rule.collection,
      signed: true as const,
    });
  }
  declarations.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { format: KITE_COMPLETENESS_FORMAT, declarations };
}

export function parseKiteChanges(
  input: unknown,
  contract: KiteContract
): KiteChangeSet {
  const known = knownObligationIds(contract);
  if (input === undefined) {
    return { format: KITE_CHANGES_FORMAT, changes: [] };
  }
  const record = objectKeys(
    input,
    ['changes', 'format'],
    'Changes fields must be format and changes.',
    'changes',
    'KITE_RULES_INVALID'
  );
  if (record.format !== KITE_CHANGES_FORMAT) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Changes format is not knolo-kite-changes-1.',
      'changes.format'
    );
  }
  const rawChanges = record.changes;
  if (!Array.isArray(rawChanges)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Changes must be an array.',
      'changes.changes'
    );
  }
  const seen = new Set<string>();
  const changes: KiteChange[] = [];
  const length = rawChanges.length;
  for (let index = 0; index < length; index += 1) {
    if (!hasOwn(rawChanges, index)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A change must have id, kind, and obligationId.',
        `changes.changes.${index}`
      );
    }
    changes.push(parseChange(rawChanges[index], index, known, seen));
  }
  changes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { format: KITE_CHANGES_FORMAT, changes };
}

export function parseKiteDelta(input: unknown): KiteDelta {
  const record = objectKeys(
    input,
    [
      'changedObligationIds',
      'format',
      'fromStateRoot',
      'insertedCollections',
      'retractedSources',
      'toStateRoot',
    ],
    'Delta fields are format, fromStateRoot, toStateRoot, retractedSources, insertedCollections, and changedObligationIds.',
    'delta',
    'KITE_DELTA_INVALID'
  );
  if (record.format !== KITE_DELTA_FORMAT) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta format is not knolo-kite-delta-1.',
      'delta.format'
    );
  }
  return {
    format: KITE_DELTA_FORMAT,
    fromStateRoot: digestField(record.fromStateRoot, 'delta.fromStateRoot'),
    toStateRoot: digestField(record.toStateRoot, 'delta.toStateRoot'),
    retractedSources: stringList(
      record.retractedSources,
      'delta.retractedSources',
      'KITE_DELTA_INVALID'
    ),
    insertedCollections: tokenList(
      record.insertedCollections,
      'delta.insertedCollections',
      'KITE_DELTA_INVALID'
    ),
    changedObligationIds: tokenList(
      record.changedObligationIds,
      'delta.changedObligationIds',
      'KITE_DELTA_INVALID'
    ),
  };
}

export function parseAsOf(input: unknown): string | null {
  if (input === undefined || input === null) return null;
  if (typeof input !== 'string' || !ASOF.test(input)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'asOf must be a YYYY-MM-DD date.',
      'asOf'
    );
  }
  const year = Number(input.slice(0, 4));
  const month = Number(input.slice(5, 7));
  const day = Number(input.slice(8, 10));
  const check = new Date(0);
  check.setUTCFullYear(year, month - 1, day);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'asOf must be a valid calendar YYYY-MM-DD date.',
      'asOf'
    );
  }
  return input;
}

export function parseSemanticRoot(graph: unknown): string | null {
  if (graph === undefined) return null;
  const value = decodeGraph(graph);
  const record = objectRecord(value, 'graph', 'KITE_GRAPH_INVALID');
  const root = Object.prototype.hasOwnProperty.call(record, 'semanticRoot')
    ? record.semanticRoot
    : undefined;
  if (typeof root !== 'string' || !DIGEST.test(root)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      'Graph semanticRoot must be a sha256 digest.',
      'graph.semanticRoot'
    );
  }
  return root;
}

function parseChange(
  input: unknown,
  index: number,
  known: Set<string>,
  seen: Set<string>
): KiteChange {
  const path = `changes.changes.${index}`;
  const record = objectKeys(
    input,
    ['id', 'kind', 'obligationId'],
    'A change must have id, kind, and obligationId.',
    path,
    'KITE_RULES_INVALID'
  );
  if (
    typeof record.id !== 'string' ||
    !ID.test(record.id) ||
    seen.has(record.id)
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Change id must be a short unique token.',
      `${path}.id`
    );
  }
  if (
    typeof record.kind !== 'string' ||
    !(KITE_CHANGE_KINDS as readonly string[]).includes(record.kind)
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Change kind must be retract, amend, or conflict.',
      `${path}.kind`
    );
  }
  if (
    typeof record.obligationId !== 'string' ||
    !known.has(record.obligationId)
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'A change must name an obligation in the contract.',
      `${path}.obligationId`
    );
  }
  seen.add(record.id);
  return {
    id: record.id,
    kind: record.kind as KiteChange['kind'],
    obligationId: record.obligationId,
  };
}

function completenessRules(
  input: unknown,
  known: Set<string>
): KiteCompletenessRule[] {
  if (!Array.isArray(input)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Rules completeness must be an array.',
      'rules.completeness'
    );
  }
  const seen = new Set<string>();
  const rules: KiteCompletenessRule[] = [];
  for (let index = 0; index < input.length; index += 1) {
    const path = `rules.completeness.${index}`;
    if (!Object.prototype.hasOwnProperty.call(input, index)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A completeness rule must have id, collection, and obligationId.',
        path
      );
    }
    const item = input[index];
    const record = objectKeys(
      item,
      ['collection', 'id', 'obligationId'],
      'A completeness rule must have id, collection, and obligationId.',
      path,
      'KITE_RULES_INVALID'
    );
    if (
      typeof record.id !== 'string' ||
      !ID.test(record.id) ||
      seen.has(record.id)
    ) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness id must be a short unique token.',
        `${path}.id`
      );
    }
    if (
      typeof record.collection !== 'string' ||
      !COLLECTION.test(record.collection)
    ) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness collection must be a short token.',
        `${path}.collection`
      );
    }
    if (
      typeof record.obligationId !== 'string' ||
      !known.has(record.obligationId)
    ) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness must name an obligation in the contract.',
        `${path}.obligationId`
      );
    }
    seen.add(record.id);
    rules.push({
      id: record.id,
      collection: record.collection,
      obligationId: record.obligationId,
    });
  }
  rules.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return rules;
}

function conflictsOf(
  input: unknown,
  known: Set<string>
): { left: string; right: string }[] {
  if (!Array.isArray(input)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Rules conflicts must be an array.',
      'rules.conflicts'
    );
  }
  const seen = new Set<string>();
  const conflicts: { left: string; right: string }[] = [];
  for (let index = 0; index < input.length; index += 1) {
    const path = `rules.conflicts.${index}`;
    if (!Object.prototype.hasOwnProperty.call(input, index)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A conflict must have left and right.',
        path
      );
    }
    const item = input[index];
    const record = objectKeys(
      item,
      ['left', 'right'],
      'A conflict must have left and right.',
      path,
      'KITE_RULES_INVALID'
    );
    if (
      typeof record.left !== 'string' ||
      typeof record.right !== 'string' ||
      !known.has(record.left) ||
      !known.has(record.right) ||
      record.left === record.right
    ) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A conflict must name two different obligations.',
        path
      );
    }
    const key = `${record.left.length}:${record.left}\0${record.right}`;
    if (seen.has(key)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Conflict pairs must be unique.',
        path
      );
    }
    seen.add(key);
    conflicts.push({ left: record.left, right: record.right });
  }
  conflicts.sort((a, b) =>
    a.left === b.left
      ? a.right < b.right
        ? -1
        : a.right > b.right
          ? 1
          : 0
      : a.left < b.left
        ? -1
        : 1
  );
  return conflicts;
}

function idList(input: unknown, path: string, known: Set<string>): string[] {
  return tokenList(input, path, 'KITE_RULES_INVALID').map((id) => {
    if (!known.has(id)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A rule id must name an obligation in the contract.',
        path
      );
    }
    return id;
  });
}

function tokenList(
  input: unknown,
  path: string,
  code: 'KITE_RULES_INVALID' | 'KITE_DELTA_INVALID'
): string[] {
  if (!Array.isArray(input)) {
    throw new KiteError(code, 'Expected an array of tokens.', path);
  }
  const seen = new Set<string>();
  const values: string[] = [];
  for (let index = 0; index < input.length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(input, index)) {
      throw new KiteError(code, 'Tokens must be short and unique.', path);
    }
    const item = input[index];
    if (typeof item !== 'string' || !ID.test(item) || seen.has(item)) {
      throw new KiteError(code, 'Tokens must be short and unique.', path);
    }
    seen.add(item);
    values.push(item);
  }
  values.sort();
  return values;
}

function stringList(
  input: unknown,
  path: string,
  code: 'KITE_DELTA_INVALID'
): string[] {
  if (!Array.isArray(input)) {
    throw new KiteError(code, 'Expected an array of strings.', path);
  }
  const seen = new Set<string>();
  const values: string[] = [];
  for (let index = 0; index < input.length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(input, index)) {
      throw new KiteError(code, 'Source names must be short and unique.', path);
    }
    const item = input[index];
    if (
      typeof item !== 'string' ||
      item.length === 0 ||
      item.length > 200 ||
      seen.has(item)
    ) {
      throw new KiteError(code, 'Source names must be short and unique.', path);
    }
    seen.add(item);
    values.push(item);
  }
  values.sort();
  return values;
}

function normalizeProposition(input: unknown): string {
  if (typeof input !== 'string') {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Proposition must be a string.',
      'rules.proposition'
    );
  }
  const proposition = input.trim().replace(/\s+/gu, ' ');
  if (!proposition || proposition.length > 200) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Proposition must be 1 to 200 characters.',
      'rules.proposition'
    );
  }
  return proposition;
}

function digestField(input: unknown, path: string): string {
  if (typeof input !== 'string' || !DIGEST.test(input)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'State root must be a sha256 digest.',
      path
    );
  }
  return input;
}

function objectKeys(
  input: unknown,
  expected: readonly string[],
  message: string,
  path: string,
  code: 'KITE_RULES_INVALID' | 'KITE_DELTA_INVALID'
): Record<string, unknown> {
  const record = objectRecord(input, path, code);
  const keys = Object.keys(record).sort();
  if (
    keys.length !== expected.length ||
    !expected.every((key, index) => keys[index] === key)
  ) {
    throw new KiteError(code, message, path);
  }
  const snapshot: Record<string, unknown> = Object.create(null);
  for (const key of expected) {
    snapshot[key] = record[key];
  }
  return snapshot;
}


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function objectRecord(
  input: unknown,
  path: string,
  code: 'KITE_RULES_INVALID' | 'KITE_DELTA_INVALID' | 'KITE_GRAPH_INVALID'
): Record<string, unknown> {
  if (!input || typeof input !== 'object') {
    throw new KiteError(code, 'Expected an object.', path);
  }
  try {
    if (Array.isArray(input) || hasExoticBrand(input)) {
      throw new KiteError(code, 'Expected an object.', path);
    }
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(code, 'Expected an object.', path);
  }
  return input as Record<string, unknown>;
}

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (!ArrayBuffer.isView(value) || !TYPED_ARRAY_TAG_GETTER) return false;
  try {
    return TYPED_ARRAY_TAG_GETTER.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (!buffer || typeof buffer !== 'object') {
    return false;
  }
  if (ARRAY_BUFFER_DETACHED_GETTER) {
    try {
      return ARRAY_BUFFER_DETACHED_GETTER.call(buffer) === true;
    } catch {
      return false;
    }
  }
  try {
    new DataView(buffer as ArrayBufferLike);
    return false;
  } catch {
    return true;
  }
}

function decodeGraph(graph: unknown): unknown {
  if (typeof graph === 'string') return parseJson(graph, 'graph');
  if (isUint8ArrayLike(graph)) {
    return parseJson(decodeGraphBytes(graph), 'graph');
  }
  return graph;
}

function decodeGraphBytes(bytes: Uint8Array): string {
  let copy: Uint8Array;
  try {
    const backingBuffer = TYPED_ARRAY_BUFFER_GETTER
      ? TYPED_ARRAY_BUFFER_GETTER.call(bytes)
      : bytes.buffer;
    if (isDetachedArrayBuffer(backingBuffer)) {
      throw new TypeError('Graph byte buffer is detached.');
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(bytes))
      : bytes.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(bytes))
      : bytes.byteLength;
    copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(backingBuffer, byteOffset, byteLength));
  } catch (error) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      'Graph bytes could not be read.',
      'graph',
      error
    );
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(copy);
  } catch (error) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      'Graph bytes are not valid UTF-8.',
      'graph',
      error
    );
  }
}

function parseJson(text: string, path: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      error instanceof Error ? error.message : 'Graph JSON is invalid.',
      path,
      error
    );
  }
}
