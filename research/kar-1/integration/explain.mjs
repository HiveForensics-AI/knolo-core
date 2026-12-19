import { resolveAnchor } from '../dist/anchor.js';
import { closeFrontiers } from '../dist/closure.js';
import { prepareGraph } from '../dist/graph.js';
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

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function isObjectRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

function safeOwn(record, key) {
  if (!isObjectRecord(record)) return undefined;
  try {
    if (!Object.prototype.hasOwnProperty.call(record, key)) return undefined;
    return record[key];
  } catch {
    return undefined;
  }
}

function safeArray(value) {
  if (!value || typeof value !== 'object') return [];
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    return [];
  }
  if (!isArr) return [];
  let len = 0;
  try {
    len = value.length;
  } catch {
    return [];
  }
  if (typeof len !== 'number' || !Number.isSafeInteger(len) || len < 0)
    return [];
  const out = [];
  for (let i = 0; i < len; i += 1) {
    try {
      out.push(value[i]);
    } catch {
      // Skip inaccessible elements from hostile proxies or getters.
    }
  }
  return out;
}

function safeStringArray(value) {
  return safeArray(value).filter((item) => typeof item === 'string');
}

function admissionsFor(graph, plan, query) {
  if (typeof query !== 'string') return [];
  let validated;
  let prepared;
  try {
    validated = validatePlan(plan);
    prepared = prepareGraph(graph);
  } catch {
    return [];
  }
  if (!validated || !prepared) return [];
  if (
    validated.anchor.mode === 'recompute' &&
    validated.anchor.procedure !== 'member-id-v1'
  )
    return [];
  const nodeIds = new Set(prepared.nodes.map((node) => node.id));
  const resolved = resolveAnchor(query, nodeIds, validated.anchor);
  if (resolved.rejected) return [];
  const closed = closeFrontiers(prepared, validated, resolved.commitment.nodes);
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
  if (!isObjectRecord(envelope)) {
    throw new TypeError(
      'explainKarResult requires an envelope or KarResult object'
    );
  }
  const nestedKar = safeOwn(envelope, 'kar');
  const kar = nestedKar ?? envelope;
  if (!isObjectRecord(kar)) {
    throw new TypeError('explainKarResult requires a valid KarResult object');
  }

  const plan = safeOwn(context, 'plan');
  const graph = safeOwn(context, 'graph');
  const query = safeOwn(context, 'query');
  const admissions = admissionsFor(graph, plan, query);

  const rawStatus = safeOwn(kar, 'status');
  const status = typeof rawStatus === 'string' ? rawStatus : 'UNKNOWN';
  const evidenceIds = safeStringArray(safeOwn(kar, 'evidenceIds'));
  const selected = new Set(evidenceIds);

  const choiceById = new Map();
  for (const choice of safeArray(safeOwn(kar, 'choices'))) {
    if (!isObjectRecord(choice)) continue;
    const choiceEvidenceId = safeOwn(choice, 'evidenceId');
    if (typeof choiceEvidenceId === 'string') {
      choiceById.set(
        choiceEvidenceId,
        safeStringArray(safeOwn(choice, 'frontiers'))
      );
    }
  }

  const normalizedWitnesses = [];
  for (const rawWitness of safeArray(safeOwn(kar, 'witnesses'))) {
    if (!isObjectRecord(rawWitness)) continue;
    const frontier = safeOwn(rawWitness, 'frontier');
    const evidenceId = safeOwn(rawWitness, 'evidenceId');
    if (typeof frontier !== 'string' || typeof evidenceId !== 'string')
      continue;
    const rawAnchorId = safeOwn(rawWitness, 'anchorId');
    const anchorId = typeof rawAnchorId === 'string' ? rawAnchorId : undefined;
    const relations = [];
    for (const step of safeArray(safeOwn(rawWitness, 'path'))) {
      const rel = safeOwn(step, 'relation');
      if (typeof rel === 'string' && rel.length > 0) relations.push(rel);
    }
    normalizedWitnesses.push({ frontier, evidenceId, anchorId, relations });
  }
  normalizedWitnesses.sort((left, right) => {
    return (
      compareText(left.frontier, right.frontier) ||
      compareText(left.evidenceId, right.evidenceId) ||
      compareText(left.anchorId ?? '', right.anchorId ?? '')
    );
  });

  const evidence = [];
  const seen = new Set();
  for (const witness of normalizedWitnesses) {
    const key = `${witness.frontier}\0${witness.evidenceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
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
      satisfiedFrontiers: choiceById.get(witness.evidenceId) ?? [],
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

  const decision = safeOwn(kar, 'decision');
  const coverage = safeOwn(decision, 'coverage');
  const unmet = FRONTIERS.filter((frontier) => {
    const pair = safeOwn(coverage, frontier);
    const required = safeOwn(pair, 'required');
    const covered = safeOwn(pair, 'covered');
    return (
      typeof required === 'number' &&
      typeof covered === 'number' &&
      required > 0 &&
      covered < required
    );
  });

  const rawFrontiers = safeOwn(kar, 'frontiers');
  const abstention =
    status === 'SATISFIED'
      ? null
      : {
          status,
          evidenceIds,
          unmet,
          reason: abstentionReason(status, unmet, rawFrontiers, evidenceIds),
        };

  const lines = [];
  lines.push(`status ${status}`);
  const planAnchor = safeOwn(plan, 'anchor');
  const anchorMode = safeOwn(planAnchor, 'mode');
  if (anchorMode === 'supplied') {
    const witness = safeArray(safeOwn(planAnchor, 'witness'))
      .filter(isObjectRecord)
      .map((row) => {
        const nodeId = safeOwn(row, 'nodeId');
        const queryTerm = safeOwn(row, 'queryTerm');
        if (typeof nodeId !== 'string') return null;
        return `${nodeId}${typeof queryTerm === 'string' && queryTerm.length > 0 ? `:${queryTerm}` : ''}`;
      })
      .filter((entry) => entry !== null)
      .sort(compareText)
      .join(',');
    lines.push(`grounding supplied ${witness}`);
  } else if (anchorMode === 'recompute') {
    const procedure = safeOwn(planAnchor, 'procedure');
    lines.push(
      `grounding recompute ${typeof procedure === 'string' ? procedure : ''}`
    );
  }
  const roots = safeOwn(kar, 'roots');
  const anchorRootValue = safeOwn(roots, 'anchorRoot');
  if (typeof anchorRootValue === 'string' && anchorRootValue.length > 0) {
    lines.push(`anchor-root ${anchorRootValue}`);
  }
  for (const frontier of FRONTIERS) {
    const members = safeStringArray(safeOwn(rawFrontiers, frontier));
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
  for (const row of unnecessary)
    lines.push(`unnecessary ${row.evidenceId} ${row.frontier} ${row.reason}`);
  if (abstention) lines.push(`abstention ${abstention.reason}`);
  for (const name of ROOT_NAMES) {
    const rootValue = safeOwn(roots, name);
    if (typeof rootValue === 'string' && rootValue.length > 0) {
      lines.push(`root ${name} ${rootValue}`);
    }
  }

  return {
    status,
    grounding: isObjectRecord(planAnchor) ? planAnchor : null,
    evidence,
    unnecessary,
    abstention,
    frontiers: isObjectRecord(rawFrontiers) ? rawFrontiers : undefined,
    lines,
  };
}

function abstentionReason(status, unmet, frontiers, evidenceIds) {
  if (status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS') {
    const which = unmet.length > 0 ? unmet.join(',') : 'requirements';
    const populated = FRONTIERS.filter(
      (frontier) => safeStringArray(safeOwn(frontiers, frontier)).length > 0
    );
    return `unsatisfied ${which}; returned evidence count ${evidenceIds.length}; populated frontiers ${populated.join(',') || 'none'}; no top-k fallback`;
  }
  if (status === 'GRAPH_NOT_BOUND')
    return 'the committed evidence graph is not bound to this knowledge image';
  if (status === 'ANCHOR_REJECTED')
    return 'the supplied anchor names a node outside the committed graph';
  if (status === 'CLOSURE_BOUND_EXCEEDED')
    return 'closure exceeded a plan resource bound and the frontiers were emptied';
  if (status === 'SEARCH_BOUND_EXCEEDED')
    return 'exact cover exceeded maxCoverVisits before a minimum set was proven';
  if (status === 'PLAN_INVALID') return 'the plan is not a valid KAR plan';
  if (status === 'GRAPH_INVALID')
    return 'the image or committed evidence graph is not valid';
  return status;
}
