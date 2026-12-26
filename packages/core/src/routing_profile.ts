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

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_REGISTRY_PROBE: object = {};
const PROMISE_THEN = Promise.prototype.then;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const NOOP = (): void => {};

function hasInternalSlot(
  fn: (() => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

function hasErrorBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value)) return true;
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) {
    return true;
  }
  try {
    const proto = Object.getPrototypeOf(value);
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    ) {
      return true;
    }
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  if (ArrayBuffer.isView(value)) return false;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return false;
    } catch {
      /* not a TypedArray */
    }
  }
  if (hasInternalSlot(DATA_VIEW_BYTE_LENGTH, value)) return false;
  if (hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) return false;
  if (hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) return false;
  if (hasInternalSlot(MAP_SIZE, value)) return false;
  if (hasInternalSlot(SET_SIZE, value)) return false;
  if (hasInternalSlot(DATE_VALUE_OF, value)) return false;
  if (hasInternalSlot(REGEXP_SOURCE, value)) return false;
  if (hasInternalSlot(NUMBER_VALUE_OF, value)) return false;
  if (hasInternalSlot(STRING_VALUE_OF, value)) return false;
  if (hasInternalSlot(BOOLEAN_VALUE_OF, value)) return false;
  if (hasInternalSlot(SYMBOL_VALUE_OF, value)) return false;
  if (hasInternalSlot(BIGINT_VALUE_OF, value)) return false;
  try {
    WEAK_MAP_HAS.call(value, value);
    return false;
  } catch {
    /* not a WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return false;
  } catch {
    /* not a WeakSet */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return false;
  } catch {
    /* not a Promise */
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return false;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_REGISTRY_PROBE);
      return false;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  if (hasErrorBrand(value)) return false;
  if (OBJECT_TO_STRING.call(value) === '[object Arguments]') return false;
  return true;
}

function ownProp<T extends object, K extends string>(obj: T, key: K): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key)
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
  const { toolPolicy, toolPolicySummary } = snapshotToolPolicy(
    rawToolPolicy as AgentToolPolicy | undefined
  );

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
    if (!Object.prototype.hasOwnProperty.call(rawAgents, i)) {
      throw new TypeError(`Pack agents[${i}] must not be a sparse hole.`);
    }
    profiles.push(getAgentRoutingProfileV1(rawAgents[i] as AgentDefinitionV1));
  }
  if (rawAgents.length !== len) {
    throw new TypeError('Pack agents array mutated during profile extraction.');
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
  if (!Object.prototype.hasOwnProperty.call(namespaces, 0)) return undefined;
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
  for (const item of parsed) {
    const normalized = item.trim();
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
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function snapshotToolPolicy(policy?: AgentToolPolicy): {
  toolPolicy?: unknown;
  toolPolicySummary: NonNullable<AgentRoutingProfileV1['toolPolicySummary']>;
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
      toolPolicy: policy,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }

  const mode = ownProp(policy, 'mode');
  const tools = ownProp(policy, 'tools');
  if (!Array.isArray(tools)) {
    return {
      toolPolicy: policy,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }
  const len = tools.length;
  const copiedTools: string[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(tools, i)) {
      return {
        toolPolicy: policy,
        toolPolicySummary: {
          mode: 'unknown',
        },
      };
    }
    const entry = tools[i];
    if (typeof entry !== 'string' || !entry.trim()) {
      return {
        toolPolicy: policy,
        toolPolicySummary: {
          mode: 'unknown',
        },
      };
    }
    copiedTools.push(entry);
  }
  if (tools.length !== len) {
    return {
      toolPolicy: policy,
      toolPolicySummary: {
        mode: 'unknown',
      },
    };
  }

  if (mode === 'allow') {
    return {
      toolPolicy: { mode: 'allow', tools: [...copiedTools] },
      toolPolicySummary:
        copiedTools.length === 0
          ? {
              mode: 'deny_all',
              allowed: copiedTools,
            }
          : {
              mode: 'mixed',
              allowed: copiedTools,
            },
    };
  }

  if (mode === 'deny') {
    return {
      toolPolicy: { mode: 'deny', tools: [...copiedTools] },
      toolPolicySummary:
        copiedTools.length === 0
          ? {
              mode: 'allow_all',
              denied: copiedTools,
            }
          : {
              mode: 'mixed',
              denied: copiedTools,
            },
    };
  }

  return {
    toolPolicy: policy,
    toolPolicySummary: {
      mode: 'unknown',
    },
  };
}
