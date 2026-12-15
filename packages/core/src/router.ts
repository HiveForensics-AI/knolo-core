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

const RISK_LEVELS = new Set(['low', 'med', 'high']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

export function isRouteDecisionV1(x: unknown): x is RouteDecisionV1 {
  if (!isPlainRecord(x)) return false;

  if (!own(x, 'type') || x.type !== 'route_decision') return false;
  if (
    !own(x, 'selected') ||
    typeof x.selected !== 'string' ||
    !x.selected.trim()
  ) {
    return false;
  }
  if (
    own(x, 'intent') &&
    x.intent !== undefined &&
    typeof x.intent !== 'string'
  ) {
    return false;
  }
  if (
    own(x, 'entities') &&
    x.entities !== undefined &&
    !isPlainRecord(x.entities)
  ) {
    return false;
  }
  if (
    own(x, 'risk') &&
    x.risk !== undefined &&
    (typeof x.risk !== 'string' || !RISK_LEVELS.has(x.risk))
  ) {
    return false;
  }
  if (
    !own(x, 'candidates') ||
    !Array.isArray(x.candidates) ||
    x.candidates.length < 1
  ) {
    return false;
  }
  if (own(x, 'needsTools') && x.needsTools !== undefined) {
    if (!Array.isArray(x.needsTools)) return false;
    for (let i = 0; i < x.needsTools.length; i += 1) {
      if (!own(x.needsTools, i) || typeof x.needsTools[i] !== 'string') {
        return false;
      }
    }
  }

  for (let i = 0; i < x.candidates.length; i += 1) {
    if (!own(x.candidates, i)) return false;
    const candidate = x.candidates[i];
    if (!isPlainRecord(candidate)) return false;

    if (
      !own(candidate, 'agentId') ||
      typeof candidate.agentId !== 'string' ||
      !candidate.agentId.trim()
    ) {
      return false;
    }
    if (
      !own(candidate, 'score') ||
      typeof candidate.score !== 'number' ||
      !Number.isFinite(candidate.score) ||
      Object.is(candidate.score, -0)
    ) {
      return false;
    }
    if (candidate.score < 0 || candidate.score > 1) return false;
    if (
      own(candidate, 'why') &&
      candidate.why !== undefined &&
      typeof candidate.why !== 'string'
    ) {
      return false;
    }
  }

  return true;
}

// Route decisions usually come from model output, so an agent id such as
// "constructor" or "__proto__" must not resolve through Object.prototype.
function isRegisteredAgent(
  agentRegistry: Record<string, AgentDefinitionV1>,
  agentId: string
): boolean {
  return (
    isPlainRecord(agentRegistry) &&
    own(agentRegistry, agentId) &&
    Boolean(agentRegistry[agentId])
  );
}

export function validateRouteDecisionV1(
  decision: RouteDecisionV1,
  agentRegistry: Record<string, AgentDefinitionV1>
): { ok: true } | { ok: false; error: string } {
  if (!isRegisteredAgent(agentRegistry, decision.selected)) {
    return {
      ok: false,
      error: `selected agent is not registered: ${decision.selected}`,
    };
  }

  const seen = new Set<string>();
  for (const candidate of decision.candidates) {
    if (seen.has(candidate.agentId)) {
      return {
        ok: false,
        error: `duplicate candidate agentId: ${candidate.agentId}`,
      };
    }
    seen.add(candidate.agentId);

    if (!isRegisteredAgent(agentRegistry, candidate.agentId)) {
      return {
        ok: false,
        error: `candidate agent is not registered: ${candidate.agentId}`,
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
  if (isRegisteredAgent(agentRegistry, decision.selected)) {
    return { agentId: decision.selected, reason: 'selected' };
  }

  const sortedCandidates = [...decision.candidates].sort(
    (a, b) =>
      b.score - a.score ||
      (a.agentId < b.agentId ? -1 : a.agentId > b.agentId ? 1 : 0)
  );
  for (const candidate of sortedCandidates) {
    if (isRegisteredAgent(agentRegistry, candidate.agentId)) {
      return { agentId: candidate.agentId, reason: 'top_candidate' };
    }
  }

  if (
    opts.fallbackAgentId &&
    isRegisteredAgent(agentRegistry, opts.fallbackAgentId)
  ) {
    return { agentId: opts.fallbackAgentId, reason: 'fallback' };
  }

  const defaultAgentId = Object.keys(agentRegistry)
    .sort()
    .find((agentId) => isRegisteredAgent(agentRegistry, agentId));
  if (defaultAgentId) {
    return { agentId: defaultAgentId, reason: 'fallback' };
  }

  return { agentId: '', reason: 'fallback' };
}
