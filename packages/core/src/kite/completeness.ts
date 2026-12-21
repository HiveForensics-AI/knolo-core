import { KiteError } from './errors.js';
import type { KiteCompleteness, KiteCompletenessRule } from './types.js';

const MAX_ARRAY_LENGTH = 100_000;
const HAS_OWN = Object.prototype.hasOwnProperty;

function hasOwnSafe(value: object, key: PropertyKey, path: string): boolean {
  try {
    return HAS_OWN.call(value, key);
  } catch {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `${path} could not be inspected.`,
      path
    );
  }
}

function assertPlainRecord(
  value: unknown,
  path: string,
  message: string
): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  let isArr = false;
  let proto: unknown;
  try {
    isArr = Array.isArray(value);
    proto = Object.getPrototypeOf(value);
  } catch {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  if (isArr || (proto !== Object.prototype && proto !== null)) {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  return value as Record<string, unknown>;
}

function readOwnOptional(
  record: Record<string, unknown>,
  key: string,
  path: string
): unknown {
  if (!hasOwnSafe(record, key, path)) {
    return undefined;
  }
  try {
    return record[key];
  } catch {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `${path} could not be read.`,
      path
    );
  }
}

function assertHasLookup(
  value: unknown,
  path: string,
  message: string
): (key: string) => boolean {
  if (!value || typeof value !== 'object') {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  let hasFn: unknown;
  try {
    hasFn = (value as { has?: unknown }).has;
  } catch {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  if (typeof hasFn !== 'function') {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  return (key: string) => {
    try {
      return (
        (hasFn as (this: unknown, k: string) => unknown).call(value, key) ===
        true
      );
    } catch {
      throw new KiteError('KITE_RULES_INVALID', message, path);
    }
  };
}

function assertDenseArray<T>(
  value: unknown,
  path: string,
  message: string
): T[] {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  if (!isArr) {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  const arr = value as unknown[];
  let length: unknown;
  try {
    length = arr.length;
  } catch {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 0) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `${path} has an invalid array length.`,
      path
    );
  }
  if (length > MAX_ARRAY_LENGTH) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `${path} exceeds maximum allowed array length (${MAX_ARRAY_LENGTH}).`,
      path
    );
  }
  const snapshot: T[] = [];
  for (let i = 0; i < length; i += 1) {
    const elemPath = `${path}[${i}]`;
    if (!hasOwnSafe(arr, i, elemPath)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Sparse array element at ${elemPath} is not allowed.`,
        elemPath
      );
    }
    let item: unknown;
    try {
      item = arr[i];
    } catch {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `${elemPath} could not be read.`,
        elemPath
      );
    }
    snapshot.push(item as T);
  }
  let afterLength: unknown;
  try {
    afterLength = arr.length;
  } catch {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `${path} mutated during validation.`,
      path
    );
  }
  if (afterLength !== length) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `${path} mutated during validation.`,
      path
    );
  }
  return snapshot;
}

function assertRule(raw: unknown, index: number): KiteCompletenessRule {
  const path = `completeness.${index}`;
  const record = assertPlainRecord(
    raw,
    path,
    'Completeness rule must be an object.'
  );
  const id = readOwnOptional(record, 'id', `${path}.id`);
  const collection = readOwnOptional(
    record,
    'collection',
    `${path}.collection`
  );
  const obligationId = readOwnOptional(
    record,
    'obligationId',
    `${path}.obligationId`
  );
  if (
    typeof id !== 'string' ||
    typeof collection !== 'string' ||
    typeof obligationId !== 'string'
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness rule must have own string id, collection, and obligationId.',
      path
    );
  }
  return { id, collection, obligationId };
}

function signedCollectionsById(
  completeness: KiteCompleteness
): Map<string, Set<string>> {
  const completenessRecord = assertPlainRecord(
    completeness,
    'completeness',
    'Completeness must be an object.'
  );
  const declarations = assertDenseArray<unknown>(
    readOwnOptional(
      completenessRecord,
      'declarations',
      'completeness.declarations'
    ),
    'completeness.declarations',
    'Completeness declarations must be an array.'
  );
  const seenIds = new Set<string>();
  const byId = new Map<string, Set<string>>();
  for (let i = 0; i < declarations.length; i += 1) {
    const item = declarations[i];
    const path = `completeness.declarations.${i}`;
    const record = assertPlainRecord(
      item,
      path,
      'Completeness declaration must be an object.'
    );
    const id = readOwnOptional(record, 'id', `${path}.id`);
    const collection = readOwnOptional(
      record,
      'collection',
      `${path}.collection`
    );
    const signed = readOwnOptional(record, 'signed', `${path}.signed`);
    if (
      typeof id !== 'string' ||
      typeof collection !== 'string' ||
      typeof signed !== 'boolean'
    ) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness declaration must have own string id, string collection, and boolean signed.',
        path
      );
    }
    if (seenIds.has(id)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Duplicate completeness declaration id "${id}".`,
        `${path}.id`
      );
    }
    seenIds.add(id);
    if (!signed) continue;
    let collections = byId.get(id);
    if (!collections) {
      collections = new Set<string>();
      byId.set(id, collections);
    }
    collections.add(collection);
  }
  return byId;
}

