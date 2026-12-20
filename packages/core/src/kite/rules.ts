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
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

/**
 * The parsers read contract.obligations or rules.completeness from their
 * second argument. A context that cannot be read is reported as an invalid
 * context instead of a TypeError. The check runs just before that read, so
 * the default results and the input errors that come first stay the same.
 */
/**
 * Per-invocation read cache keyed by array/object identity so aliased arrays
 * (e.g. support and oppose sharing one array) and repeated context objects
 * (e.g. the same obligation referenced twice in contract.obligations) cannot
 * produce two distinct logical identities within one parser call.
 *
 * Note: Context validation wraps second-argument reads (contract / rules) into
 * KiteError while first-argument input errors retain their existing boundaries.
 */
interface KiteArrayReadEntry {
  hasLength: boolean;
  length: number;
  has: Map<number, boolean>;
  values: Map<number, unknown>;
}

interface KiteReadCache {
  arrays: WeakMap<readonly unknown[], KiteArrayReadEntry>;
  props: WeakMap<object, Map<string, unknown>>;
}

function createReadCache(): KiteReadCache {
  return { arrays: new WeakMap(), props: new WeakMap() };
}

function getArrayReadEntry(
  cache: KiteReadCache,
  list: readonly unknown[]
): KiteArrayReadEntry {
  let entry = cache.arrays.get(list);
  if (!entry) {
    entry = {
      hasLength: false,
      length: 0,
      has: new Map(),
      values: new Map(),
    };
    cache.arrays.set(list, entry);
  }
  return entry;
}

function readCachedHas(
  cache: KiteReadCache,
  list: readonly unknown[],
  index: number
): boolean {
  const entry = getArrayReadEntry(cache, list);
  if (!entry.has.has(index)) {
    entry.has.set(index, Object.prototype.hasOwnProperty.call(list, index));
  }
  return entry.has.get(index) === true;
}

function readCachedElement(
  cache: KiteReadCache,
  list: readonly unknown[],
  index: number
): unknown {
  const entry = getArrayReadEntry(cache, list);
  if (!entry.values.has(index)) {
    entry.values.set(index, list[index]);
  }
  return entry.values.get(index);
}

function readCachedProp(
  cache: KiteReadCache,
  target: object,
  key: string
): unknown {
  let map = cache.props.get(target);
  if (!map) {
    map = new Map();
    cache.props.set(target, map);
  }
  if (!map.has(key)) {
    map.set(key, (target as Record<string, unknown>)[key]);
  }
  return map.get(key);
}

function readArrayLength(
  cache: KiteReadCache,
  list: unknown[],
  message: string,
  path: string,
  code: 'KITE_RULES_INVALID' | 'KITE_DELTA_INVALID' = 'KITE_RULES_INVALID'
): number {
  const entry = getArrayReadEntry(cache, list);
  let rawLength: unknown;
  if (entry.hasLength) {
    rawLength = entry.length;
  } else {
    try {
      rawLength = list.length;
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

function readParserContext(
  value: unknown,
  key: 'obligations' | 'completeness',
  path: 'contract' | 'rules'
): unknown[] {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `${path} must be an object.`,
      path
    );
  }
  if (
    !value ||
    (typeof value !== 'object' && typeof value !== 'function') ||
    isArr
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `${path} must be an object.`,
      path
    );
  }
  let list: unknown;
  let listIsArr = false;
  try {
    list = (value as Record<string, unknown>)[key];
    listIsArr = Array.isArray(list);
  } catch {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `${path}.${key} must be an array.`,
      `${path}.${key}`
    );
  }
  if (!listIsArr) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `${path}.${key} must be an array.`,
      `${path}.${key}`
    );
  }
  return list as unknown[];
}

