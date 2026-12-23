import { KnoloPluginError, type KnoloCaller } from './index.js';

export type KnoloToolContext = {
  memoryAudience?: {
    agentId?: unknown;
    sessionId?: unknown;
  };
  assertInvocationCurrent?: () => void;
  assertMemoryAudienceCurrent?: () => void;
};

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const NOOP = (): void => {};

function hasExoticBrand(value: object): boolean {
  if (ERROR_IS_ERROR !== undefined) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (REGEXP_SOURCE_GET !== undefined) {
    try {
      REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (MAP_SIZE_GET !== undefined) {
    try {
      MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE_GET !== undefined) {
    try {
      SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (DATA_VIEW_BYTE_LENGTH_GET !== undefined) {
    try {
      DATA_VIEW_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (TYPED_ARRAY_TAG_GET !== undefined) {
    try {
      if (TYPED_ARRAY_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAK_REF_DEREF !== undefined) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER !== undefined) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, value);
      return true;
    } catch {}
  }
  try {
    BOXED_BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_NUMBER_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_STRING_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_BIGINT_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

/**
 * A factory receives the host-resolved audience. Deliberately do not fall back
 * to caller-provided tool arguments or a declarative execution context.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function invokeSyncCheck(check: () => unknown, context: object): void {
  const result = check.call(context);
  const then =
    result && (typeof result === 'object' || typeof result === 'function')
      ? (result as { then?: unknown }).then
      : undefined;
  if (typeof then !== 'function') return;
  try {
    then.call(result, undefined, () => {});
  } catch {
    // Ignore throwing custom thenables before failing closed.
  }
  throw new KnoloPluginError(
    'ACCESS_DENIED',
    'OpenClaw authority checks must be synchronous.'
  );
}

export function callerFromToolContext(
  context: KnoloToolContext | null | undefined
): KnoloCaller | undefined {
  if (!isRecord(context)) return undefined;
  const audience = context.memoryAudience;
  if (
    !isRecord(audience) ||
    typeof audience.agentId !== 'string' ||
    !audience.agentId.trim()
  ) {
    return undefined;
  }
  return {
    agentId: audience.agentId,
    ...(typeof audience.sessionId === 'string' && audience.sessionId.trim()
      ? { sessionId: audience.sessionId }
      : {}),
  };
}

/**
 * The factory context can become stale while Knolo performs I/O. Check it
 * before the operation and again immediately before its result is released.
 */
export async function executeWithCurrentToolContext<T>(
  context: KnoloToolContext | null | undefined,
  operation: () => Promise<T>
): Promise<T> {
  assertToolContextCurrent(context);
  const result = await operation();
  assertToolContextCurrent(context);
  return result;
}

export function assertToolContextCurrent(
  context: KnoloToolContext | null | undefined
): void {
  const assertInvocationCurrent = isRecord(context)
    ? context.assertInvocationCurrent
    : undefined;
  if (!isRecord(context) || typeof assertInvocationCurrent !== 'function') {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw did not provide current invocation authority.'
    );
  }
  const assertMemoryAudienceCurrent = context.assertMemoryAudienceCurrent;
  if (
    assertMemoryAudienceCurrent !== undefined &&
    typeof assertMemoryAudienceCurrent !== 'function'
  ) {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw provided an invalid memory audience authority check.'
    );
  }
  invokeSyncCheck(assertInvocationCurrent as () => unknown, context);
  if (assertMemoryAudienceCurrent !== undefined) {
    invokeSyncCheck(assertMemoryAudienceCurrent as () => unknown, context);
  }
}
