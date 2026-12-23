import { assertToolAllowed, type AgentDefinitionV1 } from './agent.js';
import { isToolCallV1, type ToolCallV1 } from './tools.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function hasOwn(obj: object, key: string): boolean {
  return REFLECT_APPLY(HAS_OWN, obj, [key]);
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
  const type = call.type;
  const callId = call.callId;
  const tool = call.tool;
  const args = call.args;
  if (!isPlainObject(args)) {
    throw new Error('tool call must be a valid ToolCallV1 object.');
  }
  const snapshot: Record<string, unknown> = {
    type,
    callId,
    tool,
    args,
  };
  if (!isToolCallV1(snapshot)) {
    throw new Error('tool call must be a valid ToolCallV1 object.');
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
  let isToolsArray = false;
  try {
    isToolsArray = ARRAY_IS_ARRAY(tools);
  } catch {
    isToolsArray = false;
  }
  if (!isToolsArray) {
    throw new Error(
      `agent ${id} toolPolicy.tools must be an array of non-empty strings.`
    );
  }
  const toolsLen = (tools as unknown[]).length;
  if (
    typeof toolsLen !== 'number' ||
    !Number.isSafeInteger(toolsLen) ||
    toolsLen < 0 ||
    Object.is(toolsLen, -0)
  ) {
    throw new Error(
      `agent ${id} toolPolicy.tools must be an array of non-empty strings.`
    );
  }
  const normalizedTools: string[] = [];
  for (let i = 0; i < toolsLen; i++) {
    if ((tools as unknown[]).length !== toolsLen) {
      throw new Error(
        `agent ${id} toolPolicy.tools mutated during gate check.`
      );
    }
    if (!hasOwn(tools as object, String(i))) {
      throw new Error(
        `agent ${id} toolPolicy.tools must contain only non-empty strings.`
      );
    }
    const entry = (tools as unknown[])[i];
    if ((tools as unknown[]).length !== toolsLen) {
      throw new Error(
        `agent ${id} toolPolicy.tools mutated during gate check.`
      );
    }
    if (typeof entry !== 'string' || !entry.trim()) {
      throw new Error(
        `agent ${id} toolPolicy.tools must contain only non-empty strings.`
      );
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