function readKnownObligationIds(
  contract: unknown,
  cache: KiteReadCache
): Set<string> {
  const list = readParserContext(contract, 'obligations', 'contract');
  const known = new Set<string>();
  const length = readArrayLength(
    cache,
    list,
    'contract.obligations must be an array.',
    'contract.obligations'
  );
  for (let i = 0; i < length; i += 1) {
    const itemPath = `contract.obligations.${i}`;
    const msg =
      'contract.obligations element must be an object with a string id.';
    let hasOwn = false;
    let item: unknown;
    let isArr = false;
    try {
      hasOwn = readCachedHas(cache, list, i);
      if (hasOwn) {
        item = readCachedElement(cache, list, i);
        isArr = Array.isArray(item);
      }
    } catch {
      throw new KiteError('KITE_RULES_INVALID', msg, itemPath);
    }
    if (
      !hasOwn ||
      !item ||
      (typeof item !== 'object' && typeof item !== 'function') ||
      isArr
    ) {
      throw new KiteError('KITE_RULES_INVALID', msg, itemPath);
    }
    let hasOwnId = false;
    let id: unknown;
    try {
      hasOwnId = Object.prototype.hasOwnProperty.call(item, 'id');
      if (hasOwnId) {
        id = readCachedProp(cache, item as object, 'id');
      }
    } catch {
      throw new KiteError('KITE_RULES_INVALID', msg, itemPath);
    }
    if (!hasOwnId || typeof id !== 'string' || id.length === 0) {
      throw new KiteError('KITE_RULES_INVALID', msg, itemPath);
    }
    known.add(id);
  }
  return known;
}

function readCompletenessRuleMap(
  rules: unknown,
  cache: KiteReadCache
): Map<string, { id: string; collection: string }> {
  const list = readParserContext(rules, 'completeness', 'rules');
  const byId = new Map<string, { id: string; collection: string }>();
  const length = readArrayLength(
    cache,
    list,
    'rules.completeness must be an array.',
    'rules.completeness'
  );
  for (let i = 0; i < length; i += 1) {
    const itemPath = `rules.completeness.${i}`;
    const msg =
      'rules.completeness element must be an object with string id and collection.';
    let hasOwn = false;
    let item: unknown;
    let isArr = false;
    try {
      hasOwn = readCachedHas(cache, list, i);
      if (hasOwn) {
        item = readCachedElement(cache, list, i);
        isArr = Array.isArray(item);
      }
    } catch {
      throw new KiteError('KITE_RULES_INVALID', msg, itemPath);
    }
    if (
      !hasOwn ||
      !item ||
      (typeof item !== 'object' && typeof item !== 'function') ||
      isArr
    ) {
      throw new KiteError('KITE_RULES_INVALID', msg, itemPath);
    }
    let hasOwnId = false;
    let hasOwnCollection = false;
    let id: unknown;
    let collection: unknown;
    try {
      hasOwnId = Object.prototype.hasOwnProperty.call(item, 'id');
      hasOwnCollection = Object.prototype.hasOwnProperty.call(
        item,
        'collection'
      );
      if (hasOwnId && hasOwnCollection) {
        id = readCachedProp(cache, item as object, 'id');
        collection = readCachedProp(cache, item as object, 'collection');
      }
    } catch {
      throw new KiteError('KITE_RULES_INVALID', msg, itemPath);
    }
    if (
      !hasOwnId ||
      !hasOwnCollection ||
      typeof id !== 'string' ||
      id.length === 0 ||
      byId.has(id) ||
      typeof collection !== 'string'
    ) {
      throw new KiteError('KITE_RULES_INVALID', msg, itemPath);
    }
    byId.set(id, { id, collection });
  }
  return byId;
}

