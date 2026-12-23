import { resolveAnchor } from '../dist/anchor.js';
import { closeFrontiers } from '../dist/closure.js';
import { validatePlan } from '../dist/plan.js';

const FRONTIERS = ['F_S', 'F_O', 'F_Q', 'F_T', 'F_A'];
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const WEAKREF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = () => {};

function safeIsArray(value) {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasExoticBuiltinBrand(value) {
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

function isPlainRecord(value) {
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

function ownProp(record, key) {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function admissionsFor(graph, plan, query) {
  const validated = validatePlan(plan);
  if (!validated || typeof query !== 'string' || !isPlainRecord(graph)) return [];
  const rawNodes = ownProp(graph, 'nodes');
  if (!safeIsArray(rawNodes)) return [];
  const nodeIds = new Set();
  for (const node of rawNodes) {
    if (isPlainRecord(node) && typeof ownProp(node, 'id') === 'string') {
      nodeIds.add(node.id);
    }
  }
  const resolved = resolveAnchor(query, nodeIds, validated.anchor);
  if (resolved.rejected) return [];
  const closed = closeFrontiers(graph, validated, resolved.commitment.nodes);
  return closed.ok ? closed.admissions : [];
}

function requirementHits(admissions, evidenceId) {
  const hits = [];
  for (const admission of admissions) {
    if (admission.evidenceId !== evidenceId || !admission.applicable) continue;
    for (const requirement of admission.requirements) {
      hits.push({ frontier: admission.frontier, requirement });
    }
  }
  hits.sort((left, right) => compareText(left.frontier, right.frontier) || compareText(left.requirement, right.requirement));
  return hits;
}

function applicableEvidence(admissions, evidenceId) {
  const rows = admissions.filter((admission) => admission.evidenceId === evidenceId);
  if (rows.length === 0) return null;
  return rows.some((admission) => admission.applicable);
}

/**
 * Deterministic rendering of a KAR envelope. No model.
 * `envelope` is a Knolo integration result or a bare KarResult.
 */
export function explainKarResult(envelope, context) {
  if (!isPlainRecord(envelope)) {
    throw new TypeError('explainKarResult requires a plain envelope or KarResult object.');
  }
  if (!isPlainRecord(context)) {
    throw new TypeError('explainKarResult requires a plain context object.');
  }
  const rawKar = ownProp(envelope, 'kar');
  const kar = rawKar !== undefined ? rawKar : envelope;
  if (!isPlainRecord(kar) || typeof ownProp(kar, 'status') !== 'string') {
    throw new TypeError('explainKarResult requires a valid KarResult with a string status.');
  }
  const status = ownProp(kar, 'status');
  const plan = ownProp(context, 'plan');
  const graph = ownProp(context, 'graph');
  const query = ownProp(context, 'query');
  const admissions = admissionsFor(graph, plan, query);
  const rawEvidenceIds = ownProp(kar, 'evidenceIds');
  const evidenceIds = safeIsArray(rawEvidenceIds)
    ? rawEvidenceIds.filter((id) => typeof id === 'string')
    : [];
  const selected = new Set(evidenceIds);
  const rawChoices = ownProp(kar, 'choices');
  const choiceById = new Map();
  if (safeIsArray(rawChoices)) {
    for (const choice of rawChoices) {
      if (isPlainRecord(choice) && typeof ownProp(choice, 'evidenceId') === 'string') {
        choiceById.set(choice.evidenceId, choice);
      }
    }
  }
  const rawWitnesses = ownProp(kar, 'witnesses');
  const witnesses = (safeIsArray(rawWitnesses) ? rawWitnesses : [])
    .filter((w) => isPlainRecord(w) && typeof ownProp(w, 'frontier') === 'string' && typeof ownProp(w, 'evidenceId') === 'string')
    .sort((left, right) => {
      return (
        compareText(left.frontier, right.frontier) ||
        compareText(left.evidenceId, right.evidenceId) ||
        compareText(typeof left.anchorId === 'string' ? left.anchorId : '', typeof right.anchorId === 'string' ? right.anchorId : '')
      );
    });

  const evidence = [];
  const seen = new Set();
  for (const witness of witnesses) {
    const key = `${witness.frontier}\0${witness.evidenceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const choice = choiceById.get(witness.evidenceId);
    const witnessPath = safeIsArray(ownProp(witness, 'path')) ? witness.path : [];
    const relations = witnessPath
      .filter((step) => isPlainRecord(step) && typeof ownProp(step, 'relation') === 'string' && step.relation.length > 0)
      .map((step) => step.relation);
    const choiceFrontiers = choice && safeIsArray(ownProp(choice, 'frontiers')) ? choice.frontiers : [];
    evidence.push({
      evidenceId: witness.evidenceId,
      frontier: witness.frontier,
      selected: selected.has(witness.evidenceId),
      anchorId: ownProp(witness, 'anchorId') ?? null,
      relations,
      applicable: applicableEvidence(admissions, witness.evidenceId),
      requirements: requirementHits(admissions, witness.evidenceId).filter((hit) => hit.frontier === witness.frontier),
      satisfiedFrontiers: choiceFrontiers,
    });
  }

  const unnecessary = evidence
    .filter((row) => !row.selected)
    .map((row) => ({
      evidenceId: row.evidenceId,
      frontier: row.frontier,
      reason: 'minimum-cover left this frontier member out because a smaller or lexicographically earlier set already met the floors',
    }));

  const decision = ownProp(kar, 'decision');
  const coverage = isPlainRecord(decision) && isPlainRecord(ownProp(decision, 'coverage'))
    ? decision.coverage
    : {};
  const unmet = FRONTIERS.filter((frontier) => {
    const pair = ownProp(coverage, frontier);
    return isPlainRecord(pair) && typeof pair.required === 'number' && typeof pair.covered === 'number' && pair.required > 0 && pair.covered < pair.required;
  });

  const karFrontiers = isPlainRecord(ownProp(kar, 'frontiers')) ? kar.frontiers : undefined;
  const abstention = status === 'SATISFIED' ? null : {
    status,
    evidenceIds,
    unmet,
    reason: abstentionReason(status, unmet, karFrontiers, evidenceIds),
  };

  const lines = [];
  lines.push(`status ${status}`);
  const planAnchor = isPlainRecord(plan) ? ownProp(plan, 'anchor') : null;
  if (isPlainRecord(planAnchor) && ownProp(planAnchor, 'mode') === 'supplied') {
    const rawAnchorWitness = ownProp(planAnchor, 'witness');
    const witnessStr = (safeIsArray(rawAnchorWitness) ? rawAnchorWitness : [])
      .filter((row) => isPlainRecord(row) && typeof ownProp(row, 'nodeId') === 'string')
      .map((row) => `${row.nodeId}${typeof row.queryTerm === 'string' && row.queryTerm ? `:${row.queryTerm}` : ''}`)
      .sort()
      .join(',');
    lines.push(`grounding supplied ${witnessStr}`);
  } else if (isPlainRecord(planAnchor) && ownProp(planAnchor, 'mode') === 'recompute') {
    lines.push(`grounding recompute ${String(ownProp(planAnchor, 'procedure') ?? '')}`);
  }
  const roots = isPlainRecord(ownProp(kar, 'roots')) ? kar.roots : null;
  if (roots && typeof ownProp(roots, 'anchorRoot') === 'string' && roots.anchorRoot) {
    lines.push(`anchor-root ${roots.anchorRoot}`);
  }
  for (const frontier of FRONTIERS) {
    const rawMembers = karFrontiers ? ownProp(karFrontiers, frontier) : undefined;
    const members = safeIsArray(rawMembers) ? rawMembers : [];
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
      ].join(' | '),
    );
  }
  for (const row of unnecessary) lines.push(`unnecessary ${row.evidenceId} ${row.frontier} ${row.reason}`);
  if (abstention) lines.push(`abstention ${abstention.reason}`);
  for (const name of ['knowledgeRoot', 'semanticRoot', 'queryRoot', 'planRoot', 'anchorRoot', 'frontierRoot', 'frontierWitnessRoot', 'evidenceSetRoot', 'decisionRoot', 'karRoot']) {
    if (roots && typeof ownProp(roots, name) === 'string' && roots[name]) {
      lines.push(`root ${name} ${roots[name]}`);
    }
  }

  return {
    status,
    grounding: isPlainRecord(planAnchor) ? planAnchor : null,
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
      const list = frontiers ? ownProp(frontiers, frontier) : undefined;
      return safeIsArray(list) && list.length > 0;
    });
    return `unsatisfied ${which}; returned evidence count ${evidenceIds.length}; populated frontiers ${populated.join(',') || 'none'}; no top-k fallback`;
  }
  if (status === 'GRAPH_NOT_BOUND') return 'the committed evidence graph is not bound to this knowledge image';
  if (status === 'ANCHOR_REJECTED') return 'the supplied anchor names a node outside the committed graph';
  if (status === 'CLOSURE_BOUND_EXCEEDED') return 'closure exceeded a plan resource bound and the frontiers were emptied';
  if (status === 'SEARCH_BOUND_EXCEEDED') return 'exact cover exceeded maxCoverVisits before a minimum set was proven';
  if (status === 'PLAN_INVALID') return 'the plan is not a valid KAR plan';
  if (status === 'GRAPH_INVALID') return 'the image or committed evidence graph is not valid';
  return status;
}
