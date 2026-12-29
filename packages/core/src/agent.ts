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

const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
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
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;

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
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE_GETTER, value) ||
    hasIntrinsicSlot(MAP_SIZE_GETTER, value) ||
    hasIntrinsicSlot(SET_SIZE_GETTER, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(
      FINALIZATION_REGISTRY_UNREGISTER,
      value,
      FINALIZATION_REGISTRY_PROBE
    )
  );
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  if (isExoticBuiltinObject(value)) {
    return false;
  }
  return true;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!isRecordObject(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: string | number): unknown {
  return own(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

function snapshotDenseStringArray(
  value: unknown,
  requireNonBlank: boolean
): string[] | null {
  if (!Array.isArray(value)) return null;
  const copy: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!own(value, i)) return null;
    const item = value[i];
    if (typeof item !== 'string') return null;
    if (requireNonBlank && !item.trim()) return null;
    copy.push(item);
  }
  return copy;
}

function copyDefinedOwnFields(
  source: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    const value = source[key];
    if (value !== undefined) {
      Object.defineProperty(out, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return out;
}

function validateAgentMetadata(id: string, metadata: unknown): void {
  if (!isPlainObject(metadata)) {
    throw new Error(`agent ${id} metadata must be a plain object.`);
  }
  for (const key of Object.keys(metadata)) {
    const value = metadata[key];
    const ok =
      value === null ||
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value));
    if (!ok) {
      throw new Error(
        `agent ${id} metadata.${key} must be a string, finite number, boolean, or null.`
      );
    }
  }
}

export function validateAgentRegistry(reg: AgentRegistry): void {
  if (!isRecordObject(reg)) {
    throw new Error('agent registry must be an object.');
  }
  const version = ownField(reg, 'version');
  if (version !== 1) {
    throw new Error('agent registry version must be 1.');
  }
  const agents = ownField(reg, 'agents');
  if (!Array.isArray(agents)) {
    throw new Error('agent registry agents must be an array.');
  }

  const seen = new Set<string>();
  for (let i = 0; i < agents.length; i += 1) {
    if (!own(agents, i)) {
      throw new Error('agent definition must be an object.');
    }
    const agent = agents[i];
    const id = validateAgentDefinitionInternal(agent);
    if (seen.has(id)) {
      throw new Error(`agent id must be unique: ${id}`);
    }
    seen.add(id);
  }
}

export function validateAgentDefinition(agent: AgentDefinitionV1): void {
  validateAgentDefinitionInternal(agent);
}

