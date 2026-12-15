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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

export function getAgentRoutingProfileV1(
  agent: AgentDefinitionV1
): AgentRoutingProfileV1 {
  if (
    !isPlainObject(agent) ||
    typeof ownField(agent, 'id') !== 'string' ||
    !(ownField(agent, 'id') as string).trim()
  ) {
    throw new Error('Invalid agent definition for routing profile.');
  }
  const rawMetadata = ownField(agent, 'metadata');
  const metadata = isPlainObject(rawMetadata) ? rawMetadata : {};
  const heading = getStringMetadata(metadata, 'heading');
  const namespace = getPrimaryNamespace(agent);
  const rawToolPolicy = ownField(agent, 'toolPolicy') as
    AgentToolPolicy | undefined;
  const rawDescription = ownField(agent, 'description');

  return {
    agentId: agent.id,
    namespace,
    heading,
    description:
      typeof rawDescription === 'string' ? rawDescription : undefined,
    tags: parseDiscoverabilityList(ownField(metadata, 'tags')),
    examples: parseDiscoverabilityList(ownField(metadata, 'examples')),
    capabilities: parseDiscoverabilityList(ownField(metadata, 'capabilities')),
    toolPolicy: rawToolPolicy,
    toolPolicySummary: summarizeToolPolicy(rawToolPolicy),
  };
}

export function getPackRoutingProfilesV1(pack: Pack): AgentRoutingProfileV1[] {
  if (!isPlainObject(pack) || !isPlainObject(pack.meta)) {
    throw new Error('Invalid pack for routing profiles.');
  }
  const agentsBlock = ownField(pack.meta as Record<string, unknown>, 'agents');
  const agents = isPlainObject(agentsBlock)
    ? ownField(agentsBlock, 'agents')
    : undefined;
  if (agents === undefined) return [];
  if (!Array.isArray(agents)) {
    throw new Error('Pack agents list must be an array.');
  }
  const out: AgentRoutingProfileV1[] = [];
  for (let i = 0; i < agents.length; i += 1) {
    if (!(i in agents)) {
      throw new Error('Pack agents list must not contain holes.');
    }
    out.push(getAgentRoutingProfileV1(agents[i] as AgentDefinitionV1));
  }
  return out;
}

function getPrimaryNamespace(agent: AgentDefinitionV1): string | undefined {
  const defaults = ownField(
    agent as unknown as Record<string, unknown>,
    'retrievalDefaults'
  );
  if (!isPlainObject(defaults)) return undefined;
  const namespaces = ownField(defaults, 'namespace');
  if (!Array.isArray(namespaces) || !(0 in namespaces)) return undefined;
  const first = namespaces[0];
  if (typeof first === 'string' && first.trim()) {
    return first;
  }
  return undefined;
}

function getStringMetadata(
  metadata: Record<string, unknown>,
  key: string
): string | undefined {
  const value = ownField(metadata, key);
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

  if (!isPlainObject(policy)) {
    return {
      mode: 'unknown',
    };
  }

  const tools = ownField(policy, 'tools');
  if (!Array.isArray(tools)) {
    return {
      mode: 'unknown',
    };
  }

  const copiedTools: string[] = [];
  for (let i = 0; i < tools.length; i += 1) {
    if (!(i in tools) || typeof tools[i] !== 'string' || !tools[i].trim()) {
      return {
        mode: 'unknown',
      };
    }
    copiedTools.push(tools[i]);
  }

  const mode = ownField(policy, 'mode');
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
