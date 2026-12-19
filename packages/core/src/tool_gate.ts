import { assertToolAllowed, type AgentDefinitionV1 } from './agent.js';
import { isToolCallV1, type ToolCallV1 } from './tools.js';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function snapshotCallForGate(call: unknown): ToolCallV1 {
  if (
    !isPlainObject(call) ||
    !hasOwn(call, 'type') ||
    !hasOwn(call, 'callId') ||
    !hasOwn(call, 'tool') ||
    !hasOwn(call, 'args')
  ) {
    throw new Error('tool call must be a valid ToolCallV1 object.');
  }
  const snapshot: Record<string, unknown> = {
    type: call.type,
    callId: call.callId,
    tool: call.tool,
    args: call.args,
  };
  if (!isToolCallV1(snapshot)) {
    throw new Error('tool call must be a valid ToolCallV1 object.');
  }
  return snapshot;
}

function snapshotAgentForGate(agent: unknown): AgentDefinitionV1 {
  if (!isPlainObject(agent) || !hasOwn(agent, 'id')) {
    throw new Error('agent must be a valid AgentDefinitionV1 object with a non-empty id.');
  }
  const id = agent.id;
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('agent must be a valid AgentDefinitionV1 object with a non-empty id.');
  }
  if (!hasOwn(agent, 'toolPolicy')) {
    return { id, toolPolicy: undefined } as AgentDefinitionV1;
  }
  const policy = agent.toolPolicy;
  if (policy === undefined) {
    return { id, toolPolicy: undefined } as AgentDefinitionV1;
  }
  if (!isPlainObject(policy)) {
    throw new Error(`agent ${id} toolPolicy must be a plain object.`);
  }
  const mode = hasOwn(policy, 'mode') ? policy.mode : undefined;
  if (mode !== 'allow' && mode !== 'deny') {
    throw new Error(`agent ${id} toolPolicy.mode must be 'allow' or 'deny'.`);
  }
  const tools = hasOwn(policy, 'tools') ? policy.tools : undefined;
  if (!Array.isArray(tools)) {
    throw new Error(`agent ${id} toolPolicy.tools must be an array of non-empty strings.`);
  }
  const normalizedTools: string[] = [];
  for (let i = 0; i < tools.length; i++) {
    if (!hasOwn(tools, String(i))) {
      throw new Error(`agent ${id} toolPolicy.tools must contain only non-empty strings.`);
    }
    const entry = tools[i];
    if (typeof entry !== 'string' || !entry.trim()) {
      throw new Error(`agent ${id} toolPolicy.tools must contain only non-empty strings.`);
    }
    normalizedTools.push(entry);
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
}
