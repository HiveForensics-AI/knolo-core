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

function assertValidAgentForGate(agent: unknown): asserts agent is AgentDefinitionV1 {
  if (!isPlainObject(agent) || !hasOwn(agent, 'id') || typeof agent.id !== 'string' || !agent.id.trim()) {
    throw new Error('agent must be a valid AgentDefinitionV1 object with a non-empty id.');
  }
  if (!hasOwn(agent, 'toolPolicy') || agent.toolPolicy === undefined) return;
  const policy = agent.toolPolicy;
  if (!isPlainObject(policy)) {
    throw new Error(`agent ${agent.id} toolPolicy must be a plain object.`);
  }
  const mode = hasOwn(policy, 'mode') ? policy.mode : undefined;
  if (mode !== 'allow' && mode !== 'deny') {
    throw new Error(`agent ${agent.id} toolPolicy.mode must be 'allow' or 'deny'.`);
  }
  const tools = hasOwn(policy, 'tools') ? policy.tools : undefined;
  if (!Array.isArray(tools)) {
    throw new Error(`agent ${agent.id} toolPolicy.tools must be an array of non-empty strings.`);
  }
  for (let i = 0; i < tools.length; i++) {
    if (!hasOwn(tools, String(i)) || typeof tools[i] !== 'string' || !tools[i].trim()) {
      throw new Error(`agent ${agent.id} toolPolicy.tools must contain only non-empty strings.`);
    }
  }
}

export function assertToolCallAllowed(
  agent: AgentDefinitionV1,
  call: ToolCallV1
): void {
  if (!isToolCallV1(call)) {
    throw new Error('tool call must be a valid ToolCallV1 object.');
  }
  assertValidAgentForGate(agent);
  assertToolAllowed(agent, call.tool);
}
