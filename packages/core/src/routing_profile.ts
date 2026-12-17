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

function ownProp<T extends object, K extends string>(
  obj: T,
  key: K
): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key)
    ? (obj as Record<string, unknown>)[key]
    : undefined;
}

export function getAgentRoutingProfileV1(
  agent: AgentDefinitionV1
): AgentRoutingProfileV1 {
  const metadata =
    agent.metadata &&
    typeof agent.metadata === 'object' &&
    !Array.isArray(agent.metadata)
      ? agent.metadata
      : {};
  const heading = getStringMetadata(metadata, 'heading');
  const namespace = getPrimaryNamespace(agent);

  return {
    agentId: agent.id,
    namespace,
    heading,
    description: agent.description,
    tags: parseDiscoverabilityList(ownProp(metadata, 'tags')),
    examples: parseDiscoverabilityList(ownProp(metadata, 'examples')),
    capabilities: parseDiscoverabilityList(ownProp(metadata, 'capabilities')),
    toolPolicy: agent.toolPolicy,
    toolPolicySummary: summarizeToolPolicy(agent.toolPolicy),
  };
}

export function getPackRoutingProfilesV1(pack: Pack): AgentRoutingProfileV1[] {
  const agents = pack.meta.agents?.agents ?? [];
  return agents.map((agent) => getAgentRoutingProfileV1(agent));
}

function getPrimaryNamespace(agent: AgentDefinitionV1): string | undefined {
  const namespaces = agent.retrievalDefaults?.namespace;
  if (!Array.isArray(namespaces)) return undefined;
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
  if (!policy) {
    return {
      mode: 'allow_all',
    };
  }

  if (typeof policy !== 'object' || Array.isArray(policy)) {
    return {
      mode: 'unknown',
    };
  }

  const mode = ownProp(policy, 'mode');
  const tools = ownProp(policy, 'tools');
  if (
    !Array.isArray(tools) ||
    !tools.every((tool): tool is string => typeof tool === 'string')
  ) {
    return {
      mode: 'unknown',
    };
  }

  if (mode === 'allow') {
    return {
      mode: 'mixed',
      allowed: [...tools],
    };
  }

  if (mode === 'deny') {
    return {
      mode: 'mixed',
      denied: [...tools],
    };
  }

  return {
    mode: 'unknown',
  };
}
