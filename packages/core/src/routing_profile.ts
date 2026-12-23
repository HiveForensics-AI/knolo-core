import type { AgentDefinitionV1, AgentToolPolicy } from './agent.js';
import type { Pack } from './pack.js';

const MAX_DISCOVERABILITY_ITEMS = 20;

export interface AgentRoutingProfileV1 {
  agentId: string;
  namespace?: string;
  heading?: string;
  description?: string;
  tags: string[];
  examples: string[];
  capabilities: string[];
  toolPolicy?: unknown;
  toolPolicySummary?: {
    mode: 'allow_all' | 'deny_all' | 'mixed' | 'unknown';
    allowed?: string[];
    denied?: string[];
  };
}

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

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

function hasBuiltinBrand(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(TYPED_ARRAY_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
  } catch {
    return false;
  }
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value)) {
    return false;
  }
  if (value instanceof Error) return false;
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
}

function ownProp<T extends object, K extends string>(obj: T, key: K): unknown {
  return HAS_OWN.call(obj, key)
    ? (obj as Record<string, unknown>)[key]
    : undefined;
}

export function getAgentRoutingProfileV1(
  agent: AgentDefinitionV1
): AgentRoutingProfileV1 {
  if (!isRecord(agent)) {
    throw new TypeError('Agent definition must be an object.');
  }
  const rawId = ownProp(agent, 'id');
  if (typeof rawId !== 'string' || !rawId.trim()) {
    throw new TypeError(
      'Agent definition must have an own non-empty string id.'
    );
  }
  const rawMetadata = ownProp(agent, 'metadata');
  const metadata = isRecord(rawMetadata)
    ? (rawMetadata as Record<string, string | number | boolean | null>)
    : {};
  const rawDescription = ownProp(agent, 'description');
  const description =
    typeof rawDescription === 'string' ? rawDescription : undefined;
  const rawToolPolicy = ownProp(agent, 'toolPolicy');
  const heading = getStringMetadata(metadata, 'heading');
  const namespace = getPrimaryNamespace(agent);
  const { toolPolicy, toolPolicySummary } = snapshotToolPolicy(rawToolPolicy);

  return {
    agentId: rawId,
    namespace,
    heading,
    description,
    tags: parseDiscoverabilityList(ownProp(metadata, 'tags')),
    examples: parseDiscoverabilityList(ownProp(metadata, 'examples')),
    capabilities: parseDiscoverabilityList(ownProp(metadata, 'capabilities')),
    toolPolicy,
    toolPolicySummary,
  };
}

export function getPackRoutingProfilesV1(pack: Pack): AgentRoutingProfileV1[] {
  if (!isRecord(pack)) {
    throw new TypeError('Pack must be an object.');
  }
  const meta = ownProp(pack, 'meta');
  if (!isRecord(meta)) {
    return [];
  }
  const registry = ownProp(meta, 'agents');
  if (!isRecord(registry)) {
    return [];
  }
  const rawAgents = ownProp(registry, 'agents');
  if (!Array.isArray(rawAgents)) {
    return [];
  }
  const len = rawAgents.length;
  const profiles: AgentRoutingProfileV1[] = [];
  for (let i = 0; i < len; i += 1) {
    if (rawAgents.length !== len) {
      throw new TypeError('Pack agents array mutated during iteration.');
    }
    if (!HAS_OWN.call(rawAgents, i)) {
      throw new TypeError(`Pack agents[${i}] must not be a sparse hole.`);
    }
    profiles.push(getAgentRoutingProfileV1(rawAgents[i] as AgentDefinitionV1));
  }
  if (rawAgents.length !== len) {
    throw new TypeError('Pack agents array mutated during iteration.');
  }
  return profiles;
}

function getPrimaryNamespace(
  agent: Record<string, unknown>
): string | undefined {
  const retrievalDefaults = ownProp(agent, 'retrievalDefaults');
  if (!isRecord(retrievalDefaults)) return undefined;
  const namespaces = ownProp(retrievalDefaults, 'namespace');
  if (!Array.isArray(namespaces) || namespaces.length === 0) return undefined;
  if (!HAS_OWN.call(namespaces, 0)) return undefined;
  const first = namespaces[0];
  if (typeof first === 'string') {
    const normalized = first.trim();
    if (normalized) return normalized;
  }
  return undefined;
}

function getStringMetadata(
  metadata: Record<string, string | number | boolean | null>,
  key: string
): string | undefined {
  const value = ownProp(metadata, key);
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim();
  return normalized ? normalized : undefined;
}

function parseDiscoverabilityList(value: unknown): string[] {
  if (typeof value !== 'string') return [];

  const raw = value.trim();
  if (!raw) return [];

  let parsed: string[];
  if (raw.startsWith('[')) {
    parsed = parseJsonArrayString(raw);
  } else if (raw.includes('\n')) {
    parsed = raw.split('\n');
  } else {
    parsed = raw.split(',');
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < parsed.length; i += 1) {
    if (!HAS_OWN.call(parsed, i)) continue;
    const normalized = parsed[i].trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    deduped.push(normalized);
    if (deduped.length >= MAX_DISCOVERABILITY_ITEMS) break;
  }

  return deduped;
}

function parseJsonArrayString(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    for (let i = 0; i < parsed.length; i += 1) {
      if (!HAS_OWN.call(parsed, i)) continue;
      const item = parsed[i];
      if (typeof item === 'string') out.push(item);
    }
    return out;
  } catch {
    return [];
  }
}

function snapshotToolPolicy(policy: unknown): {
  toolPolicy: unknown;
  toolPolicySummary: AgentRoutingProfileV1['toolPolicySummary'];
} {
  if (policy === undefined) {
    return {
      toolPolicy: undefined,
      toolPolicySummary: {
        mode: 'allow_all',
      },
    };
  }

  if (!isRecord(policy)) {
    return {
      toolPolicy: undefined,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }

  const mode = ownProp(policy, 'mode');
  const tools = ownProp(policy, 'tools');
  if (!Array.isArray(tools)) {
    return {
      toolPolicy: undefined,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }
  const len = tools.length;
  const copiedTools: string[] = [];
  for (let i = 0; i < len; i += 1) {
    if (tools.length !== len || !HAS_OWN.call(tools, i)) {
      return {
        toolPolicy: undefined,
        toolPolicySummary: {
          mode: 'unknown',
        },
      };
    }
    const item = tools[i];
    if (typeof item !== 'string') {
      return {
        toolPolicy: undefined,
        toolPolicySummary: {
          mode: 'unknown',
        },
      };
    }
    copiedTools.push(item);
  }
  if (tools.length !== len) {
    return {
      toolPolicy: undefined,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }

  if (mode === 'allow') {
    return {
      toolPolicy: {
        mode: 'allow',
        tools: [...copiedTools],
      },
      toolPolicySummary: {
        mode: 'mixed',
        allowed: copiedTools,
      },
    };
  }

  if (mode === 'deny') {
    return {
      toolPolicy: {
        mode: 'deny',
        tools: [...copiedTools],
      },
      toolPolicySummary: {
        mode: 'mixed',
        denied: copiedTools,
      },
    };
  }

  return {
    toolPolicy: undefined,
    toolPolicySummary: {
      mode: 'unknown',
    },
  };
}
