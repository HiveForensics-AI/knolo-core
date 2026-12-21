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
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const REFLECT_GET_OWN_PROPERTY_DESCRIPTOR = Reflect.getOwnPropertyDescriptor;
const STRING_TRIM = String.prototype.trim;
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
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
// get DataView.prototype.buffer only checks the [[DataView]] slot: it never
// throws on a detached ArrayBuffer or an out-of-bounds resizable buffer view.
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const OBJECT_PROTOTYPE: object = Object.prototype;
const OBJECT_CONSTRUCTOR: object = Object;
const FUNCTION_PROTOTYPE: object = Function.prototype;
const SYMBOL_SPECIES = Symbol.species;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const BUILTIN_PROTOTYPES = new Set<object>([
  Date.prototype,
  Map.prototype,
  Set.prototype,
  RegExp.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  Error.prototype,
  ArrayBuffer.prototype,
  DataView.prototype,
  String.prototype,
  Number.prototype,
  Boolean.prototype,
  Symbol.prototype,
  BigInt.prototype,
]);
if (typeof SharedArrayBuffer === 'function') {
  BUILTIN_PROTOTYPES.add(SharedArrayBuffer.prototype);
}

/**
 * True when Promise.prototype.then can brand-check a value that has no own
 * `constructor` without running user code. then() calls
 * SpeciesConstructor(value, %Promise%), which reads value.constructor and
 * constructor[Symbol.species]; the probe is only allowed when that lookup is
 * fully determined by untouched intrinsics: a null prototype (constructor is
 * undefined) or the same-realm Object.prototype with an intact data
 * `constructor === Object` and no Symbol.species anywhere on Object's lookup
 * chain. Descriptors are read, never getters.
 */
function isPromiseProbeSideEffectFree(proto: object | null): boolean {
  if (proto === null) {
    return true;
  }
  if (proto !== OBJECT_PROTOTYPE) {
    return false;
  }
  const ctorDesc = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
    OBJECT_PROTOTYPE,
    'constructor'
  );
  if (
    ctorDesc === undefined ||
    !REFLECT_APPLY(HAS_OWN, ctorDesc, ['value']) ||
    ctorDesc.value !== OBJECT_CONSTRUCTOR
  ) {
    return false;
  }
  return (
    REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(OBJECT_CONSTRUCTOR, SYMBOL_SPECIES) ===
      undefined &&
    REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(FUNCTION_PROTOTYPE, SYMBOL_SPECIES) ===
      undefined &&
    REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(OBJECT_PROTOTYPE, SYMBOL_SPECIES) ===
      undefined
  );
}

function isExoticBuiltin(
  value: object,
  proto: object | null,
  hasOwnConstructor: boolean
): boolean {
  if (REFLECT_APPLY(SET_HAS, BUILTIN_PROTOTYPES, [value])) {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {}
  try {
    if (REGEXP_SOURCE) {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    }
  } catch {}
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {}
  try {
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    }
  } catch {}
  try {
    if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    }
  } catch {}
  try {
    if (
      TYPED_ARRAY_TO_STRING_TAG &&
      REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined
    ) {
      return true;
    }
  } catch {}
  try {
    if (DATA_VIEW_BUFFER) {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    }
  } catch {}
  if (!hasOwnConstructor && isPromiseProbeSideEffectFree(proto)) {
    try {
      REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
      return true;
    } catch {}
  }
  try {
    REFLECT_APPLY(STRING_VALUE_OF, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(NUMBER_VALUE_OF, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(BOOLEAN_VALUE_OF, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(SYMBOL_VALUE_OF, value, []);
    return true;
  } catch {}
  try {
    REFLECT_APPLY(BIGINT_VALUE_OF, value, []);
    return true;
  } catch {}
  try {
    const tagDesc = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(
      value,
      SYMBOL_TO_STRING_TAG
    );
    if (
      tagDesc === undefined ||
      (REFLECT_APPLY(HAS_OWN, tagDesc, ['value']) &&
        typeof tagDesc.value === 'string')
    ) {
      if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
        return true;
      }
    }
  } catch {
    return true;
  }
  return false;
}

function checkPlainObject(
  value: unknown,
  allowOwnConstructor: boolean
): boolean {
  if (!value || typeof value !== 'object') {
    return false;
  }
  try {
    if (ARRAY_IS_ARRAY(value)) {
      return false;
    }
    const proto = OBJ_GET_PROTOTYPE_OF(value) as object | null;
    if (
      proto !== null &&
      proto !== OBJECT_PROTOTYPE &&
      OBJ_GET_PROTOTYPE_OF(proto) !== null
    ) {
      return false;
    }
    // Descriptor read only: an own `constructor` getter is never invoked.
    const ctorDesc = REFLECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'constructor');
    if (ctorDesc !== undefined) {
      if (
        !allowOwnConstructor ||
        !REFLECT_APPLY(HAS_OWN, ctorDesc, ['value']) ||
        typeof ctorDesc.value === 'function'
      ) {
        // Accessor `constructor`, or a function-valued one (every built-in
        // prototype, including another realm's Date.prototype, Error.prototype
        // and RegExp.prototype): never a JSON-shaped record.
        return false;
      }
    }
    return !isExoticBuiltin(value, proto, ctorDesc !== undefined);
  } catch {
    return false;
  }
}

