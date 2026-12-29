const TEXT = 'must be a string that is not blank.';
const HAS_OWN = Object.prototype.hasOwnProperty;
const TO_STRING = Object.prototype.toString;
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
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;
const SENTINEL_TARGET = {};
const NOOP = () => {};

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: object,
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

function hasExoticBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
  } catch {
    return true;
  }
  if (
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, SENTINEL_TARGET) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, SENTINEL_TARGET) ||
    hasIntrinsicSlot(PROMISE_THEN, value, NOOP, NOOP) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(
      FINALIZATION_REGISTRY_UNREGISTER,
      value,
      SENTINEL_TARGET
    ) ||
    hasIntrinsicSlot(ERROR_STACK, value)
  ) {
    return true;
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    let cursor: unknown = Object.getPrototypeOf(value);
    while (cursor && typeof cursor === 'object') {
      if (HAS_OWN.call(cursor, Symbol.toStringTag)) return true;
      cursor = Object.getPrototypeOf(cursor);
    }
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
  } catch {
    return false;
  }
  return !hasExoticBrand(value);
}

type OwnRead =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly value: undefined };

/** Safely read an own field without throwing on revoked Proxies or throwing getters. */
function ownSafe(record: object, name: string): OwnRead {
  try {
    if (!HAS_OWN.call(record, name)) return { ok: true, value: undefined };
    return { ok: true, value: (record as Record<string, unknown>)[name] };
  } catch {
    return { ok: false, value: undefined };
  }
}

function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim() === '';
}

/** Why `isToolCallV1` refused this copy of a tool call. */
export function toolCallProblem(call: object | null): string {
  if (!isPlainRecord(call)) return 'It must be a plain object.';
  const typeField = ownSafe(call, 'type');
  if (!typeField.ok || typeField.value !== 'tool_call')
    return 'type must be "tool_call".';
  const callIdField = ownSafe(call, 'callId');
  if (!callIdField.ok || isBlank(callIdField.value)) return `callId ${TEXT}`;
  const toolField = ownSafe(call, 'tool');
  if (!toolField.ok || isBlank(toolField.value)) return `tool ${TEXT}`;
  // Many model APIs give the arguments as a JSON text.
  const argsField = ownSafe(call, 'args');
  if (argsField.ok && typeof argsField.value === 'string')
    return 'args must be a plain object, not a string. Parse the JSON of the model first.';
  return 'args must be a plain object.';
}

/** Why a copy of a tool result was refused, or does not belong to the call. */
export function toolResultProblem(
  result: object | null,
  call: { callId: string; tool: string }
): string {
  if (!isPlainRecord(result))
    return 'It must be an object with type, callId, tool, ok and output.';
  const typeField = ownSafe(result, 'type');
  if (!typeField.ok || typeField.value !== 'tool_result')
    return 'type must be "tool_result".';
  const callIsRecord = isPlainRecord(call);
  const expectedCallId = callIsRecord
    ? ownSafe(call, 'callId')
    : ({ ok: false, value: undefined } as const);
  const resultCallId = ownSafe(result, 'callId');
  if (
    !resultCallId.ok ||
    !expectedCallId.ok ||
    isBlank(resultCallId.value) ||
    resultCallId.value !== expectedCallId.value
  )
    return 'callId must be the callId of the call.';
  const expectedTool = callIsRecord
    ? ownSafe(call, 'tool')
    : ({ ok: false, value: undefined } as const);
  const resultTool = ownSafe(result, 'tool');
  if (
    !resultTool.ok ||
    !expectedTool.ok ||
    isBlank(resultTool.value) ||
    resultTool.value !== expectedTool.value
  )
    return 'tool must be the tool of the call.';
  const okField = ownSafe(result, 'ok');
  if (!okField.ok || typeof okField.value !== 'boolean')
    return 'ok must be true or false.';
  return okField.value
    ? 'error must be left out when ok is true.'
    : 'error must be a plain object with a message when ok is false, not an Error. Its code is optional, but must be a string that is not blank.';
}
