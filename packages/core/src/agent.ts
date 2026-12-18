import type { Pack } from './pack.js';
import type { QueryOptions } from './query.js';
import { validateQueryOptions } from './query.js';

export type AgentPromptTemplate =
  | string[]
  | {
      format: 'markdown';
      template: string;
    };

export type AgentToolPolicy = {
  mode: 'allow' | 'deny';
  tools: string[];
};

export type AgentRetrievalDefaults = {
  namespace: string[];
  topK?: number;
  queryExpansion?: QueryOptions['queryExpansion'];
  semantic?: Omit<
    NonNullable<QueryOptions['semantic']>,
    'queryEmbedding' | 'enabled' | 'force'
  > & {
    enabled?: boolean;
  };
  minScore?: number;
  requirePhrases?: string[];
  source?: string[];
};

export type AgentDefinitionV1 = {
  id: string;
  version: 1;
  name?: string;
  description?: string;
  systemPrompt: AgentPromptTemplate;
  retrievalDefaults: AgentRetrievalDefaults;
  toolPolicy?: AgentToolPolicy;
  metadata?: Record<string, string | number | boolean | null>;
};

export type AgentRegistry = {
  version: 1;
  agents: AgentDefinitionV1[];
};

export type ResolveAgentInput = {
  agentId: string;
  query?: QueryOptions;
  patch?: Record<string, string | number | boolean>;
};

export type ResolvedAgent = {
  agent: AgentDefinitionV1;
  systemPrompt: string;
  retrievalOptions: QueryOptions;
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isDenseStringArray(
  value: unknown,
  requireNonBlank: boolean
): value is string[] {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length; i += 1) {
    if (!own(value, i)) return false;
    const item = value[i];
    if (typeof item !== 'string') return false;
    if (requireNonBlank && !item.trim()) return false;
  }
  return true;
}

export function validateAgentRegistry(reg: AgentRegistry): void {
  if (!isPlainRecord(reg)) {
    throw new Error('agent registry must be an object.');
  }
  if (!own(reg, 'version') || reg.version !== 1) {
    throw new Error('agent registry version must be 1.');
  }
  if (!own(reg, 'agents') || !Array.isArray(reg.agents)) {
    throw new Error('agent registry agents must be an array.');
  }

  const seen = new Set<string>();
  for (let i = 0; i < reg.agents.length; i += 1) {
    if (!own(reg.agents, i)) {
      throw new Error('agent definition must be an object.');
    }
    const agent = reg.agents[i];
    validateAgentDefinition(agent);
    if (seen.has(agent.id)) {
      throw new Error(`agent id must be unique: ${agent.id}`);
    }
    seen.add(agent.id);
  }
}

export function validateAgentDefinition(agent: AgentDefinitionV1): void {
  if (!isPlainRecord(agent)) {
    throw new Error('agent definition must be an object.');
  }
  if (!own(agent, 'id') || typeof agent.id !== 'string' || !agent.id.trim()) {
    throw new Error('agent id must be a non-empty string.');
  }
  if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(agent.id)) {
    throw new Error(`agent id must be slug-like: ${agent.id}`);
  }
  if (!own(agent, 'version') || agent.version !== 1) {
    throw new Error(`agent ${agent.id} version must be 1.`);
  }

  validateSystemPrompt(agent);

  const defaults = own(agent, 'retrievalDefaults')
    ? agent.retrievalDefaults
    : undefined;
  if (!isPlainRecord(defaults)) {
    throw new Error(`agent ${agent.id} retrievalDefaults must be an object.`);
  }
  if (
    !own(defaults, 'namespace') ||
    !isDenseStringArray(defaults.namespace, true) ||
    defaults.namespace.length === 0
  ) {
    throw new Error(
      `agent ${agent.id} retrievalDefaults.namespace must be a non-empty string array.`
    );
  }
  if (
    own(defaults, 'topK') &&
    defaults.topK !== undefined &&
    (typeof defaults.topK !== 'number' ||
      !Number.isSafeInteger(defaults.topK) ||
      defaults.topK < 1)
  ) {
    throw new Error(
      `agent ${agent.id} retrievalDefaults.topK must be a positive integer.`
    );
  }

  if (own(agent, 'toolPolicy') && agent.toolPolicy !== undefined) {
    if (!isPlainRecord(agent.toolPolicy)) {
      throw new Error(`agent ${agent.id} toolPolicy must be an object.`);
    }
    const mode = own(agent.toolPolicy, 'mode')
      ? agent.toolPolicy.mode
      : undefined;
    const tools = own(agent.toolPolicy, 'tools')
      ? agent.toolPolicy.tools
      : undefined;
    if (mode !== 'allow' && mode !== 'deny') {
      throw new Error(
        `agent ${agent.id} toolPolicy.mode must be "allow" or "deny".`
      );
    }
    if (!isDenseStringArray(tools, true)) {
      throw new Error(
        `agent ${agent.id} toolPolicy.tools must be a string array.`
      );
    }
    if (new Set(tools).size !== tools.length) {
      throw new Error(
        `agent ${agent.id} toolPolicy.tools must contain unique values.`
      );
    }
  }

  const syntheticOpts: QueryOptions = {
    namespace: defaults.namespace,
    topK: defaults.topK,
    queryExpansion: defaults.queryExpansion,
    semantic: defaults.semantic,
    minScore: defaults.minScore,
    requirePhrases: defaults.requirePhrases,
    source: defaults.source,
  };
  validateQueryOptions(syntheticOpts);
}

