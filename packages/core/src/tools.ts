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
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get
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
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch { /* not Date */ }
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch { /* not Map */ }
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch { /* not Set */ }
  try { REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakMap */ }
  try { REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakSet */ }
  try { REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]); return true; } catch { /* not Promise */ }
  if (REGEXP_SOURCE) {
    try { REFLECT_APPLY(REGEXP_SOURCE, value, []); return true; } catch { /* not RegExp */ }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true;
    } catch { /* not TypedArray */ }
  }
  if (DATA_VIEW_BUFFER) {
    try { REFLECT_APPLY(DATA_VIEW_BUFFER, value, []); return true; } catch { /* not DataView */ }
  }
  if (WEAK_REF_DEREF) {
    try { REFLECT_APPLY(WEAK_REF_DEREF, value, []); return true; } catch { /* not WeakRef */ }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]); return true; } catch { /* not FinalizationRegistry */ }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try { REFLECT_APPLY(fn, value, []); return true; } catch { /* not boxed primitive */ }
  }
  return false;
}

function readOwn(
  value: object,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!REFLECT_APPLY(HAS_OWN, value, [key])) {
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
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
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
