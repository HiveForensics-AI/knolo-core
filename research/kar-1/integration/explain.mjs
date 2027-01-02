import { types } from 'node:util';
import { resolveAnchor } from '../dist/anchor.js';
import { closeFrontiers } from '../dist/closure.js';
import { validatePlan } from '../dist/plan.js';

const FRONTIERS = ['F_S', 'F_O', 'F_Q', 'F_T', 'F_A'];
const ROOT_NAMES = [
  'knowledgeRoot',
  'semanticRoot',
  'queryRoot',
  'planRoot',
  'anchorRoot',
  'frontierRoot',
  'frontierWitnessRoot',
  'evidenceSetRoot',
  'decisionRoot',
  'karRoot',
];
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
const SENTINEL_OBJ = {};

function hasExoticBuiltinBrand(value) {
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

function isPlainRecord(value) {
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

function safeOwnProp(record, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

function isNonNegSafeInt(value) {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0) &&
    value >= 0
  );
}

function snapshotDenseArray(value) {
  try {
    if (!ARRAY_IS_ARRAY(value)) return null;
    const len = value.length;
    if (!isNonNegSafeInt(len)) return null;
    if (
      len > 0 &&
      (!REFLECT_APPLY(HAS_OWN, value, [0]) ||
        !REFLECT_APPLY(HAS_OWN, value, [len - 1]))
    ) {
      return null;
    }
    const out = [];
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

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function admissionsFor(graph, plan, query) {
  try {
    const validated = validatePlan(plan);
    if (!validated || typeof query !== 'string' || !isPlainRecord(graph)) {
      return [];
    }
    const rawNodes = snapshotDenseArray(safeOwnProp(graph, 'nodes'));
    if (!rawNodes) return [];
    const nodeIds = new Set();
    for (const node of rawNodes) {
      if (!isPlainRecord(node)) continue;
      const nodeId = safeOwnProp(node, 'id');
      if (typeof nodeId === 'string') nodeIds.add(nodeId);
    }
    const resolved = resolveAnchor(query, nodeIds, validated.anchor);
    if (resolved.rejected) return [];
    const closed = closeFrontiers(graph, validated, resolved.commitment.nodes);
    return closed.ok ? closed.admissions : [];
  } catch {
    return [];
  }
}

function requirementHits(admissions, evidenceId) {
  const hits = [];
  for (const admission of admissions) {
    if (admission.evidenceId !== evidenceId || !admission.applicable) continue;
    for (const requirement of admission.requirements) {
      hits.push({ frontier: admission.frontier, requirement });
    }
  }
  hits.sort(
    (left, right) =>
      compareText(left.frontier, right.frontier) ||
      compareText(left.requirement, right.requirement)
  );
  return hits;
}

function applicableEvidence(admissions, evidenceId) {
  const rows = admissions.filter(
    (admission) => admission.evidenceId === evidenceId
  );
  if (rows.length === 0) return null;
  return rows.some((admission) => admission.applicable);
}

/**
 * Deterministic rendering of a KAR envelope. No model.
 * `envelope` is a Knolo integration result or a bare KarResult.
 */
export function explainKarResult(envelope, context) {
  if (!isPlainRecord(envelope)) {
    throw new TypeError(
      'explainKarResult requires a plain envelope or KarResult object.'
    );
  }
  if (!isPlainRecord(context)) {
    throw new TypeError('explainKarResult requires a plain context object.');
  }
  let rawKar;
  try {
    rawKar = REFLECT_APPLY(HAS_OWN, envelope, ['kar'])
      ? envelope.kar
      : undefined;
  } catch {
    throw new TypeError(
      'explainKarResult requires a valid KarResult with a string status.'
    );
  }
  const kar = rawKar !== undefined ? rawKar : envelope;
  if (!isPlainRecord(kar)) {
    throw new TypeError(
      'explainKarResult requires a valid KarResult with a string status.'
    );
  }
  let status;
  try {
    status = REFLECT_APPLY(HAS_OWN, kar, ['status']) ? kar.status : undefined;
  } catch {
    throw new TypeError(
      'explainKarResult requires a valid KarResult with a string status.'
    );
  }
  if (typeof status !== 'string') {
    throw new TypeError(
      'explainKarResult requires a valid KarResult with a string status.'
    );
  }

  const plan = safeOwnProp(context, 'plan');
  const graph = safeOwnProp(context, 'graph');
  const query = safeOwnProp(context, 'query');
  const admissions = admissionsFor(graph, plan, query);

  const rawEvidenceIds = snapshotDenseArray(safeOwnProp(kar, 'evidenceIds'));
  const evidenceIds = rawEvidenceIds
    ? rawEvidenceIds.filter((id) => typeof id === 'string')
    : [];
  const selected = new Set(evidenceIds);

  const rawChoices = snapshotDenseArray(safeOwnProp(kar, 'choices'));
  const choiceById = new Map();
  if (rawChoices) {
    for (const choice of rawChoices) {
      if (!isPlainRecord(choice)) continue;
      const evidenceId = safeOwnProp(choice, 'evidenceId');
      if (typeof evidenceId !== 'string') continue;
      const rawChoiceFrontiers = snapshotDenseArray(
        safeOwnProp(choice, 'frontiers')
      );
      const frontiers = rawChoiceFrontiers
        ? rawChoiceFrontiers.filter((f) => typeof f === 'string')
        : [];
      choiceById.set(evidenceId, { evidenceId, frontiers });
    }
  }

  const rawWitnesses = snapshotDenseArray(safeOwnProp(kar, 'witnesses'));
  const witnesses = [];
  if (rawWitnesses) {
    for (const witness of rawWitnesses) {
      if (!isPlainRecord(witness)) continue;
      const frontier = safeOwnProp(witness, 'frontier');
      const evidenceId = safeOwnProp(witness, 'evidenceId');
      if (typeof frontier !== 'string' || typeof evidenceId !== 'string') {
        continue;
      }
      const rawAnchorId = safeOwnProp(witness, 'anchorId');
      const anchorId = typeof rawAnchorId === 'string' ? rawAnchorId : null;
      const rawPath = snapshotDenseArray(safeOwnProp(witness, 'path'));
      const relations = [];
      if (rawPath) {
        for (const step of rawPath) {
          if (!isPlainRecord(step)) continue;
          const relation = safeOwnProp(step, 'relation');
          if (typeof relation === 'string' && relation.length > 0) {
            relations.push(relation);
          }
        }
      }
      witnesses.push({ frontier, evidenceId, anchorId, relations });
    }
  }
  witnesses.sort((left, right) => {
    return (
      compareText(left.frontier, right.frontier) ||
      compareText(left.evidenceId, right.evidenceId) ||
      compareText(left.anchorId ?? '', right.anchorId ?? '')
    );
  });

  const evidence = [];
  const seen = new Set();
  for (const witness of witnesses) {
    const key = `${witness.frontier}\0${witness.evidenceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const choice = choiceById.get(witness.evidenceId);
    evidence.push({
      evidenceId: witness.evidenceId,
      frontier: witness.frontier,
      selected: selected.has(witness.evidenceId),
      anchorId: witness.anchorId,
      relations: witness.relations,
      applicable: applicableEvidence(admissions, witness.evidenceId),
      requirements: requirementHits(admissions, witness.evidenceId).filter(
        (hit) => hit.frontier === witness.frontier
      ),
      satisfiedFrontiers: choice ? choice.frontiers : [],
    });
  }

  const unnecessary = evidence
    .filter((row) => !row.selected)
    .map((row) => ({
      evidenceId: row.evidenceId,
      frontier: row.frontier,
      reason:
        'minimum-cover left this frontier member out because a smaller or lexicographically earlier set already met the floors',
    }));

  const decision = safeOwnProp(kar, 'decision');
  const rawCoverage = isPlainRecord(decision)
    ? safeOwnProp(decision, 'coverage')
    : undefined;
  const coverage = isPlainRecord(rawCoverage) ? rawCoverage : {};
  const unmet = FRONTIERS.filter((frontier) => {
    const pair = safeOwnProp(coverage, frontier);
    if (!isPlainRecord(pair)) return false;
    const required = safeOwnProp(pair, 'required');
    const covered = safeOwnProp(pair, 'covered');
    return (
      typeof required === 'number' &&
      Number.isFinite(required) &&
      !Object.is(required, -0) &&
      typeof covered === 'number' &&
      Number.isFinite(covered) &&
      !Object.is(covered, -0) &&
      required > 0 &&
      covered < required
    );
  });

  const rawFrontiers = safeOwnProp(kar, 'frontiers');
  let karFrontiers;
  if (isPlainRecord(rawFrontiers)) {
    karFrontiers = {};
    for (const frontier of FRONTIERS) {
      const rawMembers = snapshotDenseArray(
        safeOwnProp(rawFrontiers, frontier)
      );
      if (rawMembers) {
        karFrontiers[frontier] = rawMembers.filter(
          (member) => typeof member === 'string'
        );
      }
    }
  }

  const abstention =
    status === 'SATISFIED'
      ? null
      : {
          status,
          evidenceIds,
          unmet,
          reason: abstentionReason(status, unmet, karFrontiers, evidenceIds),
        };

  const lines = [];
  lines.push(`status ${status}`);
  const rawPlanAnchor = isPlainRecord(plan)
    ? safeOwnProp(plan, 'anchor')
    : undefined;
  let grounding = null;
  if (isPlainRecord(rawPlanAnchor)) {
    const mode = safeOwnProp(rawPlanAnchor, 'mode');
    if (mode === 'supplied') {
      const rawAnchorWitness = snapshotDenseArray(
        safeOwnProp(rawPlanAnchor, 'witness')
      );
      const safeWitness = [];
      const labels = [];
      if (rawAnchorWitness) {
        for (const row of rawAnchorWitness) {
          if (!isPlainRecord(row)) continue;
          const nodeId = safeOwnProp(row, 'nodeId');
          if (typeof nodeId !== 'string') continue;
          const queryTerm = safeOwnProp(row, 'queryTerm');
          const entry = { nodeId };
          if (typeof queryTerm === 'string' && queryTerm.length > 0) {
            entry.queryTerm = queryTerm;
            labels.push(`${nodeId}:${queryTerm}`);
          } else {
            labels.push(nodeId);
          }
          safeWitness.push(entry);
        }
      }
      grounding = { mode: 'supplied', witness: safeWitness };
      lines.push(`grounding supplied ${labels.sort().join(',')}`);
    } else if (mode === 'recompute') {
      const rawProc = safeOwnProp(rawPlanAnchor, 'procedure');
      const procedure = typeof rawProc === 'string' ? rawProc : '';
      grounding = { mode: 'recompute', procedure };
      lines.push(`grounding recompute ${procedure}`);
    } else {
      grounding = {};
    }
  }

  const rawRoots = safeOwnProp(kar, 'roots');
  const rootValues = new Map();
  if (isPlainRecord(rawRoots)) {
    for (const name of ROOT_NAMES) {
      const val = safeOwnProp(rawRoots, name);
      if (typeof val === 'string' && val.length > 0) {
        rootValues.set(name, val);
      }
    }
  }
  const anchorRootVal = rootValues.get('anchorRoot');
  if (anchorRootVal) {
    lines.push(`anchor-root ${anchorRootVal}`);
  }
  for (const frontier of FRONTIERS) {
    const members =
      karFrontiers && Array.isArray(karFrontiers[frontier])
        ? karFrontiers[frontier]
        : [];
    lines.push(`frontier ${frontier} ${members.join(',')}`);
  }
  for (const row of evidence) {
    lines.push(
      [
        row.selected ? 'selected' : 'frontier-member',
        row.evidenceId,
        `frontier ${row.frontier}`,
        `anchor ${row.anchorId ?? 'lexical'}`,
        `relations ${row.relations.join(',') || 'none'}`,
        `applicable ${row.applicable === null ? 'unknown' : row.applicable}`,
        `requirements ${row.requirements.map((hit) => hit.requirement).join(',') || 'none'}`,
      ].join(' | ')
    );
  }
  for (const row of unnecessary) {
    lines.push(`unnecessary ${row.evidenceId} ${row.frontier} ${row.reason}`);
  }
  if (abstention) lines.push(`abstention ${abstention.reason}`);
  for (const name of ROOT_NAMES) {
    const val = rootValues.get(name);
    if (val) {
      lines.push(`root ${name} ${val}`);
    }
  }

  return {
    status,
    grounding,
    evidence,
    unnecessary,
    abstention,
    frontiers: karFrontiers,
    lines,
  };
}

function abstentionReason(status, unmet, frontiers, evidenceIds) {
  if (status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS') {
    const which = unmet.length > 0 ? unmet.join(',') : 'requirements';
    const populated = FRONTIERS.filter((frontier) => {
      const list = frontiers ? safeOwnProp(frontiers, frontier) : undefined;
      return ARRAY_IS_ARRAY(list) && list.length > 0;
    });
    return `unsatisfied ${which}; returned evidence count ${evidenceIds.length}; populated frontiers ${populated.join(',') || 'none'}; no top-k fallback`;
  }
  if (status === 'GRAPH_NOT_BOUND') {
    return 'the committed evidence graph is not bound to this knowledge image';
  }
  if (status === 'ANCHOR_REJECTED') {
    return 'the supplied anchor names a node outside the committed graph';
  }
  if (status === 'CLOSURE_BOUND_EXCEEDED') {
    return 'closure exceeded a plan resource bound and the frontiers were emptied';
  }
  if (status === 'SEARCH_BOUND_EXCEEDED') {
    return 'exact cover exceeded maxCoverVisits before a minimum set was proven';
  }
  if (status === 'PLAN_INVALID') return 'the plan is not a valid KAR plan';
  if (status === 'GRAPH_INVALID') {
    return 'the image or committed evidence graph is not valid';
  }
  return status;
}
