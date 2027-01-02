import { assertToolAllowed, type AgentDefinitionV1 } from './agent.js';
import { hasBuiltInSlot } from './utils/builtin_slots.js';
import { toolCallProblem } from './utils/tool_problem.js';
import { isToolCallV1, type ToolCallV1 } from './tools.js';

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;
const CLEARED_WEB_SLOTS = new WeakSet<object>();

type NodeUtilTypesSubset = {
  isNativeError?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypesSubset | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilTypesSubset | undefined;
        };
      }
    ).process;
    return proc?.getBuiltinModule?.('node:util/types');
  } catch {
    return undefined;
  }
})();

const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;

function hasWebBuiltinSlot(value: object): boolean {
  if (!URL_HREF && !URL_SEARCH_PARAMS_HAS) return false;
  if (WEAK_SET_HAS.call(CLEARED_WEB_SLOTS, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const target = Error as { stackTraceLimit?: unknown };
  const restore = Boolean(limit?.writable);
  if (restore) {
    target.stackTraceLimit = 0;
  }
  try {
    if (URL_HREF) {
      try {
        REFLECT_APPLY(URL_HREF, value, []);
        return true;
      } catch {
        // not a URL
      }
    }
    if (URL_SEARCH_PARAMS_HAS) {
      try {
        REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
        return true;
      } catch {
        // not a URLSearchParams
      }
    }
  } finally {
    if (restore) {
      target.stackTraceLimit = limit?.value;
    }
  }
  WEAK_SET_ADD.call(CLEARED_WEB_SLOTS, value);
  return false;
}

function hasExoticBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (NODE_UTIL_TYPES?.isNativeError?.(value)) return true;
    if (NODE_UTIL_TYPES?.isArgumentsObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isModuleNamespaceObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isGeneratorObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isExternal?.(value)) return true;
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (Symbol.toStringTag in value) return true;
    if (REFLECT_APPLY(TO_STRING, value, []) !== '[object Object]') return true;
    if (hasBuiltInSlot(value)) return true;
    if (hasWebBuiltinSlot(value)) return true;
    return false;
  } catch {
    return true;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function safeHasOwn(obj: object, key: string): boolean | null {
  try {
    return REFLECT_APPLY(HAS_OWN, obj, [key]);
  } catch {
    return null;
  }
}

function readOwn(
  obj: object,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!REFLECT_APPLY(HAS_OWN, obj, [key])) {
      return { ok: true, present: false, value: undefined };
    }
    return {
      ok: true,
      present: true,
      value: (obj as Record<string, unknown>)[key],
    };
  } catch {
    return { ok: false };
  }
}

function readArrayLengthSafe(
  arr: unknown[]
): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: arr.length };
  } catch {
    return { ok: false };
  }
}

function snapshotCallForGate(call: unknown): ToolCallV1 {
  if (!isPlainObject(call)) {
    throw new Error(
      `tool call must be a valid ToolCallV1 object. ${toolCallProblem(null)}`
    );
  }
  // A call with a missing field is refused before a getter of it runs.
  for (const name of ['type', 'callId', 'tool', 'args'] as const) {
    const present = safeHasOwn(call, name);
    if (present === null) {
      throw new Error(
        `tool call must be a valid ToolCallV1 object. ${toolCallProblem(null)}`
      );
    }
    if (!present) {
      throw new Error(
        'tool call must be a valid ToolCallV1 object. It must have type, callId, tool and args.'
      );
    }
  }
  const typeField = readOwn(call, 'type');
  const callIdField = readOwn(call, 'callId');
  const toolField = readOwn(call, 'tool');
  const argsField = readOwn(call, 'args');
  if (
    !typeField.ok ||
    !callIdField.ok ||
    !toolField.ok ||
    !argsField.ok ||
    !typeField.present ||
    !callIdField.present ||
    !toolField.present ||
    !argsField.present
  ) {
    throw new Error(
      `tool call must be a valid ToolCallV1 object. ${toolCallProblem(null)}`
    );
  }
  const snapshot: Record<string, unknown> = {
    type: typeField.value,
    callId: callIdField.value,
    tool: toolField.value,
    args: argsField.value,
  };
  if (!isPlainObject(argsField.value) || !isToolCallV1(snapshot)) {
    throw new Error(
      `tool call must be a valid ToolCallV1 object. ${toolCallProblem(snapshot)}`
    );
  }
  return snapshot;
}