function validateAgentDefinitionInternal(agent: unknown): string {
  if (!isRecordObject(agent)) {
    throw new Error('agent definition must be an object.');
  }
  const id = ownField(agent, 'id');
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('agent id must be a non-empty string.');
  }
  if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(id)) {
    throw new Error(`agent id must be slug-like: ${id}`);
  }
  const version = ownField(agent, 'version');
  if (version !== 1) {
    throw new Error(`agent ${id} version must be 1.`);
  }

  const name = ownField(agent, 'name');
  if (name !== undefined && typeof name !== 'string') {
    throw new Error(`agent ${id} name must be a string.`);
  }
  const description = ownField(agent, 'description');
  if (description !== undefined && typeof description !== 'string') {
    throw new Error(`agent ${id} description must be a string.`);
  }
  const metadata = ownField(agent, 'metadata');
  if (metadata !== undefined) {
    validateAgentMetadata(id, metadata);
  }

  const prompt = ownField(agent, 'systemPrompt');
  validateSystemPrompt(id, prompt);

  const defaults = ownField(agent, 'retrievalDefaults');
  if (!isRecordObject(defaults)) {
    throw new Error(`agent ${id} retrievalDefaults must be an object.`);
  }
  const namespace = snapshotDenseStringArray(
    ownField(defaults, 'namespace'),
    true
  );
  if (!namespace || namespace.length === 0) {
    throw new Error(
      `agent ${id} retrievalDefaults.namespace must be a non-empty string array.`
    );
  }
  const topK = ownField(defaults, 'topK');
  if (
    topK !== undefined &&
    (typeof topK !== 'number' || !Number.isSafeInteger(topK) || topK < 1)
  ) {
    throw new Error(
      `agent ${id} retrievalDefaults.topK must be a positive integer.`
    );
  }

  const rawQueryExpansion = ownField(defaults, 'queryExpansion');
  let queryExpansion: QueryOptions['queryExpansion'] | undefined;
  if (rawQueryExpansion !== undefined) {
    if (!isPlainObject(rawQueryExpansion)) {
      throw new Error(
        `agent ${id} retrievalDefaults.queryExpansion must be a plain object.`
      );
    }
    queryExpansion = copyDefinedOwnFields(
      rawQueryExpansion
    ) as QueryOptions['queryExpansion'];
  }

  const rawSemantic = ownField(defaults, 'semantic');
  let semantic: QueryOptions['semantic'] | undefined;
  if (rawSemantic !== undefined) {
    if (!isPlainObject(rawSemantic)) {
      throw new Error(
        `agent ${id} retrievalDefaults.semantic must be a plain object.`
      );
    }
    const semanticCopy = copyDefinedOwnFields(rawSemantic);
    if (semanticCopy.blend !== undefined) {
      if (!isPlainObject(semanticCopy.blend)) {
        throw new Error(
          `agent ${id} retrievalDefaults.semantic.blend must be a plain object.`
        );
      }
      semanticCopy.blend = copyDefinedOwnFields(semanticCopy.blend);
    }
    semantic = semanticCopy as QueryOptions['semantic'];
  }

  const minScore = ownField(defaults, 'minScore');
  const rawRequirePhrases = ownField(defaults, 'requirePhrases');
  let requirePhrases: string[] | undefined;
  if (rawRequirePhrases !== undefined) {
    const snapped = snapshotDenseStringArray(rawRequirePhrases, false);
    if (!snapped) {
      throw new Error(
        `agent ${id} retrievalDefaults.requirePhrases must be a string array.`
      );
    }
    requirePhrases = snapped;
  }

  const rawSource = ownField(defaults, 'source');
  let source: string | string[] | undefined;
  if (rawSource !== undefined) {
    if (typeof rawSource === 'string') {
      source = rawSource;
    } else {
      const snapped = snapshotDenseStringArray(rawSource, false);
      if (!snapped) {
        throw new Error(
          `agent ${id} retrievalDefaults.source must be a string array.`
        );
      }
      source = snapped;
    }
  }

  const toolPolicy = ownField(agent, 'toolPolicy');
  if (toolPolicy !== undefined) {
    if (!isRecordObject(toolPolicy)) {
      throw new Error(`agent ${id} toolPolicy must be an object.`);
    }
    const mode = ownField(toolPolicy, 'mode');
    const tools = snapshotDenseStringArray(ownField(toolPolicy, 'tools'), true);
    if (mode !== 'allow' && mode !== 'deny') {
      throw new Error(`agent ${id} toolPolicy.mode must be "allow" or "deny".`);
    }
    if (!tools) {
      throw new Error(`agent ${id} toolPolicy.tools must be a string array.`);
    }
    if (new Set(tools).size !== tools.length) {
      throw new Error(
        `agent ${id} toolPolicy.tools must contain unique values.`
      );
    }
  }

  const syntheticOpts: QueryOptions = {
    namespace,
    topK: topK as number | undefined,
    queryExpansion,
    semantic,
    minScore: minScore as number | undefined,
    requirePhrases,
    source,
  };
  validateQueryOptions(syntheticOpts);
  return id;
}

function getOwnAgentList(pack: Pack): unknown[] | undefined {
  if (!isRecordObject(pack)) return undefined;
  const meta = ownField(pack, 'meta');
  if (!isRecordObject(meta)) return undefined;
  const reg = ownField(meta, 'agents');
  if (!isRecordObject(reg)) return undefined;
  const agents = ownField(reg, 'agents');
  return Array.isArray(agents) ? agents : undefined;
}

export function listAgents(pack: Pack): string[] {
  const agents = getOwnAgentList(pack);
  if (!agents || !agents.length) return [];
  const ids: string[] = [];
  for (let i = 0; i < agents.length; i += 1) {
    if (!own(agents, i)) continue;
    const agent = agents[i];
    if (!isRecordObject(agent)) continue;
    const id = ownField(agent, 'id');
    if (typeof id === 'string') ids.push(id);
  }
  return ids;
}

