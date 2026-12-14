import type { AgentDefinitionV1 } from './agent.js';

export interface RouteCandidateV1 {
  agentId: string;
  score: number;
  why?: string;
}

export interface RouteDecisionV1 {
  type: 'route_decision';
  intent?: string;
  entities?: Record<string, unknown>;
  candidates: RouteCandidateV1[];
  selected: string;
  needsTools?: string[];
  risk?: 'low' | 'med' | 'high';
}

export function isRouteDecisionV1(x: unknown): x is RouteDecisionV1 {
  if (!x || typeof x !== 'object') return false;

  const v = x as Partial<RouteDecisionV1>;
  if (v.type !== 'route_decision') return false;
  if (typeof v.selected !== 'string' || !v.selected.trim()) return false;
  if (!Array.isArray(v.candidates) || v.candidates.length < 1) return false;
  if (
    v.needsTools !== undefined &&
    (!Array.isArray(v.needsTools) ||
      v.needsTools.some((toolId) => typeof toolId !== 'string'))
  ) {
    return false;
  }

  for (const candidate of v.candidates) {
    if (!candidate || typeof candidate !== 'object') return false;

    const c = candidate as Partial<RouteCandidateV1>;
    if (typeof c.agentId !== 'string' || !c.agentId.trim()) return false;
    if (typeof c.score !== 'number' || !Number.isFinite(c.score)) return false;
    if (c.score < 0 || c.score > 1) return false;
    if (c.why !== undefined && typeof c.why !== 'string') return false;
  }

  return true;
}

// A brand check: Object.prototype.toString() reads Symbol.toStringTag, which
// any object can set, but String.prototype.valueOf() only accepts a String
// object (or a string).
function isStringObject(value: object): boolean {
  try {
    String.prototype.valueOf.call(value);
    return true;
  } catch {
    return false;
  }
}

// Checks the container only; entries are checked by registeredAgentId().
function isAgentRegistry(value: unknown): value is Record<string, unknown> {
  // Strings, String objects and arrays would match agent ids through their
  // indices or "length", and typed arrays through their indices, so they are
  // not registries. A DataView has no such keys but holds binary data, not
  // agents, so ArrayBuffer.isView() rejects it with the typed arrays.
  // Functions are not keyed objects either.
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !ArrayBuffer.isView(value) &&
    !isStringObject(value)
  );
}

// Route decisions usually come from model output, so an agent id such as
// "constructor" or "__proto__" must not resolve through Object.prototype.
// Only a non-empty string can name an agent: hasOwnProperty would coerce
// ["support.agent"] into the key "support.agent", and an own "" key would be
// returned as the empty "no agent" sentinel.
function registeredAgentId(
  agentRegistry: Record<string, AgentDefinitionV1>,
  agentId: unknown
): string | undefined {
  if (typeof agentId !== 'string' || agentId.length === 0) return undefined;
  if (!isAgentRegistry(agentRegistry)) return undefined;
  if (!Object.prototype.hasOwnProperty.call(agentRegistry, agentId)) {
    return undefined;
  }
  const entry: unknown = agentRegistry[agentId];
  return typeof entry === 'object' && entry !== null && !Array.isArray(entry)
    ? agentId
    : undefined;
}

function agentIdError(role: string, agentId: unknown): string | undefined {
  if (typeof agentId === 'string' && agentId.length > 0) return undefined;
  const got =
    agentId === null
      ? 'null'
      : Array.isArray(agentId)
        ? 'an array'
        : agentId === ''
          ? 'an empty string'
          : typeof agentId;
  return `${role} agent id must be a non-empty string, got ${got}`;
}

