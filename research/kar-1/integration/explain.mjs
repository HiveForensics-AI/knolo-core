import { types } from 'node:util';
import { resolveAnchor } from '../dist/anchor.js';
import { closeFrontiers } from '../dist/closure.js';
import { prepareGraph } from '../dist/graph.js';
import { validatePlan } from '../dist/plan.js';

const FRONTIERS = ['F_S', 'F_O', 'F_Q', 'F_T', 'F_A'];
const MAX_EXPLAIN_ELEMENTS = 100_000;
const MAX_EXPLAIN_DEPTH = 128;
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

function safeArray(value, budget) {
  if (!budget || budget.remaining <= 0) return [];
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
    len > budget.remaining
  ) {
    return [];
  }
  budget.remaining -= len;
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

function safeStringArray(value, budget) {
  return safeArray(value, budget).filter((item) => typeof item === 'string');
}

function safeIsArrayBufferView(value) {
  try {
    return ArrayBuffer.isView(value);
  } catch {
    return true;
  }
}

// Proxies, boxed strings and typed arrays / DataViews expose huge or
// trap-driven index key sets; reject them in O(1) before any Object.keys.
function isExoticOrIndexedObject(value) {
  try {
    return (
      types.isProxy(value) ||
      types.isStringObject(value) ||
      safeIsArrayBufferView(value)
    );
  } catch {
    return true;
  }
}

