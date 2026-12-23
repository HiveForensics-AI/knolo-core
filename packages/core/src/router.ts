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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_KEYS = Object.keys;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasOwn(obj: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, obj, [key]);
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return hasOwn(obj, key) ? obj[key] : undefined;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function snapshotCandidates(rawCandidates: unknown): RouteCandidateV1[] | null {
  if (!isArraySafe(rawCandidates)) return null;
  const len = rawCandidates.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 1 ||
    Object.is(len, -0)
  ) {
    return null;
  }
  const out: RouteCandidateV1[] = [];
  for (let i = 0; i < len; i++) {
    if (!hasOwn(rawCandidates, i)) return null;
    const candidate = rawCandidates[i];
    if (rawCandidates.length !== len) return null;
    if (!isPlainRecord(candidate)) return null;
    const agentId = ownField(candidate, 'agentId');
    const score = ownField(candidate, 'score');
    const why = ownField(candidate, 'why');
    if (typeof agentId !== 'string' || !agentId.trim()) return null;
    if (
      typeof score !== 'number' ||
      !Number.isFinite(score) ||
      Object.is(score, -0) ||
      score < 0 ||
      score > 1
    ) {
      return null;
    }
    if (why !== undefined && typeof why !== 'string') return null;
    out.push(why === undefined ? { agentId, score } : { agentId, score, why });
  }
  return out;
}

export function isRouteDecisionV1(x: unknown): x is RouteDecisionV1 {
  try {
    if (!isPlainRecord(x)) return false;

    const type = ownField(x, 'type');
    const selected = ownField(x, 'selected');
    const rawCandidates = ownField(x, 'candidates');
    const rawNeedsTools = ownField(x, 'needsTools');
    const intent = ownField(x, 'intent');
    const entities = ownField(x, 'entities');
    const risk = ownField(x, 'risk');

    if (type !== 'route_decision') return false;
    if (typeof selected !== 'string' || !selected.trim()) return false;
    if (intent !== undefined && typeof intent !== 'string') return false;
    if (entities !== undefined && !isPlainRecord(entities)) return false;
    if (
      risk !== undefined &&
      risk !== 'low' &&
      risk !== 'med' &&
      risk !== 'high'
    ) {
      return false;
    }

    if (rawNeedsTools !== undefined) {
      if (!isArraySafe(rawNeedsTools)) return false;
      const toolLen = rawNeedsTools.length;
      if (
        typeof toolLen !== 'number' ||
        !Number.isSafeInteger(toolLen) ||
        toolLen < 0 ||
        Object.is(toolLen, -0)
      ) {
        return false;
      }
      for (let i = 0; i < toolLen; i++) {
        if (!hasOwn(rawNeedsTools, i)) return false;
        const toolId = rawNeedsTools[i];
        if (rawNeedsTools.length !== toolLen) return false;
        if (typeof toolId !== 'string') return false;
      }
    }

    return snapshotCandidates(rawCandidates) !== null;
  } catch {
    return false;
  }
}

// Route decisions usually come from model output, so an agent id such as
// "constructor" or "__proto__" must not resolve through Object.prototype.
function isRegisteredAgent(
  agentRegistry: Record<string, AgentDefinitionV1>,
  agentId: string
): boolean {
  return (
    isPlainRecord(agentRegistry) &&
    hasOwn(agentRegistry, agentId) &&
    Boolean(agentRegistry[agentId])
  );
}

export function validateRouteDecisionV1(
  decision: RouteDecisionV1,
  agentRegistry: Record<string, AgentDefinitionV1>
): { ok: true } | { ok: false; error: string } {
  if (!isPlainRecord(agentRegistry)) {
    return { ok: false, error: 'agentRegistry must be a plain object' };
  }
  if (!isPlainRecord(decision)) {
    return { ok: false, error: 'decision must be a plain object' };
  }
  const selected = ownField(
    decision as unknown as Record<string, unknown>,
    'selected'
  );
  if (typeof selected !== 'string' || !selected.trim()) {
    return { ok: false, error: 'selected agent is invalid' };
  }
  if (!isRegisteredAgent(agentRegistry, selected)) {
    return {
      ok: false,
      error: `selected agent is not registered: ${selected}`,
    };
  }

  const candidates = snapshotCandidates(
    ownField(decision as unknown as Record<string, unknown>, 'candidates')
  );
  if (!candidates) {
    return { ok: false, error: 'decision candidates are malformed' };
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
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
  if (!isPlainRecord(agentRegistry)) {
    return { agentId: '', reason: 'fallback' };
  }
  const decisionRecord = isPlainRecord(decision)
    ? (decision as unknown as Record<string, unknown>)
    : null;
  const selected = decisionRecord
    ? ownField(decisionRecord, 'selected')
    : undefined;
  if (
    typeof selected === 'string' &&
    isRegisteredAgent(agentRegistry, selected)
  ) {
    return { agentId: selected, reason: 'selected' };
  }

  const candidates = decisionRecord
    ? snapshotCandidates(ownField(decisionRecord, 'candidates'))
    : null;
  if (candidates) {
    const sortedCandidates = [...candidates].sort(
      (a, b) =>
        b.score - a.score ||
        (a.agentId < b.agentId ? -1 : a.agentId > b.agentId ? 1 : 0)
    );
    for (const candidate of sortedCandidates) {
      if (isRegisteredAgent(agentRegistry, candidate.agentId)) {
        return { agentId: candidate.agentId, reason: 'top_candidate' };
      }
    }
  }

  const fallbackAgentId = isPlainRecord(opts)
    ? ownField(opts as unknown as Record<string, unknown>, 'fallbackAgentId')
    : undefined;
  if (
    typeof fallbackAgentId === 'string' &&
    fallbackAgentId &&
    isRegisteredAgent(agentRegistry, fallbackAgentId)
  ) {
    return { agentId: fallbackAgentId, reason: 'fallback' };
  }

  const defaultAgentId = OBJ_KEYS(agentRegistry)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .find((agentId) => isRegisteredAgent(agentRegistry, agentId));
  if (defaultAgentId) {
    return { agentId: defaultAgentId, reason: 'fallback' };
  }

  return { agentId: '', reason: 'fallback' };
}