export function parseKiteRules(
  input: unknown,
  contract: KiteContract
): KiteRules {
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
  const cache = createReadCache();
  const proposition = normalizeProposition(record.proposition);
  const known = readKnownObligationIds(contract, cache);
  const support = idList(record.support, 'rules.support', known, cache);
  const oppose = idList(record.oppose, 'rules.oppose', known, cache);
  const require = idList(record.require, 'rules.require', known, cache);
  const conflicts = conflictsOf(record.conflicts, known, cache);
  const completeness = completenessRules(record.completeness, known, cache);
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
  const cache = createReadCache();
  const byId = readCompletenessRuleMap(rules, cache);
  const seen = new Set<string>();
  const declarations: KiteCompleteness['declarations'] = [];
  const declarationCount = readArrayLength(
    cache,
    rawDeclarations,
    'Completeness declarations must be an array.',
    'completeness.declarations'
  );
  for (let index = 0; index < declarationCount; index += 1) {
    const path = `completeness.declarations.${index}`;
    if (!readCachedHas(cache, rawDeclarations, index)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A declaration must have id, collection, and signed.',
        path
      );
    }
    const item = readCachedElement(cache, rawDeclarations, index);
    const row = objectKeys(
      item,
      ['collection', 'id', 'signed'],
      'A declaration must have id, collection, and signed.',
      path,
      'KITE_RULES_INVALID'
    );
    const id = readCachedProp(cache, row, 'id');
    if (typeof id !== 'string' || !byId.has(id) || seen.has(id)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A declaration must name one completeness rule once.',
        `${path}.id`
      );
    }
    const rule = byId.get(id);
    if (!rule) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A declaration must repeat the rule collection and be signed.',
        path
      );
    }
    const collection = readCachedProp(cache, row, 'collection');
    if (collection !== rule.collection) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A declaration must repeat the rule collection and be signed.',
        path
      );
    }
    const signed = readCachedProp(cache, row, 'signed');
    if (signed !== true) {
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
  const cache = createReadCache();
  const known = readKnownObligationIds(contract, cache);
  const seen = new Set<string>();
  const changes: KiteChange[] = [];
  const changeCount = readArrayLength(
    cache,
    rawChanges,
    'Changes must be an array.',
    'changes.changes'
  );
  for (let index = 0; index < changeCount; index += 1) {
    if (!readCachedHas(cache, rawChanges, index)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A change must have id, kind, and obligationId.',
        `changes.changes.${index}`
      );
    }
    changes.push(
      parseChange(
        readCachedElement(cache, rawChanges, index),
        index,
        known,
        seen,
        cache
      )
    );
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
  const cache = createReadCache();
  return {
    format: KITE_DELTA_FORMAT,
    fromStateRoot: digestField(record.fromStateRoot, 'delta.fromStateRoot'),
    toStateRoot: digestField(record.toStateRoot, 'delta.toStateRoot'),
    retractedSources: stringList(
      record.retractedSources,
      'delta.retractedSources',
      'KITE_DELTA_INVALID',
      cache
    ),
    insertedCollections: tokenList(
      record.insertedCollections,
      'delta.insertedCollections',
      'KITE_DELTA_INVALID',
      cache
    ),
    changedObligationIds: tokenList(
      record.changedObligationIds,
      'delta.changedObligationIds',
      'KITE_DELTA_INVALID',
      cache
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
  seen: Set<string>,
  cache: KiteReadCache
): KiteChange {
  const path = `changes.changes.${index}`;
  const record = objectKeys(
    input,
    ['id', 'kind', 'obligationId'],
    'A change must have id, kind, and obligationId.',
    path,
    'KITE_RULES_INVALID'
  );
  const id = readCachedProp(cache, record, 'id');
  if (typeof id !== 'string' || !ID.test(id) || seen.has(id)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Change id must be a short unique token.',
      `${path}.id`
    );
  }
  const kind = readCachedProp(cache, record, 'kind');
  if (
    typeof kind !== 'string' ||
    !(KITE_CHANGE_KINDS as readonly string[]).includes(kind)
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Change kind must be retract, amend, or conflict.',
      `${path}.kind`
    );
  }
  const obligationId = readCachedProp(cache, record, 'obligationId');
  if (typeof obligationId !== 'string' || !known.has(obligationId)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'A change must name an obligation in the contract.',
      `${path}.obligationId`
    );
  }
  seen.add(id);
  return {
    id,
    kind: kind as KiteChange['kind'],
    obligationId,
  };
}

