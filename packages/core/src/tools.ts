export type ToolId = string;

export interface ToolCallV1 {
  type: 'tool_call';
  callId: string;
  tool: ToolId;
  args: Record<string, unknown>;
}

export interface ToolResultErrorV1 {
  message: string;
  code?: string;
  details?: unknown;
}

export interface ToolResultV1 {
  type: 'tool_result';
  callId: string;
  tool: ToolId;
  ok: boolean;
  output?: unknown;
  error?: ToolResultErrorV1;
}

export interface ToolSpecV1 {
  id: ToolId;
  description?: string;
  jsonSchema?: unknown;
}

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
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const SENTINEL_TARGET = {};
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
      // not a WeakRef
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  if (ERROR_STACK) {
    try {
      ERROR_STACK.call(value);
      return true;
    } catch {
      // not an Error
    }
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function readOwn(
  value: object,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!HAS_OWN.call(value, key)) {
      return { ok: true, present: false, value: undefined };
    }
    return {
      ok: true,
      present: true,
      value: (value as Record<string, unknown>)[key],
    };
  } catch {
    return { ok: false };
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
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

export function isToolCallV1(x: unknown): x is ToolCallV1 {
  if (!isPlainObject(x)) return false;
  const typeField = readOwn(x, 'type');
  const callIdField = readOwn(x, 'callId');
  const toolField = readOwn(x, 'tool');
  const argsField = readOwn(x, 'args');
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
    return false;
  }
  return (
    typeField.value === 'tool_call' &&
    typeof callIdField.value === 'string' &&
    callIdField.value.trim().length > 0 &&
    typeof toolField.value === 'string' &&
    toolField.value.trim().length > 0 &&
    isPlainObject(argsField.value)
  );
}

export function isToolResultV1(x: unknown): x is ToolResultV1 {
  if (!isPlainObject(x)) return false;
  const typeField = readOwn(x, 'type');
  const callIdField = readOwn(x, 'callId');
  const toolField = readOwn(x, 'tool');
  const okField = readOwn(x, 'ok');
  if (
    !typeField.ok ||
    !callIdField.ok ||
    !toolField.ok ||
    !okField.ok ||
    !typeField.present ||
    !callIdField.present ||
    !toolField.present ||
    !okField.present ||
    typeField.value !== 'tool_result' ||
    typeof callIdField.value !== 'string' ||
    callIdField.value.trim().length === 0 ||
    typeof toolField.value !== 'string' ||
    toolField.value.trim().length === 0 ||
    typeof okField.value !== 'boolean'
  ) {
    return false;
  }

  const errorField = readOwn(x, 'error');
  if (!errorField.ok) return false;
  if (okField.value) {
    return !errorField.present || errorField.value === undefined;
  }

  if (!errorField.present || !isPlainObject(errorField.value)) return false;
  const messageField = readOwn(errorField.value, 'message');
  if (
    !messageField.ok ||
    !messageField.present ||
    typeof messageField.value !== 'string' ||
    messageField.value.trim().length === 0
  ) {
    return false;
  }
  const codeField = readOwn(errorField.value, 'code');
  if (!codeField.ok) return false;
  if (codeField.present && codeField.value !== undefined) {
    if (
      typeof codeField.value !== 'string' ||
      codeField.value.trim().length === 0
    ) {
      return false;
    }
  }
  return true;
}
