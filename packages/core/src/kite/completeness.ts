import { KiteError } from './errors.js';
import type { KiteCompleteness, KiteCompletenessRule } from './types.js';

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function assertHasLookup(
  value: unknown,
  path: string,
  message: string
): (key: string) => boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  let hasFn: unknown;
  try {
    hasFn = (value as { has?: unknown }).has;
  } catch (error) {
    throw new KiteError('KITE_RULES_INVALID', message, path, error);
  }
  if (typeof hasFn !== 'function') {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  return (key: string) => {
    try {
      return hasFn.call(value, key) === true;
    } catch (error) {
      throw new KiteError('KITE_RULES_INVALID', message, path, error);
    }
  };
}

function assertDenseArray<T>(
  value: unknown,
  path: string,
  message: string
): T[] {
  if (!Array.isArray(value)) {
    throw new KiteError('KITE_RULES_INVALID', message, path);
  }
  const length = value.length;
  const snapshot: T[] = [];
  for (let i = 0; i < length; i += 1) {
    if (value.length !== length) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Array length at ${path} changed during validation.`,
        path
      );
    }
    if (!hasOwn(value, i)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Sparse array element at ${path}[${i}] is not allowed.`,
        `${path}[${i}]`
      );
    }
    const item = value[i] as T;
    if (value.length !== length) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Array length at ${path} changed during validation.`,
        path
      );
    }
    snapshot.push(item);
  }
  if (value.length !== length) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      `Array length at ${path} changed during validation.`,
      path
    );
  }
  return snapshot;
}

function assertRule(raw: unknown, index: number): KiteCompletenessRule {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness rule must be an object.',
      `completeness.${index}`
    );
  }
  const record = raw as Record<string, unknown>;
  const id = hasOwn(record, 'id') ? record.id : undefined;
  const collection = hasOwn(record, 'collection')
    ? record.collection
    : undefined;
  const obligationId = hasOwn(record, 'obligationId')
    ? record.obligationId
    : undefined;
  if (
    typeof id !== 'string' ||
    id.trim().length === 0 ||
    typeof collection !== 'string' ||
    collection.trim().length === 0 ||
    typeof obligationId !== 'string' ||
    obligationId.trim().length === 0
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness rule must have own non-empty string id, collection, and obligationId.',
      `completeness.${index}`
    );
  }
  return { id, collection, obligationId };
}

function signedCollectionsById(
  completeness: KiteCompleteness
): Map<string, Set<string>> {
  if (
    !completeness ||
    typeof completeness !== 'object' ||
    Array.isArray(completeness)
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Completeness must be an object.',
      'completeness'
    );
  }
  const declarations = assertDenseArray<unknown>(
    hasOwn(completeness, 'declarations')
      ? completeness.declarations
      : undefined,
    'completeness.declarations',
    'Completeness declarations must be an array.'
  );
  const seenIds = new Set<string>();
  const byId = new Map<string, Set<string>>();
  for (let i = 0; i < declarations.length; i += 1) {
    const item = declarations[i];
    const path = `completeness.declarations.${i}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness declaration must be an object.',
        path
      );
    }
    const record = item as Record<string, unknown>;
    const id = hasOwn(record, 'id') ? record.id : undefined;
    const collection = hasOwn(record, 'collection')
      ? record.collection
      : undefined;
    const signed = hasOwn(record, 'signed') ? record.signed : undefined;
    if (
      typeof id !== 'string' ||
      id.trim().length === 0 ||
      typeof collection !== 'string' ||
      collection.trim().length === 0 ||
      typeof signed !== 'boolean'
    ) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Completeness declaration must have own non-empty string id, non-empty string collection, and boolean signed.',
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

function assertConsistentRuleCollections(
  rules: readonly KiteCompletenessRule[]
): void {
  const collectionById = new Map<string, string>();
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    const existing = collectionById.get(rule.id);
    if (existing !== undefined && existing !== rule.collection) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        `Completeness rule id "${rule.id}" maps to conflicting collections.`,
        `rules.completeness.${i}.collection`
      );
    }
    collectionById.set(rule.id, rule.collection);
  }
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
  assertConsistentRuleCollections(checkedRules);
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
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new KiteError(
        'KITE_RULES_INVALID',
        'Require id must be a non-empty string.',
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
  assertConsistentRuleCollections(checkedRules);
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
  assertConsistentRuleCollections(checkedRules);
  return [...new Set(checkedRules.map((rule) => rule.collection))].sort();
}
