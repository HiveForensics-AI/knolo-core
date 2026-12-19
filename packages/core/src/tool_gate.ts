import type { AgentDefinitionV1 } from './agent.js';
import {
  isStructuredPlainObject,
  isToolCallV1,
  type ToolCallV1,
} from './tools.js';

export const MAX_TOOL_POLICY_ENTRIES = 10_000;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_CREATE = Object.create;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const REFLECT_APPLY = Reflect.apply;
const STRING_TRIM = String.prototype.trim;

function defineIndex<T>(arr: T[], index: number, value: T): void {
  const desc = OBJ_CREATE(null) as PropertyDescriptor;
  desc.value = value;
  desc.writable = true;
  desc.enumerable = true;
  desc.configurable = true;
  OBJ_DEFINE_PROPERTY(arr, index, desc);
}

function readOwn(
  obj: Record<string, unknown>,
  key: string,
  errorMessage: string
): { present: boolean; value: unknown } {
  try {
    if (!REFLECT_APPLY(HAS_OWN, obj, [key])) {
      return { present: false, value: undefined };
    }
    return { present: true, value: obj[key] };
  } catch {
    throw new Error(errorMessage);
  }
}

function snapshotCallForGate(call: unknown): ToolCallV1 {
  const invalidMsg = 'tool call must be a valid ToolCallV1 object.';
  if (!isStructuredPlainObject(call)) {
    throw new Error(invalidMsg);
  }
  const typeField = readOwn(call, 'type', invalidMsg);
  const callIdField = readOwn(call, 'callId', invalidMsg);
  const toolField = readOwn(call, 'tool', invalidMsg);
  const argsField = readOwn(call, 'args', invalidMsg);
  if (
    !typeField.present ||
    !callIdField.present ||
    !toolField.present ||
    !argsField.present
  ) {
    throw new Error(invalidMsg);
  }
  const snapshot: Record<string, unknown> = {
    type: typeField.value,
    callId: callIdField.value,
    tool: toolField.value,
    args: argsField.value,
  };
  if (!isToolCallV1(snapshot)) {
    throw new Error(invalidMsg);
  }
  return snapshot;
}

function snapshotAgentForGate(agent: unknown): AgentDefinitionV1 {
  const invalidAgentMsg =
    'agent must be a valid AgentDefinitionV1 object with a non-empty id.';
  if (!isStructuredPlainObject(agent)) {
    throw new Error(invalidAgentMsg);
  }
  const idField = readOwn(agent, 'id', invalidAgentMsg);
  if (
    !idField.present ||
    typeof idField.value !== 'string' ||
    REFLECT_APPLY(STRING_TRIM, idField.value, []).length === 0
  ) {
    throw new Error(invalidAgentMsg);
  }
  const id = idField.value;

  const policyField = readOwn(
    agent,
    'toolPolicy',
    `agent ${id} toolPolicy must be a plain object.`
  );
  if (!policyField.present || policyField.value === undefined) {
    return { id, toolPolicy: undefined } as AgentDefinitionV1;
  }
  const policy = policyField.value;
  if (!isStructuredPlainObject(policy)) {
    throw new Error(`agent ${id} toolPolicy must be a plain object.`);
  }

  const modeField = readOwn(
    policy,
    'mode',
    `agent ${id} toolPolicy.mode must be 'allow' or 'deny'.`
  );
  const mode = modeField.present ? modeField.value : undefined;
  if (mode !== 'allow' && mode !== 'deny') {
    throw new Error(`agent ${id} toolPolicy.mode must be 'allow' or 'deny'.`);
  }

  const toolsErrorMsg = `agent ${id} toolPolicy.tools must be an array of non-empty strings.`;
  const toolsField = readOwn(policy, 'tools', toolsErrorMsg);
  const rawTools = toolsField.present ? toolsField.value : undefined;
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(rawTools);
  } catch {
    throw new Error(toolsErrorMsg);
  }
  if (!isArr) {
    throw new Error(toolsErrorMsg);
  }
  const tools = rawTools as unknown[];

  let len: number;
  try {
    len = tools.length;
  } catch {
    throw new Error(toolsErrorMsg);
  }
  if (typeof len !== 'number' || !NUMBER_IS_SAFE_INTEGER(len) || len < 0) {
    throw new Error(toolsErrorMsg);
  }
  if (len > MAX_TOOL_POLICY_ENTRIES) {
    throw new Error(
      `agent ${id} toolPolicy.tools must not exceed ${MAX_TOOL_POLICY_ENTRIES} entries.`
    );
  }

  const normalizedTools: string[] = [];
  const invalidEntryMsg = `agent ${id} toolPolicy.tools must contain only non-empty strings.`;
  const lengthChangedMsg = `agent ${id} toolPolicy.tools length changed during validation.`;
  for (let i = 0; i < len; i += 1) {
    let lenBefore: unknown;
    let hasIndex: boolean;
    let entry: unknown;
    let lenAfter: unknown;
    try {
      lenBefore = tools.length;
      if (lenBefore !== len) {
        hasIndex = false;
        lenAfter = lenBefore;
      } else {
        hasIndex = REFLECT_APPLY(HAS_OWN, tools, [i]);
        if (hasIndex) {
          entry = tools[i];
          lenAfter = tools.length;
        } else {
          lenAfter = len;
        }
      }
    } catch {
      throw new Error(invalidEntryMsg);
    }
    if (lenBefore !== len || lenAfter !== len) {
      throw new Error(lengthChangedMsg);
    }
    if (!hasIndex) {
      throw new Error(invalidEntryMsg);
    }
    if (
      typeof entry !== 'string' ||
      REFLECT_APPLY(STRING_TRIM, entry, []).length === 0
    ) {
      throw new Error(invalidEntryMsg);
    }
    defineIndex(normalizedTools, i, entry);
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
  const policy = agentSnapshot.toolPolicy;
  if (policy === undefined) return;
  let hasTool = false;
  for (let i = 0; i < policy.tools.length; i += 1) {
    if (policy.tools[i] === callSnapshot.tool) {
      hasTool = true;
      break;
    }
  }
  const allowed = policy.mode === 'allow' ? hasTool : !hasTool;
  if (!allowed) {
    throw new Error(
      `agent ${agentSnapshot.id} does not allow tool: ${callSnapshot.tool}`
    );
  }
}