function completenessRules(
  input: unknown,
  known: Set<string>,
  cache: KiteReadCache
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
  const length = readArrayLength(
    cache,
    input,
    'Rules completeness must be an array.',
    'rules.completeness'
  );
  for (let index = 0; index < length; index += 1) {
    const path = `rules.completeness.${index}`;
    if (!readCachedHas(cache, input, index)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A completeness rule must have id, collection, and obligationId.',
        path
      );
    }
    const item = readCachedElement(cache, input, index);
    const record = objectKeys(
      item,
      ['collection', 'id', 'obligationId'],
      'A completeness rule must have id, collection, and obligationId.',
      path,
      'KITE_RULES_INVALID'
    );
    const id = readCachedProp(cache, record, 'id');
    if (typeof id !== 'string' || !ID.test(id) || seen.has(id)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness id must be a short unique token.',
        `${path}.id`
      );
    }
    const collection = readCachedProp(cache, record, 'collection');
    if (typeof collection !== 'string' || !COLLECTION.test(collection)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness collection must be a short token.',
        `${path}.collection`
      );
    }
    const obligationId = readCachedProp(cache, record, 'obligationId');
    if (typeof obligationId !== 'string' || !known.has(obligationId)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness must name an obligation in the contract.',
        `${path}.obligationId`
      );
    }
    seen.add(id);
    rules.push({
      id,
      collection,
      obligationId,
    });
  }
  rules.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return rules;
}

function conflictsOf(
  input: unknown,
  known: Set<string>,
  cache: KiteReadCache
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
  const length = readArrayLength(
    cache,
    input,
    'Rules conflicts must be an array.',
    'rules.conflicts'
  );
  for (let index = 0; index < length; index += 1) {
    const path = `rules.conflicts.${index}`;
    if (!readCachedHas(cache, input, index)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A conflict must have left and right.',
        path
      );
    }
    const item = readCachedElement(cache, input, index);
    const record = objectKeys(
      item,
      ['left', 'right'],
      'A conflict must have left and right.',
      path,
      'KITE_RULES_INVALID'
    );
    const left = readCachedProp(cache, record, 'left');
    if (typeof left !== 'string' || !known.has(left)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A conflict must name two different obligations.',
        path
      );
    }
    const right = readCachedProp(cache, record, 'right');
    if (typeof right !== 'string' || !known.has(right) || left === right) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'A conflict must name two different obligations.',
        path
      );
    }
    const key = `${left.length}:${left}\0${right}`;
    if (seen.has(key)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Conflict pairs must be unique.',
        path
      );
    }
    seen.add(key);
    conflicts.push({ left, right });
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

function idList(
  input: unknown,
  path: string,
  known: Set<string>,
  cache: KiteReadCache
): string[] {
  return tokenList(input, path, 'KITE_RULES_INVALID', cache).map((id) => {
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
  code: 'KITE_RULES_INVALID' | 'KITE_DELTA_INVALID',
  cache: KiteReadCache
): string[] {
  if (!Array.isArray(input)) {
    throw new KiteError(code, 'Expected an array of tokens.', path);
  }
  const seen = new Set<string>();
  const values: string[] = [];
  const length = readArrayLength(
    cache,
    input,
    'Expected an array of tokens.',
    path,
    code
  );
  for (let index = 0; index < length; index += 1) {
    if (!readCachedHas(cache, input, index)) {
      throw new KiteError(code, 'Tokens must be short and unique.', path);
    }
    const item = readCachedElement(cache, input, index);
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
  code: 'KITE_DELTA_INVALID',
  cache: KiteReadCache
): string[] {
  if (!Array.isArray(input)) {
    throw new KiteError(code, 'Expected an array of strings.', path);
  }
  const seen = new Set<string>();
  const values: string[] = [];
  const length = readArrayLength(
    cache,
    input,
    'Expected an array of strings.',
    path,
    code
  );
  for (let index = 0; index < length; index += 1) {
    if (!readCachedHas(cache, input, index)) {
      throw new KiteError(code, 'Source names must be short and unique.', path);
    }
    const item = readCachedElement(cache, input, index);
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
  return record;
}

function objectRecord(
  input: unknown,
  path: string,
  code: 'KITE_RULES_INVALID' | 'KITE_DELTA_INVALID' | 'KITE_GRAPH_INVALID'
): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new KiteError(code, 'Expected an object.', path);
  }
  return input as Record<string, unknown>;
}

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof Uint8Array) return true;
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
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(bytes))
      : bytes.byteLength;
    copy = new Uint8Array(byteLength);
    copy.set(bytes);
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
