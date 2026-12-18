import {
  completenessGapIds,
  coveredObligationIds,
  negativeCollections,
  openRequirementIds,
} from './completeness.js';
import { applyChanges, combinations, subsetCount } from './counterfactual.js';
import { KiteError } from './errors.js';
import { invarianceRoot } from './invariance.js';
import {
  KITE_VERDICTS,
  type KiteBounds,
  type KiteChange,
  type KiteCompleteness,
  type KiteCompletenessRule,
  type KiteConflict,
  type KiteDerivation,
  type KiteVerdict,
  type KiteWorld,
  type KiteWorldLabel,
  type KiteWorldStep,
} from './types.js';

const SCOPE: Record<KiteWorldLabel, Exclude<KiteVerdict, 'BOUND_EXCEEDED'>> = {
  SUPPORTED_CLOSED: 'WARRANTED_IN_SCOPE',
  REFUTED: 'REFUTED_IN_SCOPE',
  SUPPORTED_OPEN_WORLD: 'SUPPORTED_OPEN_WORLD',
  CONFLICTED: 'CONFLICTED',
  UNDERDETERMINED: 'UNDERDETERMINED',
};

type SnapshotDeclaration = {
  id: string;
  collection: string;
  signed: boolean;
};

type SnapshotLabelWorld = {
  obligationIds: string[];
  rules: {
    support: string[];
    oppose: string[];
    require: string[];
    conflicts: KiteConflict[];
    completeness: KiteCompletenessRule[];
  };
  completeness: {
    format?: string;
    declarations: SnapshotDeclaration[];
  };
};

type SnapshotWorld = SnapshotLabelWorld & {
  worldForInvariance: KiteWorld;
  obligations: Array<{
    id: string;
    kind: string;
    met: boolean;
    hitIds: string[];
    sources: string[];
  }>;
  changes: KiteChange[];
  bounds: KiteBounds;
};

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function assertRecord(
  value: unknown,
  path: string,
  code: 'KITE_GRAPH_INVALID' | 'KITE_RULES_INVALID' | 'BOUND_EXCEEDED' = 'KITE_GRAPH_INVALID'
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new KiteError(code, `${path} must be an object.`, path);
  }
  return value as Record<string, unknown>;
}

function ownField(
  record: Record<string, unknown>,
  key: string,
  path: string,
  code: 'KITE_GRAPH_INVALID' | 'KITE_RULES_INVALID' | 'BOUND_EXCEEDED' = 'KITE_GRAPH_INVALID'
): unknown {
  if (!hasOwn(record, key)) {
    throw new KiteError(code, `${path} must be an own property.`, path);
  }
  return record[key];
}

function assertString(
  value: unknown,
  path: string,
  code: 'KITE_GRAPH_INVALID' | 'KITE_RULES_INVALID' = 'KITE_GRAPH_INVALID'
): string {
  if (typeof value !== 'string') {
    throw new KiteError(code, `${path} must be a string.`, path);
  }
  return value;
}

