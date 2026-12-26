import { assertToolAllowed, type AgentDefinitionV1 } from './agent.js';
import { toolCallProblem } from './utils/tool_problem.js';
import { isToolCallV1, type ToolCallV1 } from './tools.js';

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_REGISTRY_PROBE: object = {};
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const NOOP = () => {};

function hasExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    // not a Date
  }
  if (REGEXP_SOURCE) {
    try {
      REGEXP_SOURCE.call(value);
      return true;
    } catch {
      // not a RegExp
    }
  }
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {
      // not a Map
    }
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    WEAK_MAP_HAS.call(value as WeakMap<object, unknown>, value);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    WEAK_SET_HAS.call(value as WeakSet<object>, value);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    // not a Promise
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Boolean
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed String
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Symbol
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      // not a boxed BigInt
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_REGISTRY_PROBE);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  let proto: unknown;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function snapshotCallForGate(call: unknown): ToolCallV1 {
  if (!isPlainObject(call)) {
    throw new Error(
      `tool call must be a valid ToolCallV1 object. ${toolCallProblem(null)}`
    );
  }
  // A call with a missing field is refused before a getter of it runs.
  if (!['type', 'callId', 'tool', 'args'].every((name) => hasOwn(call, name))) {
    throw new Error(
      'tool call must be a valid ToolCallV1 object. It must have type, callId, tool and args.'
    );
  }
  const snapshot: Record<string, unknown> = {
    type: call.type,
    callId: call.callId,
    tool: call.tool,
    args: call.args,
  };
  if (!isToolCallV1(snapshot)) {
    throw new Error(
      `tool call must be a valid ToolCallV1 object. ${toolCallProblem(snapshot)}`
    );
  }
  return snapshot;
}

function snapshotAgentForGate(agent: unknown): AgentDefinitionV1 {
  if (!isPlainObject(agent) || !hasOwn(agent, 'id')) {
    throw new Error(
      'agent must be a valid AgentDefinitionV1 object with a non-empty id.'
    );
  }
  const id = agent.id;
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error(
      'agent must be a valid AgentDefinitionV1 object with a non-empty id.'
    );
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
    throw new Error(
      `agent ${id} toolPolicy.tools must be an array of non-empty strings.`
    );
  }
  const len = tools.length;
  const normalizedTools: string[] = [];
  for (let i = 0; i < len; i++) {
    if (tools.length !== len) {
      throw new Error(
        `agent ${id} toolPolicy.tools length changed during validation.`
      );
    }
    if (!hasOwn(tools, String(i))) {
      throw new Error(
        `agent ${id} toolPolicy.tools must contain only non-empty strings.`
      );
    }
    const entry = tools[i];
    if (tools.length !== len) {
      throw new Error(
        `agent ${id} toolPolicy.tools length changed during validation.`
      );
    }
    if (typeof entry !== 'string' || !entry.trim()) {
      throw new Error(
        `agent ${id} toolPolicy.tools must contain only non-empty strings.`
      );
    }
    normalizedTools.push(mode === 'deny' ? entry.trim() : entry);
  }
  if (tools.length !== len) {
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
