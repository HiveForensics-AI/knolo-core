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

function signedCompletenessOf(world: KiteWorld): KiteWorld['completeness'] {
  const ruleCollections = new Map(
    world.rules.completeness.map((rule) => [rule.id, rule.collection])
  );
  return {
    ...world.completeness,
    declarations: world.completeness.declarations.filter(
      (item) =>
        Boolean(item) &&
        Object.prototype.hasOwnProperty.call(item, 'signed') &&
        item.signed === true &&
        Object.prototype.hasOwnProperty.call(item, 'collection') &&
        ruleCollections.get(item.id) === item.collection
    ),
  };
}

export function labelKiteWorld(
  met: ReadonlySet<string>,
  world: KiteWorld
): KiteWorldLabel {
  const support = world.rules.support.filter((id) => met.has(id));
  const oppose = world.rules.oppose.filter((id) => met.has(id));
  const unmet = new Set(
    world.obligations.filter((item) => !met.has(item.id)).map((item) => item.id)
  );
  const signedCompleteness = signedCompletenessOf(world);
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

export function deriveKiteWorld(world: KiteWorld): KiteDerivation {
  const obligationIds = world.obligations.map((item) => item.id).sort();
  const sourcePartitions = [
    ...new Set(
      world.obligations
        .filter((item) => item.met)
        .flatMap((item) => item.sources)
    ),
  ].sort();
  const collections = negativeCollections(world.rules.completeness);
  const { maxVariants, maxCounterfactualChanges } = world.bounds;
  if (
    !Number.isSafeInteger(maxVariants) ||
    maxVariants < 0 ||
    !Number.isSafeInteger(maxCounterfactualChanges) ||
    maxCounterfactualChanges < 0
  ) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'KITE bounds maxVariants and maxCounterfactualChanges must be non-negative safe integers.',
      'bounds'
    );
  }
  let exceedsBound = false;
  try {
    exceedsBound =
      subsetCount(world.changes.length, maxCounterfactualChanges) > maxVariants;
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
  const base = new Map(world.obligations.map((item) => [item.id, item.met]));
  const worlds: KiteWorldStep[] = [];
  const limit = Math.min(
    world.bounds.maxCounterfactualChanges,
    world.changes.length
  );
  const signedCompleteness = signedCompletenessOf(world);
  const allObligationIds = new Set<string>();
  for (let i = 0; i < world.obligations.length; i += 1) {
    allObligationIds.add(world.obligations[i].id);
  }
  const validatedBase = applyChanges(base, []);
  const currentMet = new Set<string>();
  for (const [id, isMet] of validatedBase.entries()) {
    if (isMet) currentMet.add(id);
  }

  // Precompute invariant completeness coverage and rule indices once for all
  // counterfactual variants instead of re-cloning and rescanning per world.
  const coverableObligations = new Set(
    coveredObligationIds(
      world.rules.completeness,
      signedCompleteness,
      allObligationIds
    )
  );
  const baseCovered = new Set<string>();
  for (const id of coverableObligations) {
    if (!currentMet.has(id)) baseCovered.add(id);
  }
  openRequirementIds(world.rules.require, currentMet, baseCovered);
  const hasCompletenessGap =
    completenessGapIds(world.rules.completeness, signedCompleteness).length > 0;

  const supportWeight = new Map<string, number>();
  let supportCount = 0;
  for (let i = 0; i < world.rules.support.length; i += 1) {
    const id = world.rules.support[i];
    supportWeight.set(id, (supportWeight.get(id) ?? 0) + 1);
    if (currentMet.has(id)) supportCount += 1;
  }

  const opposeWeight = new Map<string, number>();
  let opposeCount = 0;
  for (let i = 0; i < world.rules.oppose.length; i += 1) {
    const id = world.rules.oppose[i];
    opposeWeight.set(id, (opposeWeight.get(id) ?? 0) + 1);
    if (currentMet.has(id)) opposeCount += 1;
  }

  const openRequireSet = new Set<string>();
  const knownAbsentSet = new Set<string>();
  let openRequireCount = 0;
  let knownAbsentCount = 0;
  for (let i = 0; i < world.rules.require.length; i += 1) {
    const id = world.rules.require[i];
    if (openRequireSet.has(id) || knownAbsentSet.has(id)) continue;
    if (coverableObligations.has(id)) {
      knownAbsentSet.add(id);
      if (!currentMet.has(id)) knownAbsentCount += 1;
    } else {
      openRequireSet.add(id);
      if (!currentMet.has(id)) openRequireCount += 1;
    }
  }

  const selfConflictWeight = new Map<string, number>();
  const conflictPeers = new Map<string, string[]>();
  let conflictCount = 0;
  for (let i = 0; i < world.rules.conflicts.length; i += 1) {
    const pair = world.rules.conflicts[i];
    if (pair.left === pair.right) {
      selfConflictWeight.set(
        pair.left,
        (selfConflictWeight.get(pair.left) ?? 0) + 1
      );
      if (currentMet.has(pair.left)) conflictCount += 1;
    } else {
      let leftPeers = conflictPeers.get(pair.left);
      if (!leftPeers) {
        leftPeers = [];
        conflictPeers.set(pair.left, leftPeers);
      }
      leftPeers.push(pair.right);
      let rightPeers = conflictPeers.get(pair.right);
      if (!rightPeers) {
        rightPeers = [];
        conflictPeers.set(pair.right, rightPeers);
      }
      rightPeers.push(pair.left);
      if (currentMet.has(pair.left) && currentMet.has(pair.right)) {
        conflictCount += 1;
      }
    }
  }

  const setObligationMet = (id: string, target: boolean): void => {
    const delta = target ? 1 : -1;
    if (target) {
      currentMet.add(id);
    } else {
      currentMet.delete(id);
    }
    const sup = supportWeight.get(id);
    if (sup !== undefined) supportCount += delta * sup;
    const opp = opposeWeight.get(id);
    if (opp !== undefined) opposeCount += delta * opp;
    if (openRequireSet.has(id)) openRequireCount -= delta;
    if (knownAbsentSet.has(id)) knownAbsentCount -= delta;
    const selfC = selfConflictWeight.get(id);
    if (selfC !== undefined) conflictCount += delta * selfC;
    const peers = conflictPeers.get(id);
    if (peers !== undefined) {
      for (let p = 0; p < peers.length; p += 1) {
        if (currentMet.has(peers[p])) conflictCount += delta;
      }
    }
  };

  const currentWorldLabel = (): KiteWorldLabel => {
    if (opposeCount > 0 && supportCount === 0) return 'REFUTED';
    if (openRequireCount > 0) return 'UNDERDETERMINED';
    if ((supportCount > 0 && opposeCount > 0) || conflictCount > 0) {
      return 'CONFLICTED';
    }
    if (knownAbsentCount > 0) return 'REFUTED';
    if (supportCount > 0 && hasCompletenessGap) return 'SUPPORTED_OPEN_WORLD';
    if (supportCount > 0) return 'SUPPORTED_CLOSED';
    return 'UNDERDETERMINED';
  };

  // Validate each candidate change once; if any change is malformed, fall back
  // to per-subset applyChanges so exact error codes and paths are preserved.
  type PreparedChange = {
    id: string;
    obligationId: string;
    targetMet: boolean;
  };
  let preparedChanges: Map<unknown, PreparedChange> | null = new Map();
  if (limit >= 1) {
    const emptyBase = new Map<string, boolean>();
    for (let i = 0; i < world.changes.length; i += 1) {
      const change = world.changes[i];
      try {
        applyChanges(emptyBase, [change]);
        preparedChanges.set(change, {
          id: change.id,
          obligationId: change.obligationId,
          targetMet: change.kind !== 'retract',
        });
      } catch {
        preparedChanges = null;
        break;
      }
    }
  }

  const rollbackIds: string[] = [];
  const rollbackPrev: boolean[] = [];
  for (let size = 0; size <= limit; size += 1) {
    for (const subset of combinations(world.changes, size)) {
      if (preparedChanges === null) {
        const met = applyChanges(base, subset);
        worlds.push({
          changeIds: subset.map((change) => change.id),
          label: labelKiteWorld(new Set(metIds(met)), world),
        });
        continue;
      }
      rollbackIds.length = 0;
      rollbackPrev.length = 0;
      const changeIds = new Array<string>(subset.length);
      for (let i = 0; i < subset.length; i += 1) {
        const prepared = preparedChanges.get(subset[i])!;
        changeIds[i] = prepared.id;
        const wasMet = currentMet.has(prepared.obligationId);
        if (wasMet !== prepared.targetMet) {
          setObligationMet(prepared.obligationId, prepared.targetMet);
          rollbackIds.push(prepared.obligationId);
          rollbackPrev.push(wasMet);
        }
      }
      const label = currentWorldLabel();
      for (let r = rollbackIds.length - 1; r >= 0; r -= 1) {
        setObligationMet(rollbackIds[r], rollbackPrev[r]);
      }
      worlds.push({ changeIds, label });
    }
  }
  const baseWorld = worlds[0]?.label ?? 'UNDERDETERMINED';
  const agrees = worlds.every((step) => step.label === baseWorld);
  const flip = worlds.find((step) => step.label !== baseWorld);
  const witness = flip ? flip.changeIds : null;
  const verdict = scopeVerdict(baseWorld, agrees);
  return {
    verdict,
    baseWorld,
    agrees,
    witness,
    worldsChecked: worlds.length,
    worlds,
    invarianceRoot: invarianceRoot(world),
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