// Order by UTF-16 code units, the same order as Array.prototype.sort() with no
// comparator. localeCompare() depends on the host's ICU locale, which would let
// the same input produce different results on different machines.
function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function validateRouteDecisionV1(
  decision: RouteDecisionV1,
  agentRegistry: Record<string, AgentDefinitionV1>
): { ok: true } | { ok: false; error: string } {
  if (
    typeof decision !== 'object' ||
    decision === null ||
    Array.isArray(decision)
  ) {
    return { ok: false, error: 'route decision must be an object' };
  }
  if (!isAgentRegistry(agentRegistry)) {
    return {
      ok: false,
      error:
        'agent registry must be an object keyed by agent id, not a primitive, a function, an array, an ArrayBuffer view or a String object',
    };
  }

  // Read each field at most once, and only when it is needed: a getter could
  // return a different value each time. Candidates are not read after an
  // invalid selected id.
  const fields = decision as { selected?: unknown; candidates?: unknown };
  const selected: unknown = fields.selected;
  const selectedError = agentIdError('selected', selected);
  if (selectedError) return { ok: false, error: selectedError };
  if (!registeredAgentId(agentRegistry, selected)) {
    return {
      ok: false,
      error: `selected agent is not registered: ${selected as string}`,
    };
  }

  const candidates: unknown = fields.candidates;
  if (!Array.isArray(candidates)) {
    return { ok: false, error: 'candidates must be an array' };
  }

  const seen = new Set<string>();
  for (const candidate of candidates as unknown[]) {
    if (
      typeof candidate !== 'object' ||
      candidate === null ||
      Array.isArray(candidate)
    ) {
      return {
        ok: false,
        error: `candidate must be an object, got ${
          candidate === null
            ? 'null'
            : Array.isArray(candidate)
              ? 'an array'
              : typeof candidate
        }`,
      };
    }
    const agentId: unknown = (candidate as { agentId?: unknown }).agentId;
    const candidateError = agentIdError('candidate', agentId);
    if (candidateError) return { ok: false, error: candidateError };
    const id = agentId as string;

    if (seen.has(id)) {
      return {
        ok: false,
        error: `duplicate candidate agentId: ${id}`,
      };
    }
    seen.add(id);

    if (!registeredAgentId(agentRegistry, id)) {
      return {
        ok: false,
        error: `candidate agent is not registered: ${id}`,
      };
    }
  }

  return { ok: true };
}

export function selectAgentIdFromRouteDecisionV1(
  decision: RouteDecisionV1,
  agentRegistry: Record<string, AgentDefinitionV1>,
  opts: { fallbackAgentId?: string } = {}
): { agentId: string; reason: 'selected' | 'top_candidate' | 'fallback' } {
  // Read each field at most once, and only when it is needed: a getter could
  // return a different value each time. A registered selected id is returned
  // before candidates are read. A decision that is not an object has no
  // fields.
  const fields = (
    typeof decision === 'object' &&
    decision !== null &&
    !Array.isArray(decision)
      ? decision
      : {}
  ) as { selected?: unknown; candidates?: unknown };
  const selected = registeredAgentId(agentRegistry, fields.selected);
  if (selected !== undefined) {
    return { agentId: selected, reason: 'selected' };
  }
  const rawCandidates: unknown = fields.candidates;

  // Keep only registered candidates before sorting, so a malformed entry never
  // reaches the comparator.
  const registered: Array<{ agentId: string; item: { score?: unknown } }> = [];
  const candidates: unknown[] = Array.isArray(rawCandidates)
    ? rawCandidates
    : [];
  for (const candidate of candidates) {
    if (
      typeof candidate !== 'object' ||
      candidate === null ||
      Array.isArray(candidate)
    ) {
      continue;
    }
    const item = candidate as { agentId?: unknown; score?: unknown };
    const id = registeredAgentId(agentRegistry, item.agentId);
    if (id === undefined) continue;
    registered.push({ agentId: id, item });
  }
  // One registered candidate wins whatever its score is, so its score is not
  // read.
  if (registered.length === 1) {
    return { agentId: registered[0].agentId, reason: 'top_candidate' };
  }
  // Each score is read once. A number, or a non-blank string such as '0.9'
  // (model output often quotes numbers), is ranked by its numeric value; any
  // other or non-finite score ranks last. In b.score - a.score || ..., NaN
  // would count as a tie and the score would be ignored.
  const ranked = registered.map(({ agentId, item }) => {
    const raw = item.score;
    const score =
      typeof raw === 'number'
        ? raw
        : typeof raw === 'string' && raw.trim() !== ''
          ? Number(raw)
          : Number.NaN;
    return { agentId, score: Number.isFinite(score) ? score : -Infinity };
  });
  ranked.sort(
    (a, b) =>
      (a.score === b.score ? 0 : b.score - a.score) ||
      compareCodeUnits(a.agentId, b.agentId)
  );
  if (ranked.length > 0) {
    return { agentId: ranked[0].agentId, reason: 'top_candidate' };
  }

  const fallbackAgentId = registeredAgentId(
    agentRegistry,
    opts?.fallbackAgentId
  );
  if (fallbackAgentId !== undefined) {
    return { agentId: fallbackAgentId, reason: 'fallback' };
  }

  const defaultAgentId = isAgentRegistry(agentRegistry)
    ? Object.keys(agentRegistry)
        .sort(compareCodeUnits)
        .find((agentId) => registeredAgentId(agentRegistry, agentId))
    : undefined;
  if (defaultAgentId) {
    return { agentId: defaultAgentId, reason: 'fallback' };
  }

  return { agentId: '', reason: 'fallback' };
}