function snapshotAgentForGate(agent: unknown): AgentDefinitionV1 {
  if (!isPlainObject(agent)) {
    throw new Error(
      'agent must be a valid AgentDefinitionV1 object with a non-empty id.'
    );
  }
  const idField = readOwn(agent, 'id');
  if (
    !idField.ok ||
    !idField.present ||
    typeof idField.value !== 'string' ||
    !idField.value.trim()
  ) {
    throw new Error(
      'agent must be a valid AgentDefinitionV1 object with a non-empty id.'
    );
  }
  const id = idField.value;
  const policyField = readOwn(agent, 'toolPolicy');
  if (!policyField.ok) {
    throw new Error(`agent ${id} toolPolicy must be a plain object.`);
  }
  if (!policyField.present || policyField.value === undefined) {
    return { id, toolPolicy: undefined } as AgentDefinitionV1;
  }
  const policy = policyField.value;
  if (!isPlainObject(policy)) {
    throw new Error(`agent ${id} toolPolicy must be a plain object.`);
  }
  const modeField = readOwn(policy, 'mode');
  if (
    !modeField.ok ||
    !modeField.present ||
    (modeField.value !== 'allow' && modeField.value !== 'deny')
  ) {
    throw new Error(`agent ${id} toolPolicy.mode must be 'allow' or 'deny'.`);
  }
  const mode = modeField.value;
  const toolsField = readOwn(policy, 'tools');
  if (!toolsField.ok || !toolsField.present || !isArraySafe(toolsField.value)) {
    throw new Error(
      `agent ${id} toolPolicy.tools must be an array of non-empty strings.`
    );
  }
  const tools = toolsField.value;
  const lenField = readArrayLengthSafe(tools);
  if (
    !lenField.ok ||
    typeof lenField.value !== 'number' ||
    !Number.isSafeInteger(lenField.value) ||
    lenField.value < 0 ||
    Object.is(lenField.value, -0)
  ) {
    throw new Error(
      `agent ${id} toolPolicy.tools must be an array of non-empty strings.`
    );
  }
  const len = lenField.value;
  if (
    len > 0 &&
    (safeHasOwn(tools, '0') !== true ||
      safeHasOwn(tools, String(len - 1)) !== true)
  ) {
    throw new Error(
      `agent ${id} toolPolicy.tools must contain only non-empty strings.`
    );
  }
  const normalizedTools: string[] = [];
  for (let i = 0; i < len; i++) {
    const curLen = readArrayLengthSafe(tools);
    if (!curLen.ok) {
      throw new Error(
        `agent ${id} toolPolicy.tools must be an array of non-empty strings.`
      );
    }
    if (!Object.is(curLen.value, len)) {
      throw new Error(
        `agent ${id} toolPolicy.tools length changed during validation.`
      );
    }
    const entryField = readOwn(tools, String(i));
    if (!entryField.ok || !entryField.present) {
      throw new Error(
        `agent ${id} toolPolicy.tools must contain only non-empty strings.`
      );
    }
    const afterLen = readArrayLengthSafe(tools);
    if (!afterLen.ok) {
      throw new Error(
        `agent ${id} toolPolicy.tools must be an array of non-empty strings.`
      );
    }
    if (!Object.is(afterLen.value, len)) {
      throw new Error(
        `agent ${id} toolPolicy.tools length changed during validation.`
      );
    }
    const entry = entryField.value;
    if (typeof entry !== 'string' || !entry.trim()) {
      throw new Error(
        `agent ${id} toolPolicy.tools must contain only non-empty strings.`
      );
    }
    normalizedTools.push(mode === 'deny' ? entry.trim() : entry);
  }
  const endLen = readArrayLengthSafe(tools);
  if (!endLen.ok) {
    throw new Error(
      `agent ${id} toolPolicy.tools must be an array of non-empty strings.`
    );
  }
  if (!Object.is(endLen.value, len)) {
    throw new Error(
      `agent ${id} toolPolicy.tools length changed during validation.`
    );
  }
  return {
    id,
    toolPolicy: { mode, tools: normalizedTools },
  } as AgentDefinitionV1;
}

export function assertToolCallAllowed(
  agent: AgentDefinitionV1,
  call: ToolCallV1
): void {
  const callSnapshot = snapshotCallForGate(call);
  const agentSnapshot = snapshotAgentForGate(agent);
  assertToolAllowed(agentSnapshot, callSnapshot.tool);
  if (agentSnapshot.toolPolicy?.mode === 'deny') {
    const trimmedTool = callSnapshot.tool.trim();
    if (trimmedTool !== callSnapshot.tool) {
      assertToolAllowed(agentSnapshot, trimmedTool);
    }
  }
}