/**
 * Plain-record guard for tool payloads such as ToolCallV1.args. A JSON-shaped
 * own data `constructor` (for example `{ constructor: 'x' }`) is preserved for
 * compatibility; for such objects the Promise brand probe is skipped, because
 * pure ES has no side-effect-free Promise predicate once SpeciesConstructor
 * would read a user-supplied constructor. Accessor or function-valued own
 * `constructor` properties are rejected.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return checkPlainObject(value, true);
}

/**
 * Internal (not re-exported from the package index): strict plain-record
 * guard for structured envelopes (tool call, agent, toolPolicy) that never
 * carry an own `constructor`, so any own `constructor` is rejected and the
 * Promise brand probe never runs user code.
 */
export function isStructuredPlainObject(
  value: unknown
): value is Record<string, unknown> {
  return checkPlainObject(value, false);
}

function readOwnField(
  obj: Record<string, unknown>,
  key: string
): { present: true; value: unknown } | { present: false; value: undefined } {
  if (!REFLECT_APPLY(HAS_OWN, obj, [key])) {
    return { present: false, value: undefined };
  }
  return { present: true, value: obj[key] };
}

function isNonBlankString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    REFLECT_APPLY(STRING_TRIM, value, []).length > 0
  );
}

export function isToolCallV1(x: unknown): x is ToolCallV1 {
  if (!isStructuredPlainObject(x)) return false;
  try {
    const typeField = readOwnField(x, 'type');
    if (!typeField.present || typeField.value !== 'tool_call') return false;

    const callIdField = readOwnField(x, 'callId');
    if (!callIdField.present || !isNonBlankString(callIdField.value)) {
      return false;
    }

    const toolField = readOwnField(x, 'tool');
    if (!toolField.present || !isNonBlankString(toolField.value)) {
      return false;
    }

    const argsField = readOwnField(x, 'args');
    if (!argsField.present || !isPlainObject(argsField.value)) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function isToolResultV1(x: unknown): x is ToolResultV1 {
  if (!isStructuredPlainObject(x)) return false;
  try {
    const typeField = readOwnField(x, 'type');
    if (!typeField.present || typeField.value !== 'tool_result') return false;

    const callIdField = readOwnField(x, 'callId');
    if (!callIdField.present || !isNonBlankString(callIdField.value)) {
      return false;
    }

    const toolField = readOwnField(x, 'tool');
    if (!toolField.present || !isNonBlankString(toolField.value)) {
      return false;
    }

    const okField = readOwnField(x, 'ok');
    if (!okField.present || typeof okField.value !== 'boolean') {
      return false;
    }

    const errorField = readOwnField(x, 'error');
    if (okField.value) {
      return !errorField.present || errorField.value === undefined;
    }

    if (!errorField.present || !isStructuredPlainObject(errorField.value)) {
      return false;
    }

    const messageField = readOwnField(errorField.value, 'message');
    if (!messageField.present || !isNonBlankString(messageField.value)) {
      return false;
    }

    const codeField = readOwnField(errorField.value, 'code');
    if (codeField.present && codeField.value !== undefined) {
      if (!isNonBlankString(codeField.value)) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}