function snapshotBoundedInner(value, seen, depth, state) {
  if (state.remaining <= 0) return { ok: false };
  state.remaining -= 1;

  if (value === null) return { ok: true, value: null };
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'string') return { ok: true, value };
  if (kind === 'number') {
    if (!Number.isFinite(value)) return { ok: false };
    return { ok: true, value: Object.is(value, -0) ? 0 : value };
  }
  if (
    value === undefined ||
    kind === 'function' ||
    kind === 'symbol' ||
    kind === 'bigint'
  ) {
    return { ok: false };
  }

  if (depth > MAX_EXPLAIN_DEPTH) return { ok: false };
  if (seen.has(value)) return { ok: false };
  if (types.isProxy(value) || types.isStringObject(value)) return { ok: false };

  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    return { ok: false };
  }

  let isView = false;
  try {
    isView = ArrayBuffer.isView(value);
  } catch {
    return { ok: false };
  }
  if (isView) return { ok: false };

  seen.add(value);
  try {
    if (isArr) {
      let len = 0;
      try {
        len = value.length;
      } catch {
        return { ok: false };
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        len > state.remaining
      ) {
        return { ok: false };
      }
      const out = [];
      for (let i = 0; i < len; i += 1) {
        let hasIndex = false;
        try {
          hasIndex = Object.prototype.hasOwnProperty.call(value, i);
        } catch {
          return { ok: false };
        }
        if (!hasIndex) return { ok: false };
        let item;
        try {
          item = value[i];
        } catch {
          return { ok: false };
        }
        const snapped = snapshotBoundedInner(item, seen, depth + 1, state);
        if (!snapped.ok) return { ok: false };
        out.push(snapped.value);
      }
      return { ok: true, value: out };
    }

    let keys;
    try {
      keys = Object.keys(value);
    } catch {
      return { ok: false };
    }
    if (keys.length > state.remaining) return { ok: false };

    const out = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      let prop;
      try {
        prop = value[key];
      } catch {
        return { ok: false };
      }
      if (prop === undefined) {
        if (state.remaining <= 0) return { ok: false };
        state.remaining -= 1;
        Object.defineProperty(out, key, {
          value: undefined,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        continue;
      }
      const snapped = snapshotBoundedInner(prop, seen, depth + 1, state);
      if (!snapped.ok) return { ok: false };
      Object.defineProperty(out, key, {
        value: snapped.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

function snapshotBoundedJson(value) {
  return snapshotBoundedInner(value, new Set(), 0, {
    remaining: MAX_EXPLAIN_ELEMENTS,
  });
}

function sanitizeFrontiers(rawFrontiers, budget) {
  if (!isObjectRecord(rawFrontiers)) return undefined;
  const out = {};
  for (const frontier of FRONTIERS) {
    out[frontier] = safeStringArray(safeOwn(rawFrontiers, frontier), budget);
  }
  return out;
}

function sanitizeGrounding(planAnchor, budget) {
  if (!isObjectRecord(planAnchor)) return null;
  const mode = safeOwn(planAnchor, 'mode');
  if (mode === 'supplied') {
    const witness = [];
    for (const row of safeArray(safeOwn(planAnchor, 'witness'), budget)) {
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

// Read context.plan.anchor into plain data exactly once. Every property and
// witness element is read a single time; hostile or unsnapshottable parts are
// dropped and mark the copy as damaged. The copy feeds BOTH admissionsFor
// (only when undamaged) and sanitizeGrounding, so the two can never disagree.
function readAnchorOnce(raw) {
  if (!isObjectRecord(raw)) return { value: raw, damaged: raw !== undefined };
  if (isExoticOrIndexedObject(raw)) {
    return { value: undefined, damaged: true };
  }
  let damaged = false;
  const budget = { remaining: MAX_EXPLAIN_ELEMENTS };
  const copyRecord = (record, onKey) => {
    let keys;
    try {
      keys = Object.keys(record);
    } catch {
      damaged = true;
      return undefined;
    }
    if (keys.length > budget.remaining) {
      damaged = true;
      return undefined;
    }
    budget.remaining -= keys.length;
    const out = {};
    for (const key of keys) {
      if (budget.remaining <= 0) {
        damaged = true;
        break;
      }
      let prop;
      try {
        prop = record[key];
      } catch {
        damaged = true;
        continue;
      }
      const copied = onKey(key, prop);
      if (!copied.ok) {
        damaged = true;
        continue;
      }
      Object.defineProperty(out, key, {
        value: copied.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  };
  // Every property snapshot charges the single shared budget so many keys
  // that alias one large value cannot multiply the work.
  const strict = (prop) => {
    if (prop === undefined) return { ok: true, value: undefined };
    if (budget.remaining <= 0) return { ok: false };
    return snapshotBoundedInner(prop, new Set(), 0, budget);
  };
  const copyRow = (row) => {
    if (!isObjectRecord(row) || isExoticOrIndexedObject(row)) {
      return { ok: false };
    }
    const value = copyRecord(row, (_key, prop) => strict(prop));
    return value === undefined ? { ok: false } : { ok: true, value };
  };
  const copyWitness = (prop) => {
    let isArr = false;
    try {
      isArr = Array.isArray(prop);
    } catch {
      return { ok: false };
    }
    if (!isArr || types.isProxy(prop)) return strict(prop);
    let len = 0;
    try {
      len = prop.length;
    } catch {
      return { ok: false };
    }
    if (!Number.isSafeInteger(len) || len < 0 || len > budget.remaining) {
      return { ok: false };
    }
    budget.remaining -= len;
    const rows = [];
    for (let i = 0; i < len; i += 1) {
      let item;
      try {
        if (!Object.prototype.hasOwnProperty.call(prop, i)) {
          damaged = true;
          continue;
        }
        item = prop[i];
      } catch {
        damaged = true;
        continue;
      }
      const row = copyRow(item);
      if (!row.ok) {
        damaged = true;
        continue;
      }
      rows.push(row.value);
    }
    return { ok: true, value: rows };
  };
  const value = copyRecord(raw, (key, prop) =>
    key === 'witness' ? copyWitness(prop) : strict(prop)
  );
  return { value, damaged: damaged || value === undefined };
}

const DAMAGED_ANCHOR = Symbol('damaged-anchor');

// Bounded snapshot of the plan that reuses the single pre-read anchor value
// (already a plain immutable snapshot, so no getter on it runs again).
function snapshotPlan(plan, planAnchor) {
  if (!isObjectRecord(plan) || types.isProxy(plan)) return { ok: false };
  // A plan is never a boxed String or a TypedArray/DataView; reject them in
  // O(1) before Object.keys would enumerate millions of index keys.
  if (types.isStringObject(plan)) return { ok: false };
  let isView = false;
  try {
    isView = ArrayBuffer.isView(plan);
  } catch {
    return { ok: false };
  }
  if (isView) return { ok: false };
  let keys;
  try {
    keys = Object.keys(plan);
  } catch {
    return { ok: false };
  }
  if (keys.length > MAX_EXPLAIN_ELEMENTS) return { ok: false };
  const shallow = {};
  for (const key of keys) {
    let prop;
    try {
      if (key === 'anchor' && planAnchor === DAMAGED_ANCHOR) {
        return { ok: false };
      }
      prop = key === 'anchor' ? planAnchor : plan[key];
    } catch {
      return { ok: false };
    }
    Object.defineProperty(shallow, key, {
      value: prop,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return snapshotBoundedJson(shallow);
}

function admissionsFor(graph, planSnap, query) {
  if (typeof query !== 'string') return [];
  if (!planSnap || !planSnap.ok) return [];
  const graphSnap = snapshotBoundedJson(graph);
  if (!graphSnap.ok) return [];
  let validated;
  let prepared;
  try {
    validated = validatePlan(planSnap.value);
    prepared = prepareGraph(graphSnap.value);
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

// Index admissions once in O(A log A) so the witness loop stays linear.
// Nested Maps keep arbitrary ids (including '\0' and '__proto__') safe.
function indexAdmissions(admissions) {
  const applicableByEvidenceId = new Map();
  const requirementsByFrontierAndEvidenceId = new Map();
  for (const admission of admissions) {
    const { evidenceId, frontier } = admission;
    applicableByEvidenceId.set(
      evidenceId,
      applicableByEvidenceId.get(evidenceId) === true ||
        admission.applicable === true
    );
    if (!admission.applicable) continue;
    let byEvidence = requirementsByFrontierAndEvidenceId.get(frontier);
    if (!byEvidence) {
      byEvidence = new Map();
      requirementsByFrontierAndEvidenceId.set(frontier, byEvidence);
    }
    let list = byEvidence.get(evidenceId);
    if (!list) {
      list = [];
      byEvidence.set(evidenceId, list);
    }
    for (const requirement of admission.requirements) list.push(requirement);
  }
  for (const byEvidence of requirementsByFrontierAndEvidenceId.values()) {
    for (const list of byEvidence.values()) list.sort(compareText);
  }
  return { applicableByEvidenceId, requirementsByFrontierAndEvidenceId };
}

// Fresh per-row copy that charges the shared budget; truncates when spent.
function chargeClone(list, budget, map) {
  const n = Math.min(list.length, Math.max(0, budget.remaining));
  budget.remaining -= n;
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) out[i] = map ? map(list[i]) : list[i];
  return out;
}

function uniqueStrings(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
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

  const budget = { remaining: MAX_EXPLAIN_ELEMENTS };

  const plan = safeOwn(context, 'plan');
  const graph = safeOwn(context, 'graph');
  const query = safeOwn(context, 'query');
  // Read plan.anchor exactly once: admissions and grounding share that value.
  // Snapshot it once into plain data so admissionsFor and sanitizeGrounding
  // both read the same values; no getter under plan.anchor runs twice.
  const anchorOnce = readAnchorOnce(safeOwn(plan, 'anchor'));
  const planAnchor = anchorOnce.value;
  const planSnap = snapshotPlan(
    plan,
    anchorOnce.damaged ? DAMAGED_ANCHOR : planAnchor
  );
  const admissions = admissionsFor(graph, planSnap, query);
  const admissionIndex = indexAdmissions(admissions);

  const rawStatus = safeOwn(kar, 'status');
  const status = typeof rawStatus === 'string' ? rawStatus : 'UNKNOWN';
  const evidenceIds = safeStringArray(safeOwn(kar, 'evidenceIds'), budget);
  const selected = new Set(evidenceIds);

  const choiceById = new Map();
  for (const choice of safeArray(safeOwn(kar, 'choices'), budget)) {
    if (!isObjectRecord(choice)) continue;
    const choiceEvidenceId = safeOwn(choice, 'evidenceId');
    if (typeof choiceEvidenceId === 'string') {
      choiceById.set(
        choiceEvidenceId,
        uniqueStrings(safeStringArray(safeOwn(choice, 'frontiers'), budget))
      );
    }
  }

  const normalizedWitnesses = [];
  for (const rawWitness of safeArray(safeOwn(kar, 'witnesses'), budget)) {
    if (!isObjectRecord(rawWitness)) continue;
    const frontier = safeOwn(rawWitness, 'frontier');
    const evidenceId = safeOwn(rawWitness, 'evidenceId');
    if (typeof frontier !== 'string' || typeof evidenceId !== 'string')
      continue;
    const rawAnchorId = safeOwn(rawWitness, 'anchorId');
    const anchorId = typeof rawAnchorId === 'string' ? rawAnchorId : undefined;
    const relations = [];
    for (const step of safeArray(safeOwn(rawWitness, 'path'), budget)) {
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
  // Nested frontier -> Set(evidenceId) avoids delimiter collisions.
  const seen = new Map();
  for (const witness of normalizedWitnesses) {
    let seenIds = seen.get(witness.frontier);
    if (!seenIds) {
      seenIds = new Set();
      seen.set(witness.frontier, seenIds);
    }
    if (seenIds.has(witness.evidenceId)) continue;
    seenIds.add(witness.evidenceId);
    evidence.push({
      evidenceId: witness.evidenceId,
      frontier: witness.frontier,
      selected: selected.has(witness.evidenceId),
      anchorId: witness.anchorId,
      relations: witness.relations,
      applicable: admissionIndex.applicableByEvidenceId.has(witness.evidenceId)
        ? admissionIndex.applicableByEvidenceId.get(witness.evidenceId)
        : null,
      requirements: chargeClone(
        admissionIndex.requirementsByFrontierAndEvidenceId
          .get(witness.frontier)
          ?.get(witness.evidenceId) ?? [],
        budget,
        (requirement) => ({ frontier: witness.frontier, requirement })
      ),
      satisfiedFrontiers: chargeClone(
        choiceById.get(witness.evidenceId) ?? [],
        budget
      ),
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

  const frontiers = sanitizeFrontiers(safeOwn(kar, 'frontiers'), budget);
  const grounding = sanitizeGrounding(planAnchor, budget);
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
