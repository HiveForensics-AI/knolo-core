import { resolveAnchor } from '../dist/anchor.js';
import { closeFrontiers } from '../dist/closure.js';
import { prepareGraph } from '../dist/graph.js';
import { validatePlan } from '../dist/plan.js';

const FRONTIERS = ['F_S', 'F_O', 'F_Q', 'F_T', 'F_A'];
const MAX_EXPLAIN_ARRAY_LEN = 100_000;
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
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    len > MAX_EXPLAIN_ARRAY_LEN
  ) {
    return [];
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    try {
      if (!Object.prototype.hasOwnProperty.call(value, i)) continue;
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

function sanitizeFrontiers(rawFrontiers) {
  if (!isObjectRecord(rawFrontiers)) return undefined;
  const out = {};
  for (const frontier of FRONTIERS) {
    out[frontier] = safeStringArray(safeOwn(rawFrontiers, frontier));
  }
  return out;
}

function sanitizeGrounding(planAnchor) {
  if (!isObjectRecord(planAnchor)) return null;
  const mode = safeOwn(planAnchor, 'mode');
  if (mode === 'supplied') {
    const witness = [];
    for (const row of safeArray(safeOwn(planAnchor, 'witness'))) {
      if (!isObjectRecord(row)) continue;
      const nodeId = safeOwn(row, 'nodeId');
      if (typeof nodeId !== 'string') continue;
      const queryTerm = safeOwn(row, 'queryTerm');
      const entry = { nodeId };
      if (typeof queryTerm === 'string') {
        entry.queryTerm = queryTerm;
      }
      witness.push(entry);
    }
    return {
      mode: 'supplied',
      witness,
    };
  }
  if (mode === 'recompute') {
    const procedure = safeOwn(planAnchor, 'procedure');
    return {
      mode: 'recompute',
      procedure: typeof procedure === 'string' ? procedure : '',
    };
  }
  const procedure = safeOwn(planAnchor, 'procedure');
  return {
    mode: typeof mode === 'string' ? mode : null,
    procedure: typeof procedure === 'string' ? procedure : null,
  };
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
  let hasOwnKar = false;
  try {
    hasOwnKar = Object.prototype.hasOwnProperty.call(envelope, 'kar');
  } catch {
    throw new TypeError(
      'explainKarResult requires an envelope or KarResult object'
    );
  }
  let kar;
  if (hasOwnKar) {
    let nestedKar;
    try {
      nestedKar = envelope.kar;
    } catch {
      throw new TypeError('explainKarResult requires a valid KarResult object');
    }
    if (nestedKar === undefined || nestedKar === null) {
      kar = envelope;
    } else {
      if (!isObjectRecord(nestedKar)) {
        throw new TypeError(
          'explainKarResult requires a valid KarResult object'
        );
      }
      kar = nestedKar;
    }
  } else {
    kar = envelope;
  }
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

  const frontiers = sanitizeFrontiers(safeOwn(kar, 'frontiers'));
  const grounding = sanitizeGrounding(safeOwn(plan, 'anchor'));
  const abstention =
    status === 'SATISFIED'
      ? null
      : {
          status,
          evidenceIds,
          unmet,
          reason: abstentionReason(status, unmet, frontiers, evidenceIds),
        };

  const lines = [];
  lines.push(`status ${status}`);
  if (grounding?.mode === 'supplied') {
    const witness = grounding.witness
      .map(
        (row) =>
          `${row.nodeId}${typeof row.queryTerm === 'string' && row.queryTerm.length > 0 ? `:${row.queryTerm}` : ''}`
      )
      .sort(compareText)
      .join(',');
    lines.push(`grounding supplied ${witness}`);
  } else if (grounding?.mode === 'recompute') {
    lines.push(`grounding recompute ${grounding.procedure}`);
  }
  const roots = safeOwn(kar, 'roots');
  const anchorRootValue = safeOwn(roots, 'anchorRoot');
  if (typeof anchorRootValue === 'string' && anchorRootValue.length > 0) {
    lines.push(`anchor-root ${anchorRootValue}`);
  }
  for (const frontier of FRONTIERS) {
    const members = frontiers ? frontiers[frontier] : [];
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
    grounding,
    evidence,
    unnecessary,
    abstention,
    frontiers,
    lines,
  };
}

function abstentionReason(status, unmet, frontiers, evidenceIds) {
  if (status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS') {
    const which = unmet.length > 0 ? unmet.join(',') : 'requirements';
    const populated = FRONTIERS.filter(
      (frontier) =>
        Array.isArray(frontiers?.[frontier]) && frontiers[frontier].length > 0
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
