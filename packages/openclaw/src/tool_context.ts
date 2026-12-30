import { types as utilTypes } from 'node:util';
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
const REFLECT_APPLY = Reflect.apply;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const SENTINEL_OBJ = {};
const NOOP = (): void => {};

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: unknown[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

function hasExoticBrand(value: object): boolean {
  try {
    if (
      utilTypes.isNativeError(value) ||
      utilTypes.isPromise(value) ||
      utilTypes.isDate(value) ||
      utilTypes.isRegExp(value) ||
      utilTypes.isMap(value) ||
      utilTypes.isSet(value) ||
      utilTypes.isWeakMap(value) ||
      utilTypes.isWeakSet(value) ||
      utilTypes.isMapIterator(value) ||
      utilTypes.isSetIterator(value) ||
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isArrayBufferView(value) ||
      utilTypes.isBoxedPrimitive(value) ||
      utilTypes.isArgumentsObject(value) ||
      utilTypes.isModuleNamespaceObject(value) ||
      utilTypes.isGeneratorObject(value) ||
      utilTypes.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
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

function readOwnField(
  record: Record<string, unknown>,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) {
      return { ok: true, value: undefined };
    }
    return { ok: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

function invokeSyncCheck(check: () => unknown, context: object): void {
  const result = REFLECT_APPLY(check, context, []);
  if (!result || (typeof result !== 'object' && typeof result !== 'function')) {
    return;
  }
  let isPromiseResult = false;
  try {
    isPromiseResult = utilTypes.isPromise(result);
  } catch {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw authority checks must be synchronous.'
    );
  }
  if (isPromiseResult) {
    try {
      REFLECT_APPLY(PROMISE_THEN, result, [NOOP, NOOP]);
    } catch {
      /* ignore custom SpeciesConstructor error before failing closed */
    }
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw authority checks must be synchronous.'
    );
  }
  let then: unknown;
  try {
    then = (result as { then?: unknown }).then;
  } catch {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw authority checks must be synchronous.'
    );
  }
  if (typeof then !== 'function') return;
  try {
    REFLECT_APPLY(then, result, [undefined, NOOP]);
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
  const audienceField = readOwnField(context, 'memoryAudience');
  if (!audienceField.ok || !isRecord(audienceField.value)) return undefined;
  const audience = audienceField.value;
  const agentField = readOwnField(audience, 'agentId');
  if (
    !agentField.ok ||
    typeof agentField.value !== 'string' ||
    !agentField.value.trim()
  ) {
    return undefined;
  }
  const sessionField = readOwnField(audience, 'sessionId');
  if (!sessionField.ok) return undefined;
  const sessionId =
    typeof sessionField.value === 'string' && sessionField.value.trim()
      ? sessionField.value
      : undefined;
  return {
    agentId: agentField.value,
    ...(sessionId !== undefined ? { sessionId } : {}),
  };
}

/**
 * OpenClaw can cancel or supersede a tool run while async work is in flight.
 * Re-checking the host authority hooks prevents a stale invocation from
 * acting or returning cached data after cancellation. The host check runs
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
  if (!isRecord(context)) {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw did not provide current invocation authority.'
    );
  }
  const invField = readOwnField(context, 'assertInvocationCurrent');
  if (!invField.ok || typeof invField.value !== 'function') {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw did not provide current invocation authority.'
    );
  }
  const audField = readOwnField(context, 'assertMemoryAudienceCurrent');
  if (
    !audField.ok ||
    (audField.value !== undefined && typeof audField.value !== 'function')
  ) {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw provided an invalid memory audience authority check.'
    );
  }
  invokeSyncCheck(invField.value as () => unknown, context);
  if (audField.value !== undefined) {
    invokeSyncCheck(audField.value as () => unknown, context);
  }
}