export function getAgent(
  pack: Pack,
  agentId: string
): AgentDefinitionV1 | undefined {
  if (typeof agentId !== 'string' || !agentId) return undefined;
  const agents = getOwnAgentList(pack);
  if (!agents) return undefined;
  for (let i = 0; i < agents.length; i += 1) {
    if (!own(agents, i)) continue;
    const agent = agents[i];
    if (!isRecordObject(agent)) continue;
    if (ownField(agent, 'id') === agentId) {
      return agent as AgentDefinitionV1;
    }
  }
  return undefined;
}

export function buildSystemPrompt(
  agent: AgentDefinitionV1,
  patch: Record<string, string | number | boolean> = {}
): string {
  if (!isRecordObject(agent)) {
    throw new TypeError('agent definition must be an object.');
  }
  const rawId = ownField(agent, 'id');
  const agentLabel =
    typeof rawId === 'string' && rawId.trim() ? rawId : '<unknown>';

  const values: unknown = patch;
  // Only a keyed object holds prompt values. Null, primitives, functions,
  // arrays, ArrayBuffer views and String objects are rejected: their built-in
  // own properties ("length", "name", indices) would be read as prompt data.
  if (!isKeyedObject(values)) {
    throw new TypeError(
      `agent ${agentLabel} system prompt patch must be an object, not null, a primitive, a function, an array, an ArrayBuffer view or a String object`
    );
  }

  const template = ownField(agent, 'systemPrompt');
  if (Array.isArray(template)) {
    const lines = snapshotDenseStringArray(template, false);
    if (!lines) {
      throw new Error(
        `agent ${agentLabel} systemPrompt must be a string array.`
      );
    }
    return lines.join('\n');
  }
  if (!isRecordObject(template)) {
    throw new Error(
      `agent ${agentLabel} systemPrompt markdown template must be a non-empty string.`
    );
  }
  const format = ownField(template, 'format');
  const source = ownField(template, 'template');
  if (format !== 'markdown' || typeof source !== 'string') {
    throw new Error(
      `agent ${agentLabel} systemPrompt markdown template must be a non-empty string.`
    );
  }

  const placeholders = Array.from(
    source.matchAll(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g)
  ).map((m) => m[1]);
  const missingPatchValueError = (key: string): Error =>
    new Error(
      `agent ${agentLabel} system prompt missing patch value for placeholder: ${key}`
    );
  // Values outside string | boolean | finite number would render as
  // "[object Object]", a function's source text, "NaN", or throw an error
  // that names no agent.
  const patchValueText = (key: string, value: unknown): string => {
    if (
      typeof value !== 'string' &&
      typeof value !== 'boolean' &&
      !(typeof value === 'number' && Number.isFinite(value))
    ) {
      throw new TypeError(
        `agent ${agentLabel} system prompt patch value for placeholder ${key} must be a string, boolean, or finite number.`
      );
    }
    return String(value);
  };
  // Inherited properties are not prompt patch values. Data properties are
  // checked here, before any getter runs; getters are checked when read. Only
  // a data descriptor has an own "value" key: reading descriptor.get or
  // descriptor.value directly could find a key inherited from Object.prototype.
  const requireOwnPatchValue = (key: string): void => {
    const descriptor = Reflect.getOwnPropertyDescriptor(values, key);
    if (descriptor === undefined) throw missingPatchValueError(key);
    if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      patchValueText(key, descriptor.value);
    } else if (descriptor.get === undefined) {
      throw missingPatchValueError(key);
    }
  };
  for (const key of placeholders) requireOwnPatchValue(key);

  return source.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (_match, key) => {
    // An earlier replacement may have changed the patch.
    requireOwnPatchValue(key);
    return patchValueText(key, values[key]);
  });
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

function isKeyedObject(value: unknown): value is Record<string, unknown> {
  return isRecordObject(value) && !isStringObject(value);
}