function assertNullableString(value: unknown, path: string): string | null {
  if (value !== null && typeof value !== 'string') {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be a string or null.`,
      path
    );
  }
  return value;
}

function assertBoolean(
  value: unknown,
  path: string,
  code: 'KITE_GRAPH_INVALID' | 'KITE_RULES_INVALID' = 'KITE_GRAPH_INVALID'
): boolean {
  if (typeof value !== 'boolean') {
    throw new KiteError(code, `${path} must be a boolean.`, path);
  }
  return value;
}

function assertBoundInt(value: unknown, path: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 0
  ) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      `KITE bound ${path} must be a non-negative safe integer.`,
      'bounds'
    );
  }
  return value;
}

function snapshotDenseArray(
  value: unknown,
  path: string,
  code: 'KITE_GRAPH_INVALID' | 'KITE_RULES_INVALID' = 'KITE_GRAPH_INVALID'
): unknown[] {
  if (!Array.isArray(value)) {
    throw new KiteError(code, `${path} must be an array.`, path);
  }
  const length = value.length;
  const out = new Array<unknown>(length);
  for (let i = 0; i < length; i += 1) {
    if (!hasOwn(value, i)) {
      throw new KiteError(
        code,
        `${path}[${i}] must not be a sparse hole.`,
        `${path}.${i}`
      );
    }
    out[i] = value[i];
  }
  return out;
}

function snapshotStringList(
  value: unknown,
  path: string,
  code: 'KITE_GRAPH_INVALID' | 'KITE_RULES_INVALID' = 'KITE_GRAPH_INVALID'
): string[] {
  return snapshotDenseArray(value, path, code).map((item, i) =>
    assertString(item, `${path}.${i}`, code)
  );
}

function snapshotRulesCore(rulesRecord: Record<string, unknown>) {
  const support = snapshotStringList(
    ownField(rulesRecord, 'support', 'world.rules.support', 'KITE_RULES_INVALID'),
    'world.rules.support',
    'KITE_RULES_INVALID'
  );
  const oppose = snapshotStringList(
    ownField(rulesRecord, 'oppose', 'world.rules.oppose', 'KITE_RULES_INVALID'),
    'world.rules.oppose',
    'KITE_RULES_INVALID'
  );
  const require = snapshotStringList(
    ownField(rulesRecord, 'require', 'world.rules.require', 'KITE_RULES_INVALID'),
    'world.rules.require',
    'KITE_RULES_INVALID'
  );
  const conflicts = snapshotDenseArray(
    ownField(rulesRecord, 'conflicts', 'world.rules.conflicts', 'KITE_RULES_INVALID'),
    'world.rules.conflicts',
    'KITE_RULES_INVALID'
  ).map((raw, i) => {
    const p = `world.rules.conflicts.${i}`;
    const pair = assertRecord(raw, p, 'KITE_RULES_INVALID');
    return {
      left: assertString(
        ownField(pair, 'left', `${p}.left`, 'KITE_RULES_INVALID'),
        `${p}.left`,
        'KITE_RULES_INVALID'
      ),
      right: assertString(
        ownField(pair, 'right', `${p}.right`, 'KITE_RULES_INVALID'),
        `${p}.right`,
        'KITE_RULES_INVALID'
      ),
    };
  });
  const completeness = snapshotDenseArray(
    ownField(
      rulesRecord,
      'completeness',
      'world.rules.completeness',
      'KITE_RULES_INVALID'
    ),
    'world.rules.completeness',
    'KITE_RULES_INVALID'
  ).map((raw, i) => {
    const p = `world.rules.completeness.${i}`;
    const rule = assertRecord(raw, p, 'KITE_RULES_INVALID');
    return {
      id: assertString(
        ownField(rule, 'id', `${p}.id`, 'KITE_RULES_INVALID'),
        `${p}.id`,
        'KITE_RULES_INVALID'
      ),
      collection: assertString(
        ownField(rule, 'collection', `${p}.collection`, 'KITE_RULES_INVALID'),
        `${p}.collection`,
        'KITE_RULES_INVALID'
      ),
      obligationId: assertString(
        ownField(rule, 'obligationId', `${p}.obligationId`, 'KITE_RULES_INVALID'),
        `${p}.obligationId`,
        'KITE_RULES_INVALID'
      ),
    };
  });
  return { support, oppose, require, conflicts, completeness };
}

function snapshotCompleteness(completenessRecord: Record<string, unknown>): {
  format?: string;
  declarations: SnapshotDeclaration[];
} {
  let format: string | undefined;
  if (hasOwn(completenessRecord, 'format')) {
    const rawFormat = completenessRecord.format;
    if (rawFormat !== undefined) {
      format = assertString(
        rawFormat,
        'world.completeness.format',
        'KITE_RULES_INVALID'
      );
    }
  }
  const declarations = snapshotDenseArray(
    ownField(
      completenessRecord,
      'declarations',
      'world.completeness.declarations',
      'KITE_RULES_INVALID'
    ),
    'world.completeness.declarations',
    'KITE_RULES_INVALID'
  ).map((raw, i) => {
    const p = `world.completeness.declarations.${i}`;
    const item = assertRecord(raw, p, 'KITE_RULES_INVALID');
    return {
      id: assertString(
        ownField(item, 'id', `${p}.id`, 'KITE_RULES_INVALID'),
        `${p}.id`,
        'KITE_RULES_INVALID'
      ),
      collection: assertString(
        ownField(item, 'collection', `${p}.collection`, 'KITE_RULES_INVALID'),
        `${p}.collection`,
        'KITE_RULES_INVALID'
      ),
      signed: assertBoolean(
        ownField(item, 'signed', `${p}.signed`, 'KITE_RULES_INVALID'),
        `${p}.signed`,
        'KITE_RULES_INVALID'
      ),
    };
  });
  return format !== undefined ? { format, declarations } : { declarations };
}

function snapshotLabelWorld(world: unknown): SnapshotLabelWorld {
  const w = assertRecord(world, 'world');
  const rawObligations = snapshotDenseArray(
    ownField(w, 'obligations', 'world.obligations'),
    'world.obligations'
  );
  const seenIds = new Set<string>();
  const obligationIds: string[] = [];
  for (let i = 0; i < rawObligations.length; i += 1) {
    const p = `world.obligations.${i}`;
    const item = assertRecord(rawObligations[i], p);
    const id = assertString(ownField(item, 'id', `${p}.id`), `${p}.id`);
    if (seenIds.has(id)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Duplicate obligation id "${id}" in world.obligations.`,
        `${p}.id`
      );
    }
    seenIds.add(id);
    obligationIds.push(id);
  }
  const rulesRecord = assertRecord(
    ownField(w, 'rules', 'world.rules', 'KITE_RULES_INVALID'),
    'world.rules',
    'KITE_RULES_INVALID'
  );
  const completenessRecord = assertRecord(
    ownField(w, 'completeness', 'world.completeness', 'KITE_RULES_INVALID'),
    'world.completeness',
    'KITE_RULES_INVALID'
  );
  return {
    obligationIds,
    rules: snapshotRulesCore(rulesRecord),
    completeness: snapshotCompleteness(completenessRecord),
  };
}

