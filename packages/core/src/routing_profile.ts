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

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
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

  return {
    agentId: rawId,
    namespace,
    heading,
    description,
    tags: parseDiscoverabilityList(ownProp(metadata, 'tags')),
    examples: parseDiscoverabilityList(ownProp(metadata, 'examples')),
    capabilities: parseDiscoverabilityList(ownProp(metadata, 'capabilities')),
    toolPolicy: rawToolPolicy,
    toolPolicySummary: summarizeToolPolicy(
      rawToolPolicy as AgentToolPolicy | undefined
    ),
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
  const profiles: AgentRoutingProfileV1[] = [];
  for (let i = 0; i < rawAgents.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawAgents, i)) {
      throw new TypeError(`Pack agents[${i}] must not be a sparse hole.`);
    }
    profiles.push(getAgentRoutingProfileV1(rawAgents[i] as AgentDefinitionV1));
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

function summarizeToolPolicy(
  policy?: AgentToolPolicy
): AgentRoutingProfileV1['toolPolicySummary'] {
  if (policy === undefined) {
    return {
      mode: 'allow_all',
    };
  }

  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    return {
      mode: 'unknown',
    };
  }

  const mode = ownProp(policy, 'mode');
  const tools = ownProp(policy, 'tools');
  if (!Array.isArray(tools)) {
    return {
      mode: 'unknown',
    };
  }
  const copiedTools: string[] = [];
  for (let i = 0; i < tools.length; i += 1) {
    if (
      !Object.prototype.hasOwnProperty.call(tools, i) ||
      typeof tools[i] !== 'string'
    ) {
      return {
        mode: 'unknown',
      };
    }
    copiedTools.push(tools[i]);
  }

  if (mode === 'allow') {
    return {
      mode: 'mixed',
      allowed: copiedTools,
    };
  }

  if (mode === 'deny') {
    return {
      mode: 'mixed',
      denied: copiedTools,
    };
  }

  return {
    mode: 'unknown',
  };
}