export function resolveAgent(
  pack: Pack,
  input: ResolveAgentInput
): ResolvedAgent {
  if (!isRecordObject(input)) {
    throw new Error('resolveAgent input must be an object.');
  }
  const agentId = ownField(input, 'agentId');
  if (typeof agentId !== 'string' || !agentId.trim()) {
    throw new Error('resolveAgent agentId must be a non-empty string.');
  }
  const agent = getAgent(pack, agentId);
  if (!agent) {
    throw new Error(`agent not found: ${agentId}`);
  }

  const rawDefaults = ownField(agent, 'retrievalDefaults');
  if (!isRecordObject(rawDefaults)) {
    throw new Error(`agent ${agentId} retrievalDefaults must be an object.`);
  }
  const defaultNamespace = snapshotDenseStringArray(
    ownField(rawDefaults, 'namespace'),
    true
  );
  if (!defaultNamespace || defaultNamespace.length === 0) {
    throw new Error(
      `agent ${agentId} retrievalDefaults.namespace must be a non-empty string array.`
    );
  }
  const defaultQueryExpansionRaw = ownField(rawDefaults, 'queryExpansion');
  let defaultQueryExpansion: Record<string, unknown> | undefined;
  if (defaultQueryExpansionRaw !== undefined) {
    if (!isPlainObject(defaultQueryExpansionRaw)) {
      throw new Error(
        `agent ${agentId} retrievalDefaults.queryExpansion must be a plain object.`
      );
    }
    defaultQueryExpansion = copyDefinedOwnFields(defaultQueryExpansionRaw);
  }
  const defaultSemanticRaw = ownField(rawDefaults, 'semantic');
  let defaultSemantic: Record<string, unknown> | undefined;
  let defaultSemanticBlend: Record<string, unknown> | undefined;
  if (defaultSemanticRaw !== undefined) {
    if (!isPlainObject(defaultSemanticRaw)) {
      throw new Error(
        `agent ${agentId} retrievalDefaults.semantic must be a plain object.`
      );
    }
    defaultSemantic = copyDefinedOwnFields(defaultSemanticRaw);
    if (defaultSemantic.blend !== undefined) {
      if (!isPlainObject(defaultSemantic.blend)) {
        throw new Error(
          `agent ${agentId} retrievalDefaults.semantic.blend must be a plain object.`
        );
      }
      defaultSemanticBlend = copyDefinedOwnFields(defaultSemantic.blend);
    }
  }
  const rawDefaultPhrases = ownField(rawDefaults, 'requirePhrases');
  const defaultRequirePhrases = Array.isArray(rawDefaultPhrases)
    ? (snapshotDenseStringArray(rawDefaultPhrases, false) ??
      (rawDefaultPhrases as unknown))
    : rawDefaultPhrases;
  const rawDefaultSource = ownField(rawDefaults, 'source');
  const defaultSource = Array.isArray(rawDefaultSource)
    ? (snapshotDenseStringArray(rawDefaultSource, false) ??
      (rawDefaultSource as unknown))
    : rawDefaultSource;

  const defaults: Record<string, unknown> = {};
  const defaultTopK = ownField(rawDefaults, 'topK');
  const defaultMinScore = ownField(rawDefaults, 'minScore');
  if (defaultTopK !== undefined) defaults.topK = defaultTopK;
  if (defaultMinScore !== undefined) defaults.minScore = defaultMinScore;
  if (defaultRequirePhrases !== undefined) {
    defaults.requirePhrases = defaultRequirePhrases;
  }
  if (defaultSource !== undefined) defaults.source = defaultSource;

  const rawCaller = ownField(input, 'query');
  let caller: Record<string, unknown> = {};
  if (rawCaller !== undefined) {
    if (!isPlainObject(rawCaller)) {
      throw new Error('resolveAgent query must be a plain object.');
    }
    caller = copyDefinedOwnFields(rawCaller);
  }
  let callerQueryExpansion: Record<string, unknown> | undefined;
  if (caller.queryExpansion !== undefined) {
    if (!isPlainObject(caller.queryExpansion)) {
      throw new Error(
        'resolveAgent query.queryExpansion must be a plain object.'
      );
    }
    callerQueryExpansion = copyDefinedOwnFields(caller.queryExpansion);
  }
  let callerSemantic: Record<string, unknown> | undefined;
  let callerSemanticBlend: Record<string, unknown> | undefined;
  if (caller.semantic !== undefined) {
    if (!isPlainObject(caller.semantic)) {
      throw new Error('resolveAgent query.semantic must be a plain object.');
    }
    callerSemantic = copyDefinedOwnFields(caller.semantic);
    if (callerSemantic.blend !== undefined) {
      if (!isPlainObject(callerSemantic.blend)) {
        throw new Error(
          'resolveAgent query.semantic.blend must be a plain object.'
        );
      }
      callerSemanticBlend = copyDefinedOwnFields(callerSemantic.blend);
    }
  }

  const retrievalOptions: QueryOptions = {
    ...defaults,
    ...caller,
    namespace: [...defaultNamespace],
  };

  if (defaultQueryExpansion || callerQueryExpansion) {
    retrievalOptions.queryExpansion = {
      ...(defaultQueryExpansion ?? {}),
      ...(callerQueryExpansion ?? {}),
    } as QueryOptions['queryExpansion'];
  } else {
    delete retrievalOptions.queryExpansion;
  }

  if (defaultSemantic || callerSemantic) {
    const mergedSemantic: Record<string, unknown> = {
      ...(defaultSemantic ?? {}),
      ...(callerSemantic ?? {}),
    };
    if (defaultSemanticBlend || callerSemanticBlend) {
      mergedSemantic.blend = {
        ...(defaultSemanticBlend ?? {}),
        ...(callerSemanticBlend ?? {}),
      };
    } else {
      delete mergedSemantic.blend;
    }
    retrievalOptions.semantic = mergedSemantic as QueryOptions['semantic'];
  } else {
    delete retrievalOptions.semantic;
  }

  validateQueryOptions(retrievalOptions);

  const patch = ownField(input, 'patch') as
    Record<string, string | number | boolean> | undefined;
  return {
    agent,
    systemPrompt: buildSystemPrompt(agent, patch),
    retrievalOptions,
  };
}