function snapshotWorld(world: unknown): SnapshotWorld {
  const w = assertRecord(world, 'world');
  const boundsRecord = assertRecord(
    ownField(w, 'bounds', 'world.bounds', 'BOUND_EXCEEDED'),
    'world.bounds',
    'BOUND_EXCEEDED'
  );
  const bounds: KiteBounds = {
    maxGraphNodes: assertBoundInt(
      ownField(boundsRecord, 'maxGraphNodes', 'world.bounds.maxGraphNodes', 'BOUND_EXCEEDED'),
      'maxGraphNodes'
    ),
    maxVariants: assertBoundInt(
      ownField(boundsRecord, 'maxVariants', 'world.bounds.maxVariants', 'BOUND_EXCEEDED'),
      'maxVariants'
    ),
    maxCounterfactualChanges: assertBoundInt(
      ownField(
        boundsRecord,
        'maxCounterfactualChanges',
        'world.bounds.maxCounterfactualChanges',
        'BOUND_EXCEEDED'
      ),
      'maxCounterfactualChanges'
    ),
    maxRetrievals: assertBoundInt(
      ownField(boundsRecord, 'maxRetrievals', 'world.bounds.maxRetrievals', 'BOUND_EXCEEDED'),
      'maxRetrievals'
    ),
  };

  const format = assertString(ownField(w, 'format', 'world.format'), 'world.format');
  const question = assertString(ownField(w, 'question', 'world.question'), 'world.question');
  const asOf = assertNullableString(ownField(w, 'asOf', 'world.asOf'), 'world.asOf');
  const stateRoot = assertString(ownField(w, 'stateRoot', 'world.stateRoot'), 'world.stateRoot');
  const semanticRoot = assertNullableString(
    ownField(w, 'semanticRoot', 'world.semanticRoot'),
    'world.semanticRoot'
  );

  const rawObligations = snapshotDenseArray(
    ownField(w, 'obligations', 'world.obligations'),
    'world.obligations'
  );
  const seenIds = new Set<string>();
  const obligations = rawObligations.map((raw, i) => {
    const p = `world.obligations.${i}`;
    const item = assertRecord(raw, p);
    const id = assertString(ownField(item, 'id', `${p}.id`), `${p}.id`);
    if (seenIds.has(id)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Duplicate obligation id "${id}" in world.obligations.`,
        `${p}.id`
      );
    }
    seenIds.add(id);
    return {
      id,
      kind: assertString(ownField(item, 'kind', `${p}.kind`), `${p}.kind`),
      met: assertBoolean(ownField(item, 'met', `${p}.met`), `${p}.met`),
      hitIds: snapshotStringList(ownField(item, 'hitIds', `${p}.hitIds`), `${p}.hitIds`),
      sources: snapshotStringList(ownField(item, 'sources', `${p}.sources`), `${p}.sources`),
    };
  });

  const rulesRecord = assertRecord(
    ownField(w, 'rules', 'world.rules', 'KITE_RULES_INVALID'),
    'world.rules',
    'KITE_RULES_INVALID'
  );
  const rulesFormat = assertString(
    ownField(rulesRecord, 'format', 'world.rules.format', 'KITE_RULES_INVALID'),
    'world.rules.format',
    'KITE_RULES_INVALID'
  );
  const proposition = assertString(
    ownField(rulesRecord, 'proposition', 'world.rules.proposition', 'KITE_RULES_INVALID'),
    'world.rules.proposition',
    'KITE_RULES_INVALID'
  );
  const rulesCore = snapshotRulesCore(rulesRecord);

  const completenessRecord = assertRecord(
    ownField(w, 'completeness', 'world.completeness', 'KITE_RULES_INVALID'),
    'world.completeness',
    'KITE_RULES_INVALID'
  );
  const completeness = snapshotCompleteness(completenessRecord);

  const changes = snapshotDenseArray(
    ownField(w, 'changes', 'world.changes'),
    'world.changes'
  ).map((raw, i) => {
    const p = `world.changes.${i}`;
    const change = assertRecord(raw, p);
    return {
      id: assertString(ownField(change, 'id', `${p}.id`), `${p}.id`),
      kind: assertString(ownField(change, 'kind', `${p}.kind`), `${p}.kind`),
      obligationId: assertString(
        ownField(change, 'obligationId', `${p}.obligationId`),
        `${p}.obligationId`
      ),
    } as KiteChange;
  });

  const worldForInvariance = {
    format,
    question,
    asOf,
    stateRoot,
    semanticRoot,
    obligations,
    rules: {
      format: rulesFormat,
      proposition,
      ...rulesCore,
    },
    completeness,
    changes,
    bounds,
  } as unknown as KiteWorld;

  return {
    obligationIds: obligations.map((item) => item.id),
    rules: rulesCore,
    completeness,
    worldForInvariance,
    obligations,
    changes,
    bounds,
  };
}

function snapshotMetSet(
  met: unknown,
  world: SnapshotLabelWorld
): ReadonlySet<string> {
  if (
    !met ||
    typeof met !== 'object' ||
    typeof (met as { has?: unknown }).has !== 'function'
  ) {
    throw new KiteError(
      'KITE_RULES_INVALID',
      'Met obligation set must expose has().',
      'met'
    );
  }
  const hasFn = (met as { has: (id: string) => unknown }).has;
  const candidateIds = new Set<string>(world.obligationIds);
  for (const id of world.rules.support) candidateIds.add(id);
  for (const id of world.rules.oppose) candidateIds.add(id);
  for (const id of world.rules.require) candidateIds.add(id);
  for (const pair of world.rules.conflicts) {
    candidateIds.add(pair.left);
    candidateIds.add(pair.right);
  }
  const snapshot = new Set<string>();
  for (const id of candidateIds) {
    if (hasFn.call(met, id) === true) snapshot.add(id);
  }
  return snapshot;
}

function signedCompletenessOf(world: SnapshotLabelWorld): KiteCompleteness {
  const ruleCollections = new Map<string, Set<string>>();
  for (const rule of world.rules.completeness) {
    let collections = ruleCollections.get(rule.id);
    if (!collections) {
      collections = new Set<string>();
      ruleCollections.set(rule.id, collections);
    }
    collections.add(rule.collection);
  }
  const declarations = world.completeness.declarations
    .filter(
      (item) =>
        item.signed === true &&
        ruleCollections.get(item.id)?.has(item.collection) === true
    )
    .map((item) => ({
      id: item.id,
      collection: item.collection,
      signed: true as const,
    }));
  return (
    world.completeness.format !== undefined
      ? { format: world.completeness.format, declarations }
      : { declarations }
  ) as KiteCompleteness;
}

function labelSnapshottedWorld(
  met: ReadonlySet<string>,
  world: SnapshotLabelWorld,
  signedCompleteness: KiteCompleteness
): KiteWorldLabel {
  const support = world.rules.support.filter((id) => met.has(id));
  const oppose = world.rules.oppose.filter((id) => met.has(id));
  const unmet = new Set(world.obligationIds.filter((id) => !met.has(id)));
  const covered = new Set(
    coveredObligationIds(world.rules.completeness, signedCompleteness, unmet)
  );
  const openRequire = openRequirementIds(world.rules.require, met, covered);
  if (oppose.length > 0 && support.length === 0) return 'REFUTED';
  if (openRequire.length > 0) return 'UNDERDETERMINED';
  const paired = world.rules.conflicts.some(
    (pair) => met.has(pair.left) && met.has(pair.right)
  );
  if ((support.length > 0 && oppose.length > 0) || paired) return 'CONFLICTED';
  const knownAbsent = world.rules.require.filter(
    (id) => !met.has(id) && covered.has(id)
  );
  if (knownAbsent.length > 0) return 'REFUTED';
  if (
    support.length > 0 &&
    completenessGapIds(world.rules.completeness, signedCompleteness).length > 0
  ) {
    return 'SUPPORTED_OPEN_WORLD';
  }
  if (support.length > 0) return 'SUPPORTED_CLOSED';
  return 'UNDERDETERMINED';
}

export function labelKiteWorld(
  met: ReadonlySet<string>,
  world: KiteWorld
): KiteWorldLabel {
  const snapshot = snapshotLabelWorld(world);
  const metSnapshot = snapshotMetSet(met, snapshot);
  const signedCompleteness = signedCompletenessOf(snapshot);
  return labelSnapshottedWorld(metSnapshot, snapshot, signedCompleteness);
}

export function deriveKiteWorld(world: KiteWorld): KiteDerivation {
  const snapshot = snapshotWorld(world);
  const obligationIds = [...snapshot.obligationIds].sort();
  const sourcePartitions = [
    ...new Set(
      snapshot.obligations
        .filter((item) => item.met)
        .flatMap((item) => item.sources)
    ),
  ].sort();
  const collections = negativeCollections(snapshot.rules.completeness);
  const { maxVariants, maxCounterfactualChanges } = snapshot.bounds;
  let exceedsBound = false;
  try {
    exceedsBound =
      subsetCount(snapshot.changes.length, maxCounterfactualChanges) >
      maxVariants;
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
  const base = new Map(
    snapshot.obligations.map((item) => [item.id, item.met])
  );
  const signedCompleteness = signedCompletenessOf(snapshot);
  const worlds: KiteWorldStep[] = [];
  const limit = Math.min(maxCounterfactualChanges, snapshot.changes.length);
  for (let size = 0; size <= limit; size += 1) {
    for (const subset of combinations(snapshot.changes, size)) {
      const met = applyChanges(base, subset);
      worlds.push({
        changeIds: subset.map((change) => change.id),
        label: labelSnapshottedWorld(
          new Set(metIds(met)),
          snapshot,
          signedCompleteness
        ),
      });
    }
  }
  const baseWorld = worlds[0]?.label ?? 'UNDERDETERMINED';
  const agrees = worlds.every((step) => step.label === baseWorld);
  const flip = worlds.find((step) => step.label !== baseWorld);
  const witness = flip ? [...flip.changeIds] : null;
  const verdict = scopeVerdict(baseWorld, agrees);
  return {
    verdict,
    baseWorld,
    agrees,
    witness,
    worldsChecked: worlds.length,
    worlds,
    invarianceRoot: invarianceRoot(snapshot.worldForInvariance),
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
