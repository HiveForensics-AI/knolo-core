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

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isExoticBuiltinObject(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_REGISTRY_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK, value)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
  } catch {
    return false;
  }
  if (isExoticBuiltinObject(value)) return false;
  return true;
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: string | number): unknown {
  return own(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

export function isRouteDecisionV1(x: unknown): x is RouteDecisionV1 {
  if (!isPlainRecord(x)) return false;

  const typeVal = ownField(x, 'type');
  if (typeVal !== 'route_decision') return false;
  const selected = ownField(x, 'selected');
  if (typeof selected !== 'string' || !selected.trim()) {
    return false;
  }
  const intent = ownField(x, 'intent');
  if (intent !== undefined && typeof intent !== 'string') {
    return false;
  }
  const entities = ownField(x, 'entities');
  if (entities !== undefined && !isPlainRecord(entities)) {
    return false;
  }
  const risk = ownField(x, 'risk');
  if (risk !== undefined && (typeof risk !== 'string' || !RISK_LEVELS.has(risk))) {
    return false;
  }
  const candidates = ownField(x, 'candidates');
  if (!Array.isArray(candidates) || candidates.length < 1) {
    return false;
  }
  const needsTools = ownField(x, 'needsTools');
  if (needsTools !== undefined) {
    if (!Array.isArray(needsTools)) return false;
    const toolsLen = needsTools.length;
    for (let i = 0; i < toolsLen; i += 1) {
      if (!own(needsTools, i) || typeof needsTools[i] !== 'string') {
        return false;
      }
    }
  }

  const candLen = candidates.length;
  for (let i = 0; i < candLen; i += 1) {
    if (!own(candidates, i)) return false;
    const candidate = candidates[i];
    if (!isPlainRecord(candidate)) return false;

    const agentId = ownField(candidate, 'agentId');
    if (typeof agentId !== 'string' || !agentId.trim()) {
      return false;
    }
    const score = ownField(candidate, 'score');
    if (
      typeof score !== 'number' ||
      !Number.isFinite(score) ||
      Object.is(score, -0) ||
      score < 0 ||
      score > 1
    ) {
      return false;
    }
    const why = ownField(candidate, 'why');
    if (why !== undefined && typeof why !== 'string') {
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
    (a, b) => b.score - a.score || (a.agentId < b.agentId ? -1 : a.agentId > b.agentId ? 1 : 0)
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