function isRuleSigned(
  rule: KiteCompletenessRule,
  signedById: ReadonlyMap<string, ReadonlySet<string>>
): boolean {
  const collections = signedById.get(rule.id);
  return collections !== undefined && collections.has(rule.collection);
}

export function coveredObligationIds(
  rules: readonly KiteCompletenessRule[],
  completeness: KiteCompleteness,
  unmet: ReadonlySet<string>
): string[] {
  const checkedRules = assertDenseArray<unknown>(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  ).map(assertRule);
  const isUnmet = assertHasLookup(
    unmet,
    'unmet',
    'Unmet obligation set must expose has().'
  );
  const signedById = signedCollectionsById(completeness);
  const coverageByObligation = new Map<string, boolean>();
  for (const rule of checkedRules) {
    const signed = isRuleSigned(rule, signedById);
    const prev = coverageByObligation.get(rule.obligationId);
    coverageByObligation.set(
      rule.obligationId,
      prev === undefined ? signed : prev && signed
    );
  }
  const covered: string[] = [];
  for (const [obligationId, allSigned] of coverageByObligation.entries()) {
    if (allSigned && isUnmet(obligationId)) {
      covered.push(obligationId);
    }
  }
  return covered.sort();
}

export function openRequirementIds(
  requireIds: readonly string[],
  met: ReadonlySet<string>,
  covered: ReadonlySet<string>
): string[] {
  const checked = assertDenseArray<unknown>(
    requireIds,
    'rules.require',
    'Require ids must be an array.'
  );
  const isMet = assertHasLookup(met, 'met', 'Met set must expose has().');
  const isCovered = assertHasLookup(
    covered,
    'covered',
    'Covered set must expose has().'
  );
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < checked.length; i += 1) {
    const id = checked[i];
    if (typeof id !== 'string') {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Require id must be a string.',
        `rules.require.${i}`
      );
    }
    if (seen.has(id)) continue;
    seen.add(id);
    if (!isMet(id) && !isCovered(id)) out.push(id);
  }
  return out;
}

export function completenessGapIds(
  rules: readonly KiteCompletenessRule[],
  completeness: KiteCompleteness
): string[] {
  const checkedRules = assertDenseArray<unknown>(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  ).map(assertRule);
  const signedById = signedCollectionsById(completeness);
  return [
    ...new Set(
      checkedRules
        .filter((rule) => !isRuleSigned(rule, signedById))
        .map((rule) => rule.id)
    ),
  ].sort();
}

export function negativeCollections(
  rules: readonly KiteCompletenessRule[]
): string[] {
  const checkedRules = assertDenseArray<unknown>(
    rules,
    'rules.completeness',
    'Completeness rules must be an array.'
  ).map(assertRule);
  return [...new Set(checkedRules.map((rule) => rule.collection))].sort();
}