export function listAgents(pack: Pack): string[] {
  const reg = pack.meta.agents;
  if (!reg?.agents?.length) return [];
  return reg.agents.map((agent) => agent.id);
}

export function getAgent(
  pack: Pack,
  agentId: string
): AgentDefinitionV1 | undefined {
  return pack.meta.agents?.agents.find((agent) => agent.id === agentId);
}

export function buildSystemPrompt(
  agent: AgentDefinitionV1,
  patch: Record<string, string | number | boolean> = {}
): string {
  const template = agent.systemPrompt;
  if (Array.isArray(template)) {
    return template.join('\n');
  }
  if (!isPlainRecord(patch)) {
    throw new TypeError(
      `agent ${agent.id} system prompt patch must be an object.`
    );
  }

  const source = template.template;
  const placeholders = Array.from(
    source.matchAll(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g)
  ).map((m) => m[1]);
  // Inherited properties are not prompt patch values.
  const requireOwnPatchValue = (key: string): void => {
    if (Reflect.getOwnPropertyDescriptor(patch, key) === undefined) {
      throw new Error(
        `agent ${agent.id} system prompt missing patch value for placeholder: ${key}`
      );
    }
  };
  for (const key of placeholders) requireOwnPatchValue(key);

  return source.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (_match, key) => {
    // An earlier replacement may have changed the patch.
    requireOwnPatchValue(key);
    return String(patch[key]);
  });
}

export function resolveAgent(
  pack: Pack,
  input: ResolveAgentInput
): ResolvedAgent {
  const agent = getAgent(pack, input.agentId);
  if (!agent) {
    throw new Error(`agent not found: ${input.agentId}`);
  }

  const defaults: QueryOptions = {
    namespace: agent.retrievalDefaults.namespace,
    topK: agent.retrievalDefaults.topK,
    queryExpansion: agent.retrievalDefaults.queryExpansion,
    semantic: agent.retrievalDefaults.semantic,
    minScore: agent.retrievalDefaults.minScore,
    requirePhrases: agent.retrievalDefaults.requirePhrases,
    source: agent.retrievalDefaults.source,
  };

  const caller = input.query ?? {};
  const retrievalOptions: QueryOptions = {
    ...defaults,
    ...caller,
    namespace: defaults.namespace,
    queryExpansion: {
      ...(defaults.queryExpansion ?? {}),
      ...(caller.queryExpansion ?? {}),
    },
    semantic: {
      ...(defaults.semantic ?? {}),
      ...(caller.semantic ?? {}),
      blend: {
        ...(defaults.semantic?.blend ?? {}),
        ...(caller.semantic?.blend ?? {}),
      },
    },
  };

  if (!defaults.queryExpansion && !caller.queryExpansion)
    delete retrievalOptions.queryExpansion;
  if (!defaults.semantic && !caller.semantic) delete retrievalOptions.semantic;
  if (
    retrievalOptions.semantic &&
    !defaults.semantic?.blend &&
    !caller.semantic?.blend
  ) {
    delete retrievalOptions.semantic.blend;
  }

  validateQueryOptions(retrievalOptions);

  return {
    agent,
    systemPrompt: buildSystemPrompt(agent, input.patch),
    retrievalOptions,
  };
}

export function isToolAllowed(
  agent: AgentDefinitionV1,
  toolId: string
): boolean {
  const policy = agent.toolPolicy;
  if (!policy) return true;

  const hasTool = policy.tools.includes(toolId);
  if (policy.mode === 'allow') {
    return hasTool;
  }
  return !hasTool;
}

export function assertToolAllowed(
  agent: AgentDefinitionV1,
  toolId: string
): void {
  if (!isToolAllowed(agent, toolId)) {
    throw new Error(`agent ${agent.id} does not allow tool: ${toolId}`);
  }
}

function validateSystemPrompt(agent: AgentDefinitionV1): void {
  const prompt = own(agent, 'systemPrompt') ? agent.systemPrompt : undefined;
  if (Array.isArray(prompt)) {
    if (!prompt.length || !isDenseStringArray(prompt, false)) {
      throw new Error(
        `agent ${agent.id} systemPrompt must be a non-empty string array.`
      );
    }
    if (!prompt.join('').trim()) {
      throw new Error(`agent ${agent.id} systemPrompt must not be empty.`);
    }
    return;
  }

  if (
    !isPlainRecord(prompt) ||
    !own(prompt, 'format') ||
    prompt.format !== 'markdown' ||
    !own(prompt, 'template') ||
    typeof prompt.template !== 'string' ||
    !prompt.template.trim()
  ) {
    throw new Error(
      `agent ${agent.id} systemPrompt markdown template must be a non-empty string.`
    );
  }
}