export function isToolAllowed(
  agent: AgentDefinitionV1,
  toolId: string
): boolean {
  if (!isPlainObject(agent)) return false;
  if (typeof toolId !== 'string' || !toolId.trim()) return false;
  if (!own(agent, 'toolPolicy')) return true;
  const policy = agent.toolPolicy;
  if (policy === undefined) return true;
  if (!isPlainObject(policy)) return false;

  const mode = ownField(policy, 'mode');
  if (mode !== 'allow' && mode !== 'deny') return false;
  const tools = snapshotDenseStringArray(ownField(policy, 'tools'), true);
  if (!tools) return false;

  const hasTool = tools.includes(toolId);
  if (mode === 'allow') {
    return hasTool;
  }
  return !hasTool;
}

export function assertToolAllowed(
  agent: AgentDefinitionV1,
  toolId: string
): void {
  if (!isToolAllowed(agent, toolId)) {
    const rawId = isRecordObject(agent) ? ownField(agent, 'id') : undefined;
    const label =
      typeof rawId === 'string' && rawId.trim() ? rawId : '<unknown>';
    const rawTool: unknown = toolId;
    const toolLabel =
      typeof rawTool === 'string'
        ? rawTool
        : typeof rawTool === 'symbol'
          ? rawTool.toString()
          : String(rawTool);
    throw new Error(`agent ${label} does not allow tool: ${toolLabel}`);
  }
}

function validateSystemPrompt(id: string, prompt: unknown): void {
  if (Array.isArray(prompt)) {
    const lines = snapshotDenseStringArray(prompt, false);
    if (!lines || !lines.length) {
      throw new Error(
        `agent ${id} systemPrompt must be a non-empty string array.`
      );
    }
    if (!lines.join('').trim()) {
      throw new Error(`agent ${id} systemPrompt must not be empty.`);
    }
    return;
  }

  if (!isRecordObject(prompt)) {
    throw new Error(
      `agent ${id} systemPrompt markdown template must be a non-empty string.`
    );
  }
  const format = ownField(prompt, 'format');
  const template = ownField(prompt, 'template');
  if (
    format !== 'markdown' ||
    typeof template !== 'string' ||
    !template.trim()
  ) {
    throw new Error(
      `agent ${id} systemPrompt markdown template must be a non-empty string.`
    );
  }
}
